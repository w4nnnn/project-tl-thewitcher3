import { db, strings } from '../lib/db';
import { eq, like } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

// Load env
dotenv.config({ path: path.join(__dirname, '../../.env') });

interface ExportOptions {
    sourceFile?: string;
    outputDir?: string;
    onlyTranslated?: boolean;
}

/**
 * Format line sesuai format w3strings CSV
 * Format: "   1055110|231374e3||Skelliger"
 */
function formatW3StringLine(
    stringId: number,
    keyHex: string | null,
    keyStr: string | null,
    text: string
): string {
    const paddedId = stringId.toString().padStart(10, ' ');
    return `${paddedId}|${keyHex || '00000000'}|${keyStr || ''}|${text}`;
}

/**
 * Export translated strings to CSV
 */
async function exportToCsv(options: ExportOptions): Promise<void> {
    const { sourceFile, outputDir = './output', onlyTranslated = true } = options;

    // Get all unique source files
    let sourceFiles: string[] = [];

    if (sourceFile) {
        sourceFiles = [sourceFile];
    } else {
        const result = await db
            .selectDistinct({ source: strings.sourceFile })
            .from(strings);
        sourceFiles = result.map(r => r.source);
    }

    console.log(`📁 Exporting ${sourceFiles.length} files...\n`);

    // Ensure output directory exists
    const fullOutputDir = path.join(__dirname, '..', outputDir);
    if (!fs.existsSync(fullOutputDir)) {
        fs.mkdirSync(fullOutputDir, { recursive: true });
    }

    let totalExported = 0;

    for (const source of sourceFiles) {
        // Get strings for this source file
        const query = onlyTranslated
            ? db
                .select()
                .from(strings)
                .where(eq(strings.sourceFile, source))
            : db
                .select()
                .from(strings)
                .where(eq(strings.sourceFile, source));

        const rows = await query;

        if (rows.length === 0) continue;

        // Build output path (mirroring source structure)
        const outputPath = path.join(fullOutputDir, source);
        const outputDirPath = path.dirname(outputPath);

        if (!fs.existsSync(outputDirPath)) {
            fs.mkdirSync(outputDirPath, { recursive: true });
        }

        // Build CSV content
        const lines: string[] = [
            ';meta[language=en]',
            '; id      |key(hex)|key(str)| text',
        ];

        for (const row of rows) {
            // Use translated text if available, otherwise original
            const text = row.textTranslated || row.textOriginal;
            // Sanitize: replace newlines with space to ensure valid CSV format
            const sanitizedText = text.replace(/\r?\n/g, ' ').replace(/\r/g, ' ');
            const line = formatW3StringLine(row.stringId, row.keyHex, row.keyStr, sanitizedText);
            lines.push(line);
        }

        // Write file
        fs.writeFileSync(outputPath, lines.join('\n'), 'utf-8');
        totalExported += rows.length;

        console.log(`  ✅ ${source} → ${rows.length} strings`);
    }

    console.log('\n' + '='.repeat(50));
    console.log(`✨ Export selesai! Total: ${totalExported} strings`);
    console.log(`📁 Output: ${fullOutputDir}`);
    console.log('='.repeat(50));
}

/**
 * Main function
 */
async function main() {
    const args = process.argv.slice(2);

    const options: ExportOptions = {
        outputDir: './output',
        onlyTranslated: true,
    };

    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--file':
                options.sourceFile = args[++i];
                break;
            case '--output':
                options.outputDir = args[++i];
                break;
            case '--all':
                options.onlyTranslated = false;
                break;
        }
    }

    console.log('🚀 Exporting translations to CSV...\n');
    await exportToCsv(options);
}

main().catch(console.error);
