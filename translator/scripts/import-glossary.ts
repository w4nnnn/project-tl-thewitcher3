import fs from 'fs';
import path from 'path';
import { db } from '../lib/db';
import { glossary } from '../lib/db/schema';
import { sql } from 'drizzle-orm';
import { glob } from 'glob';

// Mapping folder ke Kategori
const CATEGORY_MAP: Record<string, string> = {
    'characters': 'CHAR',
    'items': 'ITEM',
    'weapons': 'ITEM',
    'armor': 'ITEM',
    'gear': 'ITEM',
    'gwent': 'ITEM',
    'bestiary': 'MON',
    'locations': 'LOC',
    'faction': 'MISC'
};

async function main() {
    console.log('🚀 Starting Glossary Import...');

    const dataCrawlDir = path.resolve(__dirname, '../../data-crawl');

    // Cari semua file names_only.json
    const files = await glob(`${dataCrawlDir}/**/names_only.json`);


    console.log(`📂 Found ${files.length} glossary files.`);

    // Manual Insertions (Important terms that might be missing or need specific categories)
    const manualTerms = [
        { term: 'Geralt', category: 'CHAR' },
        { term: 'Ciri', category: 'CHAR' },
        { term: 'Yennefer', category: 'CHAR' },
        { term: 'Triss', category: 'CHAR' },
        { term: 'Vesemir', category: 'CHAR' },
        { term: 'Roach', category: 'CHAR' }
    ];

    console.log('✨ Inserting manual terms...');
    for (const item of manualTerms) {
        await db.insert(glossary).values({
            term: item.term,
            category: item.category,
            isProtected: true
        }).onConflictDoUpdate({
            target: glossary.term,
            set: { category: item.category } // Ensure category is correct
        });
    }


    let totalImported = 0;
    let totalSkipped = 0;

    for (const file of files) {
        // Ambil nama folder parent sebagai kunci kategori
        const folderName = path.dirname(file).split(path.sep).pop()?.toLowerCase() || 'misc';
        const category = CATEGORY_MAP[folderName] || 'MISC';

        console.log(`Processing [${category}] from ${folderName}...`);

        const content = fs.readFileSync(file, 'utf-8');
        try {
            const json = JSON.parse(content);
            const items: string[] = json.items || [];

            if (items.length === 0) continue;

            for (const item of items) {
                const term = item.trim();

                try {
                    await db.insert(glossary).values({
                        term: term,
                        category: category,
                        isProtected: true
                    }).onConflictDoNothing();

                    // Kita tidak bisa tahu pasti apakah skipped atau inserted dengan onConflictDoNothing
                    // tapi kita asumsikan jika tidak error berarti sukses diproses
                } catch (e) {
                    // console.error(`Error inserting ${term}:`, e);
                }
            }

            // Hitung kasar (stat ini tidak akurat 100% karena onConflictDoNothing, tapi cukup untuk log)
            totalImported += items.length;

        } catch (e) {
            console.error(`❌ Failed to parse ${file}`, e);
        }
    }

    console.log(`✅ Import finished! Processed ~${totalImported} terms.`);
    console.log(`Run 'npm run db:studio' to verify.`);
}

main().catch(console.error);
