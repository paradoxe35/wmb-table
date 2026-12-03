import { formatBookPages } from '@shared/book-citation';

/*
 * Page marks are empty elements drawn with CSS `content: attr(data-page)`: their text is not in
 * the DOM, so selections, copies, highlight offsets and read-aloud never see it.
 */

/** "p. 135" in the gutter of the line a printed page starts with. */
export function BookPageLabel({ languageCode, page }: { languageCode: string; page: string }) {
    return (
        <span
            className="book-page-label"
            data-page={formatBookPages(languageCode, page)}
            aria-hidden="true"
        />
    );
}

/** A thin mark where a printed page turns inside a paragraph. */
export function BookPageBreakMark({ page }: { page: string }) {
    return <span className="book-page-break" data-page={page} aria-hidden="true" />;
}
