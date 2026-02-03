import { db, strings, glossary } from '../lib/db';
import { eq, and, inArray } from 'drizzle-orm';

async function main() {
    console.log('🔍 Mencari string pending yang cocok dengan glossary...');

    // Cari string yang berstatus 'pending' DAN textOriginal-nya ada di glossary.term
    // Kita gunakan innerJoin untuk memastikan kecocokan exact
    const matches = await db.select({
        id: strings.id,
        textOriginal: strings.textOriginal,
        glossaryTerm: glossary.term
    })
        .from(strings)
        .innerJoin(glossary, eq(strings.textOriginal, glossary.term))
        .where(eq(strings.translationStatus, 'pending'));

    console.log(`📄 Ditemukan ${matches.length} string yang cocok.`);

    if (matches.length > 0) {
        // Ambil ID dari string yang cocok
        const idsToUpdate = matches.map(m => m.id);

        console.log('🔄 Memulai update status ke "translated"...');

        // Lakukan update batch
        // SQLite memiliki limit parameter, tapi drizzle biasanya menangani chunking jika id banyak.
        // Jika sangat banyak, mungkin perlu di-chunk manual, tapi untuk sekarang asumsi aman atau error akan muncul.
        // Jika idsToUpdate sangat besar (> mapr 999), kita chunking manual untuk keamanan.

        const CHUNK_SIZE = 500;
        let totalUpdated = 0;

        for (let i = 0; i < idsToUpdate.length; i += CHUNK_SIZE) {
            const chunk = idsToUpdate.slice(i, i + CHUNK_SIZE);

            const result = await db.update(strings)
                .set({
                    textTranslated: strings.textOriginal, // Copy original ke translated
                    translationStatus: 'translated',
                    updatedAt: new Date()
                })
                .where(inArray(strings.id, chunk));

            totalUpdated += result.changes;
            console.log(`   ✅ Batch ${Math.floor(i / CHUNK_SIZE) + 1} updated: ${result.changes} rows`);
        }

        console.log(`✨ Selesai! Total updated: ${totalUpdated}`);

        if (totalUpdated > 0) {
            console.log('📝 Sample yang diupdate:');
            matches.slice(0, 5).forEach(m => {
                console.log(`   - [${m.id}] "${m.textOriginal}"`);
            });
        }
    } else {
        console.log('ℹ️ Tidak ada update yang diperlukan.');
    }
}

main().catch((err) => {
    console.error('❌ Terjadi kesalahan:', err);
    process.exit(1);
});
