import { db, strings } from '../lib/db';
import { eq, isNull, or, and, sql } from 'drizzle-orm';

async function main() {
    console.log('🔧 Starting Repair & Audit Script...');

    // ---------------------------------------------------------
    // 1. Fix Empty Translations (User Request)
    // ---------------------------------------------------------
    console.log('\nProcessing Empty Translations...');
    // Find rows where status='translated' AND (textTranslated is null OR textTranslated = '' OR textTranslated = ' ' OR trim(textTranslated) = '')

    const stringsToReset = await db.select().from(strings).where(
        and(
            eq(strings.translationStatus, 'translated'),
            or(
                isNull(strings.textTranslated),
                eq(strings.textTranslated, ''),
                sql`trim(${strings.textTranslated}) = ''`
            )
        )
    );

    if (stringsToReset.length > 0) {
        console.log(`Found ${stringsToReset.length} items with empty translations but marked as 'translated'.`);
        const ids = stringsToReset.map(s => s.id);

        // Update them
        await db.update(strings)
            .set({
                translationStatus: 'pending',
                textTranslated: null
            })
            .where(
                and(
                    eq(strings.translationStatus, 'translated'),
                    or(
                        isNull(strings.textTranslated),
                        eq(strings.textTranslated, ''),
                        sql`trim(${strings.textTranslated}) = ''`
                    )
                )
            );
        console.log('✅ Reset status to pending for these items.');
    } else {
        console.log('✨ No empty translations found.');
    }

    // ---------------------------------------------------------
    // 2. Audit for Suspicious Translations
    // ---------------------------------------------------------
    console.log('\n🔍 Auditing for Suspicious Translations...');

    // Heuristic 1: Length Mismatch (> 4x or < 0.2x)
    const lengthMismatch = await db.select({
        id: strings.id,
        original: strings.textOriginal,
        translated: strings.textTranslated
    }).from(strings)
        .where(
            and(
                eq(strings.translationStatus, 'translated'),
                or(
                    // Translated is much longer than original (hallucination?)
                    // Only check if original represents real text (len > 3)
                    and(
                        sql`length(${strings.textOriginal}) > 3`,
                        sql`length(${strings.textTranslated}) > length(${strings.textOriginal}) * 4 + 20`
                    ),
                    // Translated is much shorter
                    and(
                        sql`length(${strings.textOriginal}) > 10`,
                        sql`length(${strings.textTranslated}) < length(${strings.textOriginal}) * 0.2`
                    )
                )
            )
        ).limit(20);

    if (lengthMismatch.length > 0) {
        console.log(`\n⚠️  Found ${lengthMismatch.length} items with extreme length mismatch (showing sample):`);
        for (const item of lengthMismatch) {
            console.log(`[ID ${item.id}]`);
            console.log(`  Orig (${item.original.length}): ${item.original.substring(0, 60).replace(/\n/g, '\\n')}...`);
            console.log(`  Tran (${item.translated?.length}): ${item.translated?.substring(0, 60).replace(/\n/g, '\\n')}...`);
        }
    } else {
        console.log('✨ No extreme length mismatches found in sample query.');
    }

    // Heuristic 2: Placeholder Mismatch (Scanning a batch of recent translations)
    // We check deeper into placeholders like <<Sprint>>
    const recentTranslations = await db.select().from(strings)
        .where(eq(strings.translationStatus, 'translated'))
        .orderBy(sql`RANDOM()`) // Check random sample
        .limit(1000);

    let placeholderIssues = 0;
    const phRegex = /<<.*?>>/g;

    console.log(`\nChecking sample of ${recentTranslations.length} strings for placeholder issues...`);

    for (const t of recentTranslations) {
        if (!t.textOriginal || !t.textTranslated) continue;

        const origPh = t.textOriginal.match(phRegex) || [];
        const transPh = t.textTranslated.match(phRegex) || [];

        let hasIssue = false;

        // Count check
        if (origPh.length !== transPh.length) {
            hasIssue = true;
        } else {
            // Content check
            for (let i = 0; i < origPh.length; i++) {
                if (origPh[i] !== transPh[i]) {
                    hasIssue = true;
                    break;
                }
            }
        }

        if (hasIssue) {
            placeholderIssues++;
            if (placeholderIssues <= 5) {
                console.log(`\n⚠️  Placeholder Suspicion [ID ${t.id}]:`);
                console.log(`  Orig: ${t.textOriginal}`);
                console.log(`  Tran: ${t.textTranslated}`);
                console.log(`  PH Orig: ${origPh.join(', ')}`);
                console.log(`  PH Tran: ${transPh.join(', ')}`);
            }
        }
    }

    if (placeholderIssues > 0) {
        console.log(`\nTotal potential placeholder issues found in sample: ${placeholderIssues}`);
    } else {
        console.log('✨ No placeholder issues found in sample.');
    }

    console.log('\nDone.');
}

main().catch(console.error);
