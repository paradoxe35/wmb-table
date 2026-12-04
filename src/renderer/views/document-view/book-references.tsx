import { useTranslation } from 'react-i18next';
import { getNoteSermonId } from '@shared/book-citation';
import {
    closeReference,
    formatPrintedReference,
    findPlaceInSermon,
    isTruncatedReference,
    repairReference,
    type CitedReferenceNote,
} from '@renderer/lib/book-reference-notes';
import { useOpenLibrarySermon } from './use-open-library-sermon';

function ReferenceEntry({ note }: { note: CitedReferenceNote }) {
    const { t } = useTranslation();
    const { getSermonById, open } = useOpenLibrarySermon();
    const sermon = getSermonById(note.sermonId ?? note.citation?.sermonId ?? '');
    const source = sermon ?? note.citation;
    const place = findPlaceInSermon(note, sermon);
    const printed = !isTruncatedReference(note.raw)
        ? note.raw
        : source
          ? repairReference(note.raw, source)
          : closeReference(note.raw);
    const text = formatPrintedReference(
        printed,
        note,
        place,
        source?.sermonId ?? getNoteSermonId(note),
    );
    const label = <span className="book-references__number">[{note.n}]</span>;

    if (!sermon) {
        return (
            <li className="book-references__entry" value={note.n}>
                {label} <span>{text}</span>
            </li>
        );
    }
    const openSermon = () => open(sermon, place?.paragraph);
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
                {text}
            </a>
        </li>
    );
}

/** A Building Stone's Reference list, as the edition prints it after the excerpts. */
export function BookReferenceList({ notes }: { notes: CitedReferenceNote[] }) {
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
