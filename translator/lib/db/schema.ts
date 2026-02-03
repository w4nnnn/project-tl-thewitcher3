import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

/**
 * Tabel utama untuk menyimpan string dari file w3strings
 */
export const strings = sqliteTable('strings', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    stringId: integer('string_id').notNull(),
    keyHex: text('key_hex').default(''),
    keyStr: text('key_str').default(''),
    textOriginal: text('text_original').notNull(),
    textTranslated: text('text_translated'),
    sourceFile: text('source_file').notNull(),
    translationStatus: text('translation_status').default('pending').notNull(), // pending, translated, rejected
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
}, (table) => ({
    stringIdIdx: index('string_id_idx').on(table.stringId),
    sourceFileIdx: index('source_file_idx').on(table.sourceFile),
    statusIdx: index('status_idx').on(table.translationStatus),
}));

/**
 * Tabel untuk menyimpan log perubahan terjemahan
 */
export const translationLogs = sqliteTable('translation_logs', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    stringId: integer('string_id').notNull().references(() => strings.id),
    previousText: text('previous_text'),
    newText: text('new_text').notNull(),
    translatedBy: text('translated_by').default('system'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

/**
 * Tabel Glossary untuk Entity Protection
 */
export const glossary = sqliteTable('glossary', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    term: text('term').notNull().unique(), // Istilah asli (Geralt, Novigrad, dll)
    category: text('category').notNull(), // CHAR, ITEM, LOC, MON, MISC
    isProtected: integer('is_protected', { mode: 'boolean' }).default(true).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
}, (table) => ({
    termIdx: index('term_idx').on(table.term),
}));

/**
 * Tabel untuk menyimpan state masking (Audit/Debug)
 */
export const maskedStrings = sqliteTable('masked_strings', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    stringId: integer('string_id').notNull().references(() => strings.id),
    textOriginalMasked: text('text_original_masked').notNull(),
    textTranslatedMasked: text('text_translated_masked'),
    mapping: text('mapping', { mode: 'json' }).notNull(), // JSON object { "__CHAR_X__": "Geralt" }
    model: text('model'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

// Type exports
export type String = typeof strings.$inferSelect;
export type NewString = typeof strings.$inferInsert;
export type TranslationLog = typeof translationLogs.$inferSelect;
export type NewTranslationLog = typeof translationLogs.$inferInsert;
export type Glossary = typeof glossary.$inferSelect;
export type NewGlossary = typeof glossary.$inferInsert;
export type MaskedString = typeof maskedStrings.$inferSelect;
export type NewMaskedString = typeof maskedStrings.$inferInsert;
