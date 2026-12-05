import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Suggestions } from '@shared/types';
import { useAppStore } from '@renderer/stores';
import { NoBibleState } from '@renderer/components/layout/sidebar-bible-browser';
import SearchInput from './search-input';
import SearchResultList from './search-result-list';
import BibleSearchResults from './bible-search-results';
import BookSearchResults from './book-search-results';
import { useCorpusSearch } from './use-corpus-search';
import type { CorpusSearchResults } from './search-corpus';
import { getSearchPageHelp } from '../components/option-help-content';
import OptionPageLayout from '../components/option-page-layout';

function useSermonSuggestions(results: CorpusSearchResults | null) {
    const suggestions = useRef<Suggestions[]>([]);
    const contentLanguage = useAppStore((s) => s.contentLanguage);

    useEffect(() => {
        if (!contentLanguage) return;
        const sermons = results?.corpus === 'sermons' ? results.result : null;
        const query = sermons?.query?.trim() ?? '';
        if (sermons && query && sermons.total > 0 && sermons.totalIsExact) {
            window.api.search.addSuggestion(query, sermons.total, contentLanguage);
        }
        window.api.search.getSuggestions(contentLanguage).then((s) => (suggestions.current = s));
    }, [contentLanguage, results]);

    return suggestions;
}

function CorpusResults({
    results,
    onPageChange,
}: {
    results: CorpusSearchResults | null;
    onPageChange: (page: number) => void;
}) {
    switch (results?.corpus) {
        case 'bible':
            return <BibleSearchResults results={results.result} onPageChange={onPageChange} />;
        case 'books':
            return <BookSearchResults results={results.result} onPageChange={onPageChange} />;
        case 'sermons':
            return <SearchResultList results={results.result} onPageChange={onPageChange} />;
        default:
            return <SearchResultList results={null} />;
    }
}

export default function Search() {
    const { t } = useTranslation();
    const { loading, onSearch, results, onPageChange, corpus, bibleAvailable } = useCorpusSearch();
    const suggestions = useSermonSuggestions(results);

    return (
        <OptionPageLayout title={t('Recherche')} help={getSearchPageHelp(t)}>
            <div className="option-page-search-row">
                <SearchInput onSearch={onSearch} loading={loading} suggestions={suggestions} />
            </div>
            {corpus === 'bible' && !bibleAvailable ? (
                <NoBibleState />
            ) : (
                <CorpusResults results={results} onPageChange={onPageChange} />
            )}
        </OptionPageLayout>
    );
}
