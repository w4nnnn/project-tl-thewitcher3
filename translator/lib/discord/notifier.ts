import { WebhookClient, EmbedBuilder } from 'discord.js';

// ═══════════════════════════════════════════════════════════════════
// DISCORD WEBHOOK NOTIFIER
// ═══════════════════════════════════════════════════════════════════

const WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;

let webhookClient: WebhookClient | null = null;

export function initDiscord(): boolean {
    if (!WEBHOOK_URL) {
        console.log('⚠️ DISCORD_WEBHOOK_URL tidak diset. Notifikasi dinonaktifkan.');
        return false;
    }

    try {
        webhookClient = new WebhookClient({ url: WEBHOOK_URL });
        console.log('✅ Discord Webhook connected.');
        return true;
    } catch (error) {
        console.log('❌ Gagal connect ke Discord Webhook.');
        return false;
    }
}

// ═══════════════════════════════════════════════════════════════════
// EMBED COLORS
// ═══════════════════════════════════════════════════════════════════
const COLORS = {
    START: 0x5865F2,    // Discord Blurple
    PROGRESS: 0x57F287, // Green
    BATCH: 0xFEE75C,    // Yellow
    ERROR: 0xED4245,    // Red
    SUCCESS: 0x57F287,  // Green
    INFO: 0x5865F2,     // Blurple
};

// ═══════════════════════════════════════════════════════════════════
// NOTIFICATION FUNCTIONS
// ═══════════════════════════════════════════════════════════════════

export async function sendStartNotification(
    totalPending: number,
    model: string,
    concurrency: number,
    batchSize: number
) {
    if (!webhookClient) return;

    const embed = new EmbedBuilder()
        .setTitle('🎮 Witcher 3 Translation Started')
        .setDescription('Proses penerjemahan dimulai!')
        .setColor(COLORS.START)
        .addFields(
            { name: '📝 Total Pending', value: totalPending.toLocaleString(), inline: true },
            { name: '🤖 Model', value: model, inline: true },
            { name: '⚡ Concurrency', value: concurrency.toString(), inline: true },
            { name: '📦 Batch Size', value: batchSize.toString(), inline: true },
        )
        .setTimestamp()
        .setFooter({ text: 'Witcher 3 Translator' });

    try {
        await webhookClient.send({ embeds: [embed] });
    } catch (error) {
        console.log('❌ Gagal kirim notifikasi Discord.');
    }
}

export interface TranslationSample {
    original: string;
    translated: string;
}

export async function sendBatchNotification(
    batchNumber: number,
    processed: number,
    total: number,
    success: number,
    failed: number,
    skipped: number,
    elapsed: string,
    eta: string,
    samples: TranslationSample[] = []
) {
    if (!webhookClient) return;

    const percent = ((processed / total) * 100).toFixed(1);
    const progressBar = createProgressBar(processed, total);

    // Build samples text
    let samplesText = '';
    if (samples.length > 0) {
        samplesText = samples.slice(0, 3).map((s, i) => {
            const orig = truncate(s.original, 80);
            const trans = truncate(s.translated, 80);
            return `**${i + 1}.** 🇬🇧 ${orig}\n    🇮🇩 ${trans}`;
        }).join('\n\n');
    }

    const embed = new EmbedBuilder()
        .setTitle(`📦 Batch ${batchNumber} Selesai`)
        .setColor(COLORS.BATCH)
        .setDescription(`\`\`\`\n${progressBar}\n\`\`\``)
        .addFields(
            { name: '📈 Progress', value: `${processed.toLocaleString()} / ${total.toLocaleString()} (${percent}%)`, inline: false },
            { name: '✅ Sukses', value: success.toLocaleString(), inline: true },
            { name: '❌ Gagal', value: failed.toLocaleString(), inline: true },
            { name: '⏭️ Skip', value: skipped.toLocaleString(), inline: true },
            { name: '⏱️ Elapsed', value: elapsed, inline: true },
            { name: '🕐 ETA', value: eta, inline: true },
        )
        .setTimestamp();

    // Add samples if available
    if (samplesText) {
        embed.addFields({ name: '📝 Sample Terjemahan', value: samplesText, inline: false });
    }

    try {
        await webhookClient.send({ embeds: [embed] });
    } catch (error) {
        // Silent fail
    }
}

function truncate(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
}

export async function sendProgressNotification(
    processed: number,
    total: number,
    success: number,
    failed: number,
    skipped: number,
    elapsed: string,
    eta: string
) {
    if (!webhookClient) return;

    const percent = ((processed / total) * 100).toFixed(1);
    const progressBar = createProgressBar(processed, total);

    const embed = new EmbedBuilder()
        .setTitle('📊 Progress Update')
        .setColor(COLORS.PROGRESS)
        .setDescription(`\`\`\`\n${progressBar}\n\`\`\``)
        .addFields(
            { name: '📈 Progress', value: `${processed.toLocaleString()} / ${total.toLocaleString()} (${percent}%)`, inline: false },
            { name: '✅ Sukses', value: success.toLocaleString(), inline: true },
            { name: '❌ Gagal', value: failed.toLocaleString(), inline: true },
            { name: '⏭️ Skip', value: skipped.toLocaleString(), inline: true },
            { name: '⏱️ Elapsed', value: elapsed, inline: true },
            { name: '🕐 ETA', value: eta, inline: true },
        )
        .setTimestamp();

    try {
        await webhookClient.send({ embeds: [embed] });
    } catch (error) {
        // Silent fail
    }
}

export async function sendCompletionNotification(
    processed: number,
    success: number,
    failed: number,
    skipped: number,
    totalTime: string,
    remaining: number
) {
    if (!webhookClient) return;

    const isComplete = remaining === 0;

    const embed = new EmbedBuilder()
        .setTitle(isComplete ? '🎉 Translation Complete!' : '⚠️ Translation Paused')
        .setDescription(isComplete
            ? 'Semua string telah berhasil diterjemahkan!'
            : `Masih ada ${remaining.toLocaleString()} string pending.`
        )
        .setColor(isComplete ? COLORS.SUCCESS : COLORS.INFO)
        .addFields(
            { name: '📊 Total Diproses', value: processed.toLocaleString(), inline: true },
            { name: '✅ Sukses', value: success.toLocaleString(), inline: true },
            { name: '❌ Gagal', value: failed.toLocaleString(), inline: true },
            { name: '⏭️ Skip', value: skipped.toLocaleString(), inline: true },
            { name: '⏱️ Total Waktu', value: totalTime, inline: true },
        )
        .setTimestamp()
        .setFooter({ text: 'Witcher 3 Translator' });

    if (isComplete) {
        embed.setThumbnail('https://i.imgur.com/AfFp7pu.png'); // Checkmark icon
    }

    try {
        await webhookClient.send({ embeds: [embed] });
    } catch (error) {
        console.log('❌ Gagal kirim notifikasi completion.');
    }
}

export async function sendErrorNotification(
    error: string,
    context?: string
) {
    if (!webhookClient) return;

    const embed = new EmbedBuilder()
        .setTitle('❌ Error')
        .setDescription(`\`\`\`\n${error}\n\`\`\``)
        .setColor(COLORS.ERROR)
        .setTimestamp();

    if (context) {
        embed.addFields({ name: 'Context', value: context });
    }

    try {
        await webhookClient.send({ embeds: [embed] });
    } catch (err) {
        // Silent fail
    }
}

// ═══════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════

function createProgressBar(current: number, total: number, length: number = 20): string {
    const percent = current / total;
    const filled = Math.round(length * percent);
    const empty = length - filled;

    const filledBar = '█'.repeat(filled);
    const emptyBar = '░'.repeat(empty);
    const percentText = (percent * 100).toFixed(1);

    return `${filledBar}${emptyBar} ${percentText}%`;
}

export function closeDiscord() {
    if (webhookClient) {
        webhookClient.destroy();
    }
}
