import { protection } from '../../lib/protection/manager';

async function main() {
    console.log('🧪 Testing Entity Protection System...');

    await protection.loadGlossary();

    const testCases = [
        "Geralt and Ciri went to Novigrad to find the steel sword.",
        "Emhyr var Emreis is the Emperor of Nilfgaard.",
        "I need to craft a Griffin steel sword using meteorite ore.",
        "The Drowner attacked the villager near the river.",
        // Test case sensitivity / common words (if any exist in DB)
        "King Radovid V rules Redania."
    ];

    console.log('\n---------------------------------------------------');

    for (const original of testCases) {
        console.log(`\n📄 Original: "${original}"`);

        // 1. Masking
        const { maskedText, mapping } = protection.mask(original);
        console.log(`🔒 Masked  : "${maskedText}"`);
        console.log(`   Mapping :`, JSON.stringify(mapping));

        // 2. Simulated Translation (Pseudotranslation)
        // Kita hanya ganti kata-kata non-tag sederhana untuk simulasi
        let translated = maskedText
            .replace('and', 'dan')
            .replace('went to', 'pergi ke')
            .replace('to find', 'untuk mencari')
            .replace('the', '')
            .replace('is the', 'adalah')
            .replace('of', 'dari')
            .replace('need to craft', 'perlu membuat')
            .replace('using', 'menggunakan')
            .replace('attacked', 'menyerang')
            .replace('near', 'dekat')
            .replace('rules', 'memimpin');

        // Hapus double spaces yang mungkin muncul
        translated = translated.replace(/\s+/g, ' ').trim();

        console.log(`🤖 Trans (Sim): "${translated}"`);

        // 3. Restore
        const restored = protection.restore(translated, mapping);
        console.log(`🔓 Restored: "${restored}"`);
    }

    console.log('\n---------------------------------------------------');
    console.log('✅ Test Completed.');
}

main().catch(console.error);
