import { useCallback, useEffect, useRef, useState } from 'react';
import { message } from 'antd';
import { useTranslation } from 'react-i18next';
import { useAppStore, useSearchStore } from '@renderer/stores';
import { hasSearchableLength } from '@shared/searchable';
import { searchCorpus, type CorpusSearchResults } from './search-corpus';

function scrollResultsToTop() {
    document.querySelector('.search__option__content')?.scrollTo({ top: 0, behavior: 'smooth' });
}

export function useBibleAvailable(): boolean {
    return useAppStore((s) => !!s.activeBibleVersion?.available);
}

export function useCorpusSearch() {
    const { t } = useTranslation();
    const lastSearch = useRef('');
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<CorpusSearchResults | null>(null);
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const searchMode = useSearchStore((s) => s.searchMode);
    const corpus = useSearchStore((s) => s.searchCorpus);
    const bibleAvailable = useBibleAvailable();
    const generationRef = useRef(0);
    const previousCorpus = useRef(corpus);

    const fetchResults = useCallback(
        (term: string, page: number) => {
            if (!contentLanguage || !hasSearchableLength(term)) return;
            if (corpus === 'bible' && !bibleAvailable) return;
            const gen = ++generationRef.current;
            setLoading(true);
            searchCorpus(corpus, { contentLanguage, term: term.trim(), page, mode: searchMode })
                .then((next) => {
                    if (gen !== generationRef.current) return;
                    if (page > 1) scrollResultsToTop();
                    setResults(next);
                })
                .catch(() => {
                    if (gen !== generationRef.current) return;
                    message.error(t('Erreur lors de la recherche'));
                })
                .finally(() => {
                    if (gen === generationRef.current) setLoading(false);
                });
        },
        [bibleAvailable, contentLanguage, corpus, searchMode, t],
    );

    const onSearch = useCallback(
        (value: string) => {
            if (!hasSearchableLength(value)) {
                message.warning(t('Votre recherche doit comporter au moins trois caractères'));
                return;
            }
            lastSearch.current = value;
            fetchResults(value, 1);
        },
        [fetchResults, t],
    );

    useEffect(() => {
        if (previousCorpus.current !== corpus) {
            previousCorpus.current = corpus;
            generationRef.current++;
            setLoading(false);
            setResults(null);
        }
        fetchResults(lastSearch.current, 1);
    }, [fetchResults, corpus]);

    const onPageChange = useCallback(
        (page: number) => fetchResults(lastSearch.current, page),
        [fetchResults],
    );

    return { onSearch, loading, results, onPageChange, lastSearch, corpus, bibleAvailable };
}
