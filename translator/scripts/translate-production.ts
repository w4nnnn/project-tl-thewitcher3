import 'dotenv/config';
import { db, strings, maskedStrings, translationLogs } from '../lib/db';
import { eq, sql } from 'drizzle-orm';
import { protection } from '../lib/protection/manager';
import { translateText } from '../lib/AI/ai';
import {
    initDiscord,
    sendStartNotification,
    sendBatchNotification,
    sendCompletionNotification,
    sendErrorNotification,
    closeDiscord,
    TranslationSample
} from '../lib/discord/notifier';

// ═══════════════════════════════════════════════════════════════════
// KONFIGURASI PRODUCTION
// ═══════════════════════════════════════════════════════════════════
const CONFIG = {
    MODEL: process.env.TRANSLATION_MODEL || 'google/gemini-2.0-flash-001',
    BATCH_SIZE: parseInt(process.env.BATCH_SIZE || '50'),
    CONCURRENCY: parseInt(process.env.CONCURRENCY || '5'),
    DELAY_BETWEEN_BATCH_MS: parseInt(process.env.DELAY_MS || '1000'),
    MAX_RETRIES: 3,
    RETRY_DELAY_MS: 3000,
    DISCORD_NOTIFY_INTERVAL: parseInt(process.env.DISCORD_NOTIFY_INTERVAL || '5'), // Notify setiap N batch
};

interface Stats {
    total: number;
    processed: number;
    success: number;
    failed: number;
    skipped: number;
    startTime: Date;
}

interface ProcessResult {
    id: number;
    status: 'success' | 'failed' | 'skipped';
    original?: string;
    translated?: string;
    error?: string;
}

// ═══════════════════════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════════════════════
function delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function formatDuration(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
        return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
    } else if (minutes > 0) {
        return `${minutes}m ${seconds % 60}s`;
    }
    return `${seconds}s`;
}

function estimateTimeRemaining(stats: Stats): string {
    if (stats.processed === 0) return '...';
    const elapsed = Date.now() - stats.startTime.getTime();
    const avgTimePerItem = elapsed / stats.processed;
    const remaining = (stats.total - stats.processed) * avgTimePerItem;
    return formatDuration(remaining);
}

function getElapsed(stats: Stats): string {
    return formatDuration(Date.now() - stats.startTime.getTime());
}

// ═══════════════════════════════════════════════════════════════════
// TRANSLATE WITH RETRY
// ═══════════════════════════════════════════════════════════════════
async function translateWithRetry(
    text: string,
    retries: number = CONFIG.MAX_RETRIES
): Promise<{ success: boolean; translatedText: string; error?: string }> {
    for (let attempt = 1; attempt <= retries; attempt++) {
        const result = await translateText(text, CONFIG.MODEL);

        if (result.success) {
            return result;
        }

        if (attempt < retries) {
            await delay(CONFIG.RETRY_DELAY_MS);
        } else {
            return result;
        }
    }

    return { success: false, translatedText: '', error: 'Max retries exceeded' };
}

// ═══════════════════════════════════════════════════════════════════
// PROCESS SINGLE STRING
// ═══════════════════════════════════════════════════════════════════
async function processString(
    item: typeof strings.$inferSelect
): Promise<ProcessResult> {
    if (!item.textOriginal || item.textOriginal.trim().length === 0) {
        return { id: item.id, status: 'skipped' };
    }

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
        const { maskedText, mapping } = protection.mask(item.textOriginal);
        const hasMasking = Object.keys(mapping).length > 0;

        const result = await translateWithRetry(maskedText);

        if (!result.success) {
            return { id: item.id, status: 'failed', error: result.error };
        }

        const restoredText = protection.restore(result.translatedText, mapping);

        await db.update(strings)
            .set({
                textTranslated: restoredText,
                translationStatus: 'translated',
                updatedAt: new Date()
            })
            .where(eq(strings.id, item.id));

        if (hasMasking) {
            await db.insert(maskedStrings).values({
                stringId: item.id,
                textOriginalMasked: maskedText,
                textTranslatedMasked: result.translatedText,
                mapping: mapping,
                model: CONFIG.MODEL
            });
        }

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
// PROCESS BATCH IN PARALLEL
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

        if (i + concurrency < batch.length) {
            await delay(100);
        }
    }

    return results;
}

// ═══════════════════════════════════════════════════════════════════
// MAIN PRODUCTION LOOP
// ═══════════════════════════════════════════════════════════════════
async function runProduction() {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════════════╗');
    console.log('║       🎮 WITCHER 3 TRANSLATION - PARALLEL PRODUCTION MODE       ║');
    console.log('╚══════════════════════════════════════════════════════════════════╝');
    console.log('');
    console.log(`  📊 Model       : ${CONFIG.MODEL}`);
    console.log(`  📦 Batch Size  : ${CONFIG.BATCH_SIZE}`);
    console.log(`  ⚡ Concurrency : ${CONFIG.CONCURRENCY}`);
    console.log(`  ⏱️  Delay       : ${CONFIG.DELAY_BETWEEN_BATCH_MS}ms`);
    console.log(`  🔄 Max Retries : ${CONFIG.MAX_RETRIES}`);
    console.log('');

    // Initialize Discord
    const discordEnabled = initDiscord();

    // Load glossary
    await protection.loadGlossary();

    // Get total pending
    const pendingResult = await db.select({ count: sql<number>`count(*)` })
        .from(strings)
        .where(eq(strings.translationStatus, 'pending'));

    const totalPending = pendingResult[0].count;

    if (totalPending === 0) {
        console.log('  ✅ Tidak ada string pending. Semua sudah diterjemahkan!');
        return;
    }

    console.log(`  📝 Total Pending: ${totalPending.toLocaleString()}`);
    console.log('');
    console.log('─'.repeat(70));

    // Send start notification
    if (discordEnabled) {
        await sendStartNotification(
            totalPending,
            CONFIG.MODEL,
            CONFIG.CONCURRENCY,
            CONFIG.BATCH_SIZE
        );
    }

    const stats: Stats = {
        total: totalPending,
        processed: 0,
        success: 0,
        failed: 0,
        skipped: 0,
        startTime: new Date()
    };

    let batchNumber = 0;

    try {
        while (true) {
            batchNumber++;

            const batch = await db.select()
                .from(strings)
                .where(eq(strings.translationStatus, 'pending'))
                .limit(CONFIG.BATCH_SIZE);

            if (batch.length === 0) {
                break;
            }

            console.log(`\n  🔄 Batch ${batchNumber} - Processing ${batch.length} strings...`);

            const results = await processBatchParallel(batch, CONFIG.CONCURRENCY);

            for (const result of results) {
                stats.processed++;
                if (result.status === 'success') {
                    stats.success++;
                } else if (result.status === 'failed') {
                    stats.failed++;
                    console.log(`     ❌ ID ${result.id}: ${result.error}`);
                } else {
                    stats.skipped++;
                }
            }

            // Console progress
            const percent = ((stats.processed / stats.total) * 100).toFixed(1);
            const eta = estimateTimeRemaining(stats);
            const elapsed = getElapsed(stats);

            console.log(`  📈 Progress: ${stats.processed.toLocaleString()}/${stats.total.toLocaleString()} (${percent}%)`);
            console.log(`     ✅ ${stats.success} │ ❌ ${stats.failed} │ ⏭️ ${stats.skipped}`);
            console.log(`     ⏱️ Elapsed: ${elapsed} │ ETA: ${eta}`);

            // Discord notification every N batches
            if (discordEnabled && batchNumber % CONFIG.DISCORD_NOTIFY_INTERVAL === 0) {
                // Collect samples from successful translations
                const samples: TranslationSample[] = results
                    .filter(r => r.status === 'success' && r.original && r.translated)
                    .slice(0, 3)
                    .map(r => ({
                        original: r.original!,
                        translated: r.translated!
                    }));

                await sendBatchNotification(
                    batchNumber,
                    stats.processed,
                    stats.total,
                    stats.success,
                    stats.failed,
                    stats.skipped,
                    elapsed,
                    eta,
                    samples
                );
            }

            await delay(CONFIG.DELAY_BETWEEN_BATCH_MS);
        }

    } catch (error: any) {
        console.error(`\n  ❌ Error: ${error.message}`);
        if (discordEnabled) {
            await sendErrorNotification(error.message, `Batch ${batchNumber}`);
        }
    }

    // Final report
    const totalTime = formatDuration(Date.now() - stats.startTime.getTime());

    console.log('');
    console.log('╔══════════════════════════════════════════════════════════════════╗');
    console.log('║                        📊 LAPORAN AKHIR                          ║');
    console.log('╚══════════════════════════════════════════════════════════════════╝');
    console.log('');
    console.log(`  📊 Total Diproses : ${stats.processed.toLocaleString()}`);
    console.log(`  ✅ Sukses         : ${stats.success.toLocaleString()}`);
    console.log(`  ⏭️  Skipped        : ${stats.skipped.toLocaleString()}`);
    console.log(`  ❌ Gagal          : ${stats.failed.toLocaleString()}`);
    console.log(`  ⏱️  Waktu Total    : ${totalTime}`);
    console.log('');

    // Check remaining
    const remainingResult = await db.select({ count: sql<number>`count(*)` })
        .from(strings)
        .where(eq(strings.translationStatus, 'pending'));

    const remaining = remainingResult[0].count;

    if (remaining > 0) {
        console.log(`  ⚠️ Masih ada ${remaining.toLocaleString()} string pending.`);
        console.log('     Jalankan script lagi untuk melanjutkan.');
    } else {
        console.log('  🎉 SELESAI! Semua string telah diterjemahkan!');
    }

    console.log('');
    console.log('─'.repeat(70));

    // Send completion notification
    if (discordEnabled) {
        await sendCompletionNotification(
            stats.processed,
            stats.success,
            stats.failed,
            stats.skipped,
            totalTime,
            remaining
        );
        closeDiscord();
    }
}

// ═══════════════════════════════════════════════════════════════════
// RUN
// ═══════════════════════════════════════════════════════════════════
runProduction().catch(async (err) => {
    console.error('\n  ❌ FATAL ERROR:', err);
    await sendErrorNotification(err.message || String(err), 'Fatal Error');
    closeDiscord();
    process.exit(1);
});
