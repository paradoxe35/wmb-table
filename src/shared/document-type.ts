import type { DocumentType } from './types';

const KNOWN_DOCUMENT_TYPES: Record<DocumentType, true> = {
    sermon: true,
    custom: true,
    bible: true,
    book: true,
};

/**
 * Synced data can name a document type added by a newer version of the app. Such a
 * document cannot be opened here, so callers check this before they open or label it.
 */
export function isKnownDocumentType(value: unknown): value is DocumentType {
    return typeof value === 'string' && Object.hasOwn(KNOWN_DOCUMENT_TYPES, value);
}

export function hasKnownDocumentType<T extends { documentType?: unknown }>(
    identity: T | null | undefined,
): boolean {
    return !!identity && isKnownDocumentType(identity.documentType);
}
