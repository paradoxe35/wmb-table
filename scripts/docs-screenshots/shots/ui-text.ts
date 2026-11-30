import en from '@shared/i18n/locales/en';
import es from '@shared/i18n/locales/es';

const LOCALES: Record<string, Record<string, string>> = { en, es };

/**
 * The app's own wording for a label, so the screenshots click what a reader sees in each
 * interface language. The app writes its keys in French.
 */
export function uiText(lang: string, frenchKey: string): string {
    if (lang === 'fr') return frenchKey;
    const translated = LOCALES[lang]?.[frenchKey];
    if (!translated) throw new Error(`No ${lang} text for "${frenchKey}"`);
    return translated;
}
