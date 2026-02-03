import { db } from '../db';
import { glossary } from '../db/schema';
import crypto from 'crypto';

interface ProtectionResult {
    maskedText: string;
    mapping: Record<string, string>;
}

export class ProtectionManager {
    private terms: { term: string; category: string }[] = [];
    private isLoaded = false;

    async loadGlossary() {
        if (this.isLoaded) return;

        console.log('🛡️ Loading Glossary for Entity Protection...');
        const result = await db.select({
            term: glossary.term,
            category: glossary.category
        }).from(glossary);

        // SORT BY LENGTH DESCENDING (CRITICAL)
        // Agar "Geralt of Rivia" diproses sebelum "Geralt"
        this.terms = result.sort((a, b) => b.term.length - a.term.length);

        this.isLoaded = true;
        console.log(`✅ Loaded ${this.terms.length} protected terms.`);
    }

    mask(text: string): ProtectionResult {
        let maskedText = text;
        const mapping: Record<string, string> = {};

        for (const item of this.terms) {
            // Gunakan regex boundary \b agar tidak me-replace sebagian kata (misal: "Cat" di dalam "Cattle")
            // Escape special regex chars di dalam term
            const escapedTerm = item.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(`\\b${escapedTerm}\\b`, 'g');

            if (regex.test(maskedText)) {
                // Generate ID Hash (4 chars from MD5)
                const hash = crypto.createHash('md5').update(item.term).digest('hex').substring(0, 4).toUpperCase();
                const placeholder = `__${item.category}_${hash}__`;

                // Simpan ke mapping
                mapping[placeholder] = item.term;

                // Replace
                maskedText = maskedText.replace(regex, placeholder);
            }
        }

        return { maskedText, mapping };
    }

    restore(text: string, mapping: Record<string, string>): string {
        let restoredText = text;

        // Iterate mapping and restore
        for (const [placeholder, originalTerm] of Object.entries(mapping)) {
            // Global replace untuk placeholder
            // Note: Placeholder aman dari regex chars, tapi kita escape just in case
            const escapedPlaceholder = placeholder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(escapedPlaceholder, 'g');
            restoredText = restoredText.replace(regex, originalTerm);
        }

        return restoredText;
    }
}

export const protection = new ProtectionManager();
