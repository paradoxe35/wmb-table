import { eq } from 'drizzle-orm';
import { getDb } from '../index';
import { tabs } from '../schema';
import { parseJsonOrFallback } from '@main/lib/json';
import type { DocumentTab } from '@shared/types';
import { isKnownDocumentType } from '@shared/document-type';

export function getTabs(languageCode: string): DocumentTab[] {
    const row = getDb().select().from(tabs).where(eq(tabs.languageCode, languageCode)).get();
    if (!row) return [];
    const saved = parseJsonOrFallback<DocumentTab[]>(row.datas, [], {
        scope: 'tabs',
        field: 'datas',
    });
    return Array.isArray(saved) ? saved.filter((tab) => isKnownDocumentType(tab?.type)) : [];
}

export function saveTabs(languageCode: string, datas: DocumentTab[]): void {
    const db = getDb();
    const existing = db.select().from(tabs).where(eq(tabs.languageCode, languageCode)).get();
    if (existing) {
        db.update(tabs)
            .set({ datas: JSON.stringify(datas) })
            .where(eq(tabs.id, existing.id))
            .run();
    } else {
        db.insert(tabs)
            .values({
                id: `tabs-${languageCode}`,
                languageCode,
                datas: JSON.stringify(datas),
            })
            .run();
    }
}

export function deleteTabs(languageCode: string): void {
    getDb().delete(tabs).where(eq(tabs.languageCode, languageCode)).run();
}
