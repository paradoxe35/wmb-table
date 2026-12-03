import { app } from 'electron';

export function readSystemLanguages(): string[] {
    const preferred = app.getPreferredSystemLanguages();
    if (preferred.length > 0) return preferred;
    const locale = app.getLocale();
    return locale ? [locale] : [];
}
