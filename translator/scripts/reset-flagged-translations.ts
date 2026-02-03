
import { db, strings } from '../lib/db';
import { eq, inArray } from 'drizzle-orm';
import * as fs from 'fs';

/**
 * Script Gabungan: Audit & Reset Terjemahan Bermasalah
 * 
 * Menggabungkan logika deteksi dari:
 * 1. find-suspicious.ts (Panjang teks, halusinasi)
 * 2. audit-placeholders.ts (Placeholder rusak, tag HTML mismatch, sintaks error)
 * 
 * Tindakan:
 * - Mendeteksi error.
 * - Membuat laporan JSON/CSV.
 * - RESETS status ke 'pending' dan menghapus text_translated untuk item bermasalah.
 */
async function main() {
    console.log('🛡️  Memulai Deep Cleaner untuk Terjemahan...');

    // 1. Fetch Data
    const allTranslated = await db.query.strings.findMany({
        where: eq(strings.translationStatus, 'translated'),
        columns: {
            id: true,
            stringId: true,
            textOriginal: true,
            textTranslated: true,
        }
    });

    console.log(`📋 Memeriksa ${allTranslated.length} string terjemahan...`);

    const flaggedItems: Array<{
        id: number;
        stringId: number;
        original: string;
        translated: string;
        reasons: string[];
    }> = [];

    const phRegex = /<<.*?>>/g; // Format placeholder W3: <<Token>>
    const htmlTagRegex = /<[^>]+>/g;

    let stats = {
        length: 0,
        placeholder: 0,
        syntax: 0,
        html: 0
    };

    // 2. Analisis
    for (const item of allTranslated) {
        const orig = item.textOriginal || '';
        const trans = item.textTranslated || '';
        const reasons: string[] = [];

        // --- Cek 1: Heuristik Panjang (Hallucinations) ---
        if (orig.length > 10) {
            if (trans.length > orig.length * 3 + 40) { // Dilonggarkan sedikit
                reasons.push(`Length: Suspect Hallucination (Orig: ${orig.length}, Trans: ${trans.length})`);
                stats.length++;
            } else if (trans.length < orig.length * 0.2) {
                reasons.push('Length: Translation too short');
                stats.length++;
            }
        }

        // --- Cek 2: Placeholder Integrity ---
        const origPh = (orig.match(phRegex) || []);
        const transPh = (trans.match(phRegex) || []);

        // Count Mismatch
        if (origPh.length !== transPh.length) {
            reasons.push(`Placeholder Count Mismatch (Orig: ${origPh.length} vs Trans: ${transPh.length})`);
            stats.placeholder++;
        } else {
            // Content Mismatch (Strict order check logic from find-suspicious)
            // Jika jumlah sama, urutan dan isi harusnya sama (kecuali kasus langka swap)
            // Kita urutkan dulu untuk fleksibilitas jika urutan berubah tidak masalah (selama token ada)
            // ATAU kita strict? Witcher biasanya strict.
            // Mari gunakan logika Frequency Map dari audit-placeholders (lebih robust)

            const origMap = countFrequency(origPh);
            const transMap = countFrequency(transPh);

            let phError = false;
            // Cek Missing
            for (const [ph, count] of Object.entries(origMap)) {
                if ((transMap[ph] || 0) < count) {
                    reasons.push(`Missing Placeholder: ${ph}`);
                    phError = true;
                }
            }
            // Cek Alien/Translated
            for (const [ph, count] of Object.entries(transMap)) {
                if (!origMap[ph]) {
                    reasons.push(`Unknown Placeholder (Translated?): ${ph}`);
                    phError = true;
                }
            }
            if (phError) stats.placeholder++;
        }

        // --- Cek 3: Syntax Malformed ---
        if (trans.match(/<<\s+[^>]+\s+>>/)) {
            reasons.push('Malformed Placeholder (Spaces)');
            stats.syntax++;
        }

        // Unbalanced Brackets (< >)
        const openCount = (trans.match(/</g) || []).length;
        const closeCount = (trans.match(/>/g) || []).length;
        if (openCount !== closeCount) {
            reasons.push(`Unbalanced Brackets (<: ${openCount}, >: ${closeCount})`);
            stats.syntax++;
        }

        // --- Cek 4: HTML Tags Critical ---
        const importantTags = ['<br>', '<b>', '<i>', '<font'];
        const origTagsAll = orig.match(htmlTagRegex) || [];
        const transTagsAll = trans.match(htmlTagRegex) || [];

        for (const tagStart of importantTags) {
            const countOrig = origTagsAll.filter(t => t.toLowerCase().startsWith(tagStart)).length;
            const countTrans = transTagsAll.filter(t => t.toLowerCase().startsWith(tagStart)).length;

            // Toleransi khusus <br> kadang boleh nambah/kurang dikit di teks panjang? 
            // Tidak, di game string <br> biasanya struktural. Strict is safer.
            if (countOrig !== countTrans) {
                reasons.push(`Tag Mismatch '${tagStart}' (Orig: ${countOrig} vs Trans: ${countTrans})`);
                stats.html++;
            }
        }

        // Broken Hex Color
        if (orig.includes('#') && !trans.includes('#')) {
            if (orig.match(/color="#[0-9A-F]{6}"/i) && !trans.match(/color="#[0-9A-F]{6}"/i)) {
                reasons.push('Lost Hex Color Code');
                stats.html++;
            }
        }

        // --- Cek 5: Special Brackets (Context/Comments) ---
        // Witcher 3 sering menggunakan format: {Konteks} [Teks] atau {Foreign} [Translation]
        // Jika original punya {...} atau [...], terjemahan harus mempertahankannya.

        // Cek Curly Braces {}
        const origCurlyOpen = (orig.match(/\{/g) || []).length;
        const transCurlyOpen = (trans.match(/\{/g) || []).length;
        if (origCurlyOpen > 0 && transCurlyOpen !== origCurlyOpen) {
            reasons.push(`Lost/Mismatch Curly Brackets '{}' (Orig: ${origCurlyOpen} vs Trans: ${transCurlyOpen})`);
            stats.syntax++;
        }

        // Cek Square Brackets []
        // Note: Terkadang [ ... ] digunakan untuk mark, tapi jika ada di original, biasanya harus ada di trans.
        // Hati-hati dengan penggunaan biasa, tapi untuk aman kita strict dulu.
        const origSquareOpen = (orig.match(/\[/g) || []).length;
        const transSquareOpen = (trans.match(/\[/g) || []).length;
        if (origSquareOpen > 0 && transSquareOpen !== origSquareOpen) {
            reasons.push(`Lost/Mismatch Square Brackets '[]' (Orig: ${origSquareOpen} vs Trans: ${transSquareOpen})`);
            stats.syntax++;
        }

        // Push if bad
        if (reasons.length > 0) {
            // Unik reasons
            const uniqueReasons = [...new Set(reasons)];
            flaggedItems.push({
                id: item.id,
                stringId: item.stringId,
                original: orig,
                translated: trans,
                reasons: uniqueReasons
            });
        }
    }

    console.log(`\n⚠️  Total Terdeteksi Bermasalah: ${flaggedItems.length}`);
    console.log('   Rincian Error (Estimasi):');
    console.log(`   - Length/Hallucination: ${stats.length}`);
    console.log(`   - Placeholder Error: ${stats.placeholder}`);
    console.log(`   - Syntax Malformed: ${stats.syntax}`);
    console.log(`   - HTML Tag Error: ${stats.html}`);

    if (flaggedItems.length === 0) {
        console.log('✨ Tidak ada item bermasalah ditemukan. Database bersih!');
        return;
    }

    // 3. Simpan Report
    console.log('\n💾 Menyimpan laporan backup...');
    fs.writeFileSync('reset_report.json', JSON.stringify(flaggedItems, null, 2), 'utf-8');

    const csvHeader = 'ID,StringID,Reasons,Original,Translated\n';
    const csvRows = flaggedItems.map(i => {
        const cleanOrig = `"${i.original.replace(/"/g, '""').replace(/\n/g, '\\n')}"`;
        const cleanTrans = `"${i.translated.replace(/"/g, '""').replace(/\n/g, '\\n')}"`;
        return `${i.id},${i.stringId},"${i.reasons.join('|')}",${cleanOrig},${cleanTrans}`;
    });
    fs.writeFileSync('reset_report.csv', csvHeader + csvRows.join('\n'), 'utf-8');
    console.log('   - reset_report.json');
    console.log('   - reset_report.csv');

    // 4. RESET ACTION
    console.log('\n♻️  Melakukan RESET status ke Pending...');
    const idsToReset = flaggedItems.map(i => i.id);

    // Batch processing untuk update agar query tidak terlalu besar (sqlite limit variable params)
    const BATCH_SIZE = 500;
    for (let i = 0; i < idsToReset.length; i += BATCH_SIZE) {
        const batch = idsToReset.slice(i, i + BATCH_SIZE);
        await db.update(strings)
            .set({
                translationStatus: 'pending',
                textTranslated: null // Hapus teks agar bersih
            })
            .where(inArray(strings.id, batch));
        process.stdout.write(`   Processed ${Math.min(i + BATCH_SIZE, idsToReset.length)}/${idsToReset.length}...\r`);
    }

    console.log('\n\n✅ Selesai! Semua item bermasalah telah di-reset dan siap diterjemahkan ulang.');
}

function countFrequency(arr: string[]) {
    return arr.reduce((acc, curr) => {
        acc[curr] = (acc[curr] || 0) + 1;
        return acc;
    }, {} as Record<string, number>);
}

main().catch(console.error);
