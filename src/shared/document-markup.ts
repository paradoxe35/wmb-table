import { bookMarkupToPlainText } from './book-markup';
import { sermonMarkupToPlainText } from './sermon-markup';
import type { DocumentType } from './types';

/**
 * Saved text (a subject reference, a highlight snippet) as it should read. Older versions and the
 * AI tools saved book and sermon text with its markup; text saved without markup is left as it is.
 */
export function toPlainDocumentText(documentType: DocumentType, text: string): string {
    if (documentType === 'book') return bookMarkupToPlainText(text);
    if (documentType === 'sermon') return sermonMarkupToPlainText(text);
    return text;
}
