import { db, strings, sqlite } from '../lib/db';
import { parse } from 'csv-parse/sync';
import fs from 'fs';
import path from 'path';
import { glob } from 'glob';

interface ParsedRow {
    stringId: number;
    keyHex: string;
    keyStr: string;
    text: string;
}

/**
 * Parse baris CSV dengan format khusus Witcher 3
 * Format: "   1055110|231374e3||Skelliger"
 * Kolom: id | key(hex) | key(str) | text
 */
function parseW3StringsLine(line: string): ParsedRow | null {
    // Skip baris metadata dan komentar
    if (line.startsWith(';') || line.trim() === '') {
        return null;
    }

    // Split berdasarkan pipe delimiter
    const parts = line.split('|');
    if (parts.length < 4) {
        return null;
    }

    const stringId = parseInt(parts[0].trim(), 10);
    if (isNaN(stringId)) {
        return null;
    }

    const keyHex = parts[1].trim();
    const keyStr = parts[2].trim();
    // Gabungkan sisa bagian untuk text (jika ada pipe dalam text)
    const text = parts.slice(3).join('|').trim();

    return {
        stringId,
        keyHex,
        keyStr,
        text,
    };
}

/**
 * Import satu file CSV ke database
 */
async function importCsvFile(filePath: string): Promise<number> {
    const relativePath = path.relative(
        path.join(__dirname, '../../decoded_output'),
        filePath
    );

    console.log(`📂 Memproses: ${relativePath}`);

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');

    const rows: ParsedRow[] = [];
    let skipped = 0;

    for (const line of lines) {
        const parsed = parseW3StringsLine(line);
        if (parsed) {
            rows.push(parsed);
        } else if (line.trim() !== '' && !line.startsWith(';')) {
            skipped++;
        }
    }

    if (rows.length === 0) {
        console.log(`  ⚠️ Tidak ada data valid ditemukan`);
        return 0;
    }

    // Insert dalam batch untuk performa lebih baik
    const BATCH_SIZE = 500;
    let inserted = 0;

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const batch = rows.slice(i, i + BATCH_SIZE);

        const insertData = batch.map(row => ({
            stringId: row.stringId,
            keyHex: row.keyHex,
            keyStr: row.keyStr,
            textOriginal: row.text,
            sourceFile: relativePath,
            translationStatus: 'pending' as const,
        }));

        try {
            await db.insert(strings).values(insertData);
            inserted += batch.length;
        } catch (error) {
            console.error(`  ❌ Error inserting batch:`, error);
        }
    }

    console.log(`  ✅ Berhasil import ${inserted} baris (skip: ${skipped})`);
    return inserted;
}

/**
 * Main function untuk import semua file CSV
 */
async function main() {
    const args = process.argv.slice(2);
    const decodedOutputDir = path.join(__dirname, '../../decoded_output');

    console.log('🚀 Memulai import CSV ke database...\n');
    console.log(`📁 Sumber: ${decodedOutputDir}\n`);

    // Buat tabel jika belum ada
    console.log('📊 Membuat tabel database...');
    sqlite.exec(`
    CREATE TABLE IF NOT EXISTS strings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      string_id INTEGER NOT NULL,
      key_hex TEXT DEFAULT '',
      key_str TEXT DEFAULT '',
      text_original TEXT NOT NULL,
      text_translated TEXT,
      source_file TEXT NOT NULL,
      translation_status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    
    CREATE INDEX IF NOT EXISTS string_id_idx ON strings(string_id);
    CREATE INDEX IF NOT EXISTS source_file_idx ON strings(source_file);
    CREATE INDEX IF NOT EXISTS status_idx ON strings(translation_status);
    
    CREATE TABLE IF NOT EXISTS translation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      string_id INTEGER NOT NULL REFERENCES strings(id),
      previous_text TEXT,
      new_text TEXT NOT NULL,
      translated_by TEXT DEFAULT 'system',
      created_at INTEGER NOT NULL
    );
  `);
    console.log('✅ Tabel database siap\n');

    // Cari semua file CSV
    const pattern = path.join(decodedOutputDir, '**/*.csv').replace(/\\/g, '/');
    const csvFiles = await glob(pattern);

    if (csvFiles.length === 0) {
        console.log('❌ Tidak ditemukan file CSV!');
        return;
    }

    console.log(`📋 Ditemukan ${csvFiles.length} file CSV\n`);

    // Opsi: clear data sebelumnya
    if (args.includes('--clear')) {
        console.log('🗑️  Menghapus data sebelumnya...');
        sqlite.exec('DELETE FROM strings');
        sqlite.exec('DELETE FROM translation_logs');
        console.log('✅ Data lama dihapus\n');
    }

    // Import semua file
    let totalImported = 0;
    const startTime = Date.now();

    for (const csvFile of csvFiles) {
        const imported = await importCsvFile(csvFile);
        totalImported += imported;
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    console.log('\n' + '='.repeat(50));
    console.log(`✨ Import selesai!`);
    console.log(`📊 Total baris: ${totalImported.toLocaleString()}`);
    console.log(`⏱️  Waktu: ${duration} detik`);
    console.log('='.repeat(50));

    // Tampilkan statistik
    const stats = sqlite.prepare('SELECT COUNT(*) as count, source_file FROM strings GROUP BY source_file').all() as { count: number; source_file: string }[];
    console.log('\n📈 Statistik per file:');
    for (const stat of stats) {
        console.log(`   ${stat.source_file}: ${stat.count.toLocaleString()} baris`);
    }
}

main().catch(console.error);
