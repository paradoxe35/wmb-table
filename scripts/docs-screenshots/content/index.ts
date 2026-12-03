import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import type { StudyContent } from './types';

const CONTENT: Record<string, StudyContent> = { en, es, fr };

export const LANGUAGES = Object.keys(CONTENT);

export function contentFor(lang: string): StudyContent {
    const content = CONTENT[lang];
    if (!content) {
        throw new Error(
            `No study content for "${lang}". Add scripts/docs-screenshots/content/${lang}.ts (see fr.ts) and register it in content/index.ts.`,
        );
    }
    return content;
}
