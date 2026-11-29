import { bookChapterMarker } from '@renderer/lib/book-display';

/** The round chapter number of the chapter picker and the book tabs; "•" for the Introduction. */
export function BookChapterMarker({ label, className }: { label: string; className: string }) {
    return (
        <span className={`book-chapter-marker ${className}`} aria-hidden={!label}>
            {bookChapterMarker(label)}
        </span>
    );
}
