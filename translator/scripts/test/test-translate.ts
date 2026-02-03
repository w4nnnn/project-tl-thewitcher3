import 'dotenv/config';
import { db, strings, maskedStrings, translationLogs } from '../../lib/db';
import { eq, sql } from 'drizzle-orm';
import { protection } from '../../lib/protection/manager';
import { translateText } from '../../lib/AI/ai';

// ═══════════════════════════════════════════════════════════════════
// KONFIGURASI TEST
// ═══════════════════════════════════════════════════════════════════
const CONFIG = {
    MODEL: process.env.TRANSLATION_MODEL || 'google/gemini-2.0-flash-001',
    BATCH_SIZE: parseInt(process.env.BATCH_SIZE || '10'),
    CONCURRENCY: parseInt(process.env.CONCURRENCY || '5'), // Parallel requests
};

interface ProcessResult {
    id: number;
    status: 'success' | 'failed' | 'skipped';
    original?: string;
    translated?: string;
    error?: string;
}

// ═══════════════════════════════════════════════════════════════════
// PROCESS SINGLE STRING
// ═══════════════════════════════════════════════════════════════════
async function processString(
    item: typeof strings.$inferSelect
): Promise<ProcessResult> {
    // Skip empty
    if (!item.textOriginal || item.textOriginal.trim().length === 0) {
        return { id: item.id, status: 'skipped' };
    }

    // Skip placeholder only
    const placeholderOnly = /^__[A-Z]+_[A-Z0-9]+__$/.test(item.textOriginal.trim());
    if (placeholderOnly) {
        await db.update(strings)
            .set({
                textTranslated: item.textOriginal,
                translationStatus: 'translated',
                updatedAt: new Date()
            })
            .where(eq(strings.id, item.id));
        return { id: item.id, status: 'skipped', original: item.textOriginal };
    }

    try {
        // 1. MASK entity
        const { maskedText, mapping } = protection.mask(item.textOriginal);
        const hasMasking = Object.keys(mapping).length > 0;

        // 2. TRANSLATE
        const result = await translateText(maskedText, CONFIG.MODEL);

        if (!result.success) {
            return { id: item.id, status: 'failed', error: result.error };
        }

        // 3. RESTORE entity
        const restoredText = protection.restore(result.translatedText, mapping);

        // 4. SAVE
        await db.update(strings)
            .set({
                textTranslated: restoredText,
                translationStatus: 'translated',
                updatedAt: new Date()
            })
            .where(eq(strings.id, item.id));

        // 5. Log masking
        if (hasMasking) {
            await db.insert(maskedStrings).values({
                stringId: item.id,
                textOriginalMasked: maskedText,
                textTranslatedMasked: result.translatedText,
                mapping: mapping,
                model: CONFIG.MODEL
            });
        }

        // 6. Log translation
        await db.insert(translationLogs).values({
            stringId: item.id,
            previousText: null,
            newText: restoredText,
            translatedBy: CONFIG.MODEL
        });

        return {
            id: item.id,
            status: 'success',
            original: item.textOriginal,
            translated: restoredText
        };

    } catch (error: any) {
        return { id: item.id, status: 'failed', error: error.message };
    }
}

// ═══════════════════════════════════════════════════════════════════
// PROCESS IN PARALLEL
// ═══════════════════════════════════════════════════════════════════
async function processBatchParallel(
    batch: (typeof strings.$inferSelect)[],
    concurrency: number
): Promise<ProcessResult[]> {
    const results: ProcessResult[] = [];

    for (let i = 0; i < batch.length; i += concurrency) {
        const chunk = batch.slice(i, i + concurrency);
        const chunkResults = await Promise.all(
            chunk.map(item => processString(item))
        );
        results.push(...chunkResults);
    }

    return results;
}

// ═══════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════
async function main() {
    console.log('═'.repeat(60));
    console.log('🎮 Witcher 3 Translation - TEST (Parallel)');
    console.log('═'.repeat(60));
    console.log(`📊 Model: ${CONFIG.MODEL}`);
    console.log(`📦 Batch Size: ${CONFIG.BATCH_SIZE}`);
    console.log(`⚡ Concurrency: ${CONFIG.CONCURRENCY}`);

    // Load glossary
    await protection.loadGlossary();

    // Get pending count
    const pendingCount = await db.select({ count: sql<number>`count(*)` })
        .from(strings)
        .where(eq(strings.translationStatus, 'pending'));

    console.log(`📝 Total Pending: ${pendingCount[0].count.toLocaleString()}`);
    console.log('═'.repeat(60));

    // Fetch batch
    const batch = await db.select()
        .from(strings)
        .where(eq(strings.translationStatus, 'pending'))
        .limit(CONFIG.BATCH_SIZE);

    if (batch.length === 0) {
        console.log('✅ Tidak ada string pending.');
        return;
    }

    console.log(`\n🔄 Processing ${batch.length} strings in parallel...\n`);

    const startTime = Date.now();
    const results = await processBatchParallel(batch, CONFIG.CONCURRENCY);
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

    // Stats
    let success = 0, failed = 0, skipped = 0;

    for (const result of results) {
        if (result.status === 'success') {
            success++;
            const orig = result.original!.length > 50
                ? result.original!.substring(0, 50) + '...'
                : result.original!;
            const trans = result.translated!.length > 50
                ? result.translated!.substring(0, 50) + '...'
                : result.translated!;
            console.log(`✅ [${result.id}]`);
            console.log(`   EN: ${orig}`);
            console.log(`   ID: ${trans}\n`);
        } else if (result.status === 'failed') {
            failed++;
            console.log(`❌ [${result.id}] ${result.error}`);
        } else {
            skipped++;
        }
    }

    console.log('═'.repeat(60));
    console.log('📊 HASIL:');
    console.log(`   Total: ${results.length}`);
    console.log(`   ✅ Sukses: ${success}`);
    console.log(`   ⏭️ Skipped: ${skipped}`);
    console.log(`   ❌ Gagal: ${failed}`);
    console.log(`   ⏱️ Waktu: ${elapsed}s`);
    console.log('═'.repeat(60));
}

main().catch(console.error);
