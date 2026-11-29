import { bookChapterMarker } from '@renderer/lib/book-display';

/** The round chapter number of the chapter picker and the book tabs; "•" for the Introduction. */
export function BookChapterMarker({
    label,
    className,
    active = false,
}: {
    label: string;
    className: string;
    active?: boolean;
}) {
    const classes = ['book-chapter-marker', active && 'book-chapter-marker--active', className];
    return (
        <span className={classes.filter(Boolean).join(' ')} aria-hidden={!label}>
            {bookChapterMarker(label)}
        </span>
    );
}
