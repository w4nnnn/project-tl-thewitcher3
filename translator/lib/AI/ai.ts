import { OpenRouter } from '@openrouter/sdk';
import fs from 'fs';
import path from 'path';

// Load system prompt
const systemPromptPath = path.join(__dirname, '../../data/system-prompt.txt');
const systemPrompt = fs.readFileSync(systemPromptPath, 'utf-8');

// OpenRouter client
const openRouter = new OpenRouter({
    apiKey: process.env.OPENROUTER_API_KEY,
});

export interface TranslationResult {
    success: boolean;
    translatedText: string;
    model: string;
    error?: string;
}

export async function translateText(
    text: string,
    model: string = 'google/gemini-2.0-flash-001'
): Promise<TranslationResult> {
    try {
        const result = await openRouter.chat.send({
            model: model,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: text }
            ],
            provider: {
                order: ['google-ai-studio']
            },
        });

        const content = result.choices?.[0]?.message?.content;
        const translatedText = typeof content === 'string' ? content.trim() : '';

        return {
            success: true,
            translatedText,
            model
        };
    } catch (error: any) {
        return {
            success: false,
            translatedText: '',
            model,
            error: error.message || 'Unknown error'
        };
    }
}
