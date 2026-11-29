import { useEffect, useState } from 'react';
import { Alert, List } from 'antd';
import { useTranslation } from 'react-i18next';
import type { BookSearchResult } from '@shared/books.types';
import { getLanguageDisplayName } from '@shared/tts.types';
import { useAppStore } from '@renderer/stores';
import BookSearchResultItem from './book-search-result-item';
import PagedResults from './paged-results';

export const BOOK_SEARCH_PAGE_SIZE = 20;

function useBookChapterNames(): Map<number, string | null> {
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const [names, setNames] = useState(new Map<number, string | null>());

    useEffect(() => {
        let cancelled = false;
        window.api.books
            .getBooks(contentLanguage)
            .then((books) => {
                if (cancelled) return;
                setNames(
                    new Map(books.map((b) => [b.bookId, b.shortChapterName ?? b.chapterName])),
                );
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [contentLanguage]);

    return names;
}

function MissingBookPackHint({ languageCodes }: { languageCodes: string[] }) {
    const { t } = useTranslation();
    if (languageCodes.length === 0) return null;

    return (
        <Alert
            className="mt-2"
            type="info"
            showIcon
            title={t('Texte des livres non téléchargé : {{languages}}', {
                languages: languageCodes.map(getLanguageDisplayName).join(', '),
            })}
            description={t(
                'Téléchargez-le depuis l’onglet Livres de la barre latérale pour chercher dans ces livres.',
            )}
        />
    );
}

export default function BookSearchResults({
    results,
    onPageChange,
}: {
    results: BookSearchResult;
    onPageChange: (page: number) => void;
}) {
    const { t } = useTranslation();
    const chapterNames = useBookChapterNames();

    return (
        <>
            <MissingBookPackHint languageCodes={results.missingPackLanguages} />
            <PagedResults
                foundLabel={t(
                    results.total > 1
                        ? 'Trouvé dans {{count}} chapitres'
                        : 'Trouvé dans {{count}} chapitre',
                    { count: results.total },
                )}
                page={results.page}
                pageSize={BOOK_SEARCH_PAGE_SIZE}
                total={results.total}
                onPageChange={onPageChange}
            >
                <List
                    className="mt-2"
                    itemLayout="vertical"
                    dataSource={results.hits}
                    rowKey={(hit) => `${hit.languageCode}:${hit.bookId}:${hit.chapter}`}
                    renderItem={(hit) => (
                        <BookSearchResultItem
                            key={`${hit.languageCode}:${hit.bookId}:${hit.chapter}:${results.query}`}
                            hit={hit}
                            query={results.query}
                            mode={results.mode}
                            chapterName={chapterNames.get(hit.bookId) ?? null}
                        />
                    )}
                />
            </PagedResults>
        </>
    );
}
