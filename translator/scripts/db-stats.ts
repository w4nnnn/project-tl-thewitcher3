import { db, strings, sqlite } from '../lib/db';
import { eq, like, sql, count, desc, asc } from 'drizzle-orm';

/**
 * Script untuk query dan verifikasi database
 */
async function main() {
    console.log('📊 Statistik Database Witcher 3 Translation\n');
    console.log('='.repeat(50));

    // Total records
    const totalResult = await db.select({ count: count() }).from(strings);
    console.log(`\n📝 Total string: ${totalResult[0].count.toLocaleString()}`);

    // Per status
    const statusStats = await db
        .select({
            status: strings.translationStatus,
            count: count(),
        })
        .from(strings)
        .groupBy(strings.translationStatus);

    console.log('\n📈 Status Terjemahan:');
    for (const stat of statusStats) {
        const percentage = ((stat.count / totalResult[0].count) * 100).toFixed(1);
        console.log(`   ${stat.status}: ${stat.count.toLocaleString()} (${percentage}%)`);
    }

    // Per file sumber
    const fileStats = await db
        .select({
            file: strings.sourceFile,
            count: count(),
        })
        .from(strings)
        .groupBy(strings.sourceFile)
        .orderBy(desc(count()));

    console.log('\n📁 Per File Sumber (Top 10):');
    for (const stat of fileStats.slice(0, 10)) {
        console.log(`   ${stat.file}: ${stat.count.toLocaleString()}`);
    }

    // Sample data
    console.log('\n📋 Sample Data (5 baris pertama):\n');
    const samples = await db
        .select({
            id: strings.id,
            stringId: strings.stringId,
            text: strings.textOriginal,
            source: strings.sourceFile,
        })
        .from(strings)
        .limit(5);

    for (const sample of samples) {
        const truncatedText = sample.text.length > 80
            ? sample.text.substring(0, 80) + '...'
            : sample.text;
        console.log(`  [${sample.id}] StringID: ${sample.stringId}`);
        console.log(`      Text: ${truncatedText}`);
        console.log(`      Source: ${sample.source}\n`);
    }

    // Cari contoh dialog (teks panjang)
    console.log('💬 Contoh Dialog (teks > 200 karakter):\n');
    const dialogs = await db
        .select({
            id: strings.id,
            stringId: strings.stringId,
            text: strings.textOriginal,
        })
        .from(strings)
        .where(sql`length(${strings.textOriginal}) > 200`)
        .limit(3);

    for (const dialog of dialogs) {
        console.log(`  [${dialog.id}] StringID: ${dialog.stringId}`);
        console.log(`      ${dialog.text.substring(0, 150)}...`);
        console.log();
    }

    console.log('='.repeat(50));
    console.log('✅ Verifikasi selesai!');
}

main().catch(console.error);
