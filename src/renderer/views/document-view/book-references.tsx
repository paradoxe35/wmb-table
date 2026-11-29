import { useTranslation } from 'react-i18next';
import type { BookReferenceNote } from '@shared/books.types';
import { useOpenLibrarySermon } from './use-open-library-sermon';

function ReferenceEntry({ note }: { note: BookReferenceNote }) {
    const { t } = useTranslation();
    const { getSermonById, open } = useOpenLibrarySermon();
    const sermon = note.sermonId ? getSermonById(note.sermonId) : undefined;
    const label = <span className="book-references__number">[{note.n}]</span>;

    if (!sermon) {
        return (
            <li className="book-references__entry" value={note.n}>
                {label} <span>{note.raw}</span>
            </li>
        );
    }
    const openSermon = () => open(sermon, note.paragraph);
    return (
        <li className="book-references__entry" value={note.n}>
            {label}{' '}
            <a
                className="book-citation"
                role="link"
                tabIndex={0}
                title={t('Ouvrir la prédication « {{title}} »', { title: sermon.title })}
                onClick={openSermon}
                onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        openSermon();
                    }
                }}
            >
                {note.raw}
            </a>
        </li>
    );
}

/** A Building Stone's Reference list, as the edition prints it after the excerpts. */
export function BookReferenceList({ notes }: { notes: BookReferenceNote[] }) {
    const { t } = useTranslation();
    return (
        <section className="book-references" aria-label={t('Références')} dir="auto">
            <h3 className="book-references__title">{t('Références')}</h3>
            <ol className="book-references__list">
                {notes.map((note) => (
                    <ReferenceEntry key={note.n} note={note} />
                ))}
            </ol>
        </section>
    );
}
