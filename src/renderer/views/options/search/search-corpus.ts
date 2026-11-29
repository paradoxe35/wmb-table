import type { BibleSearchResult, SearchMode, TantivySearchResult } from '@shared/types';
import type { BookSearchResult } from '@shared/books.types';
import type { SearchCorpus } from '@renderer/stores/search.store';

export type CorpusSearchResults =
    | { corpus: 'sermons'; result: TantivySearchResult }
    | { corpus: 'bible'; result: BibleSearchResult }
    | { corpus: 'books'; result: BookSearchResult };

export type CorpusSearchRequest = {
    contentLanguage: string;
    term: string;
    page: number;
    mode: SearchMode;
};

export const SEARCH_CORPUS_LABELS: Record<SearchCorpus, string> = {
    sermons: 'Prédications',
    bible: 'Bible',
    books: 'Livres',
};

export async function searchCorpus(
    corpus: SearchCorpus,
    { contentLanguage, term, page, mode }: CorpusSearchRequest,
): Promise<CorpusSearchResults> {
    switch (corpus) {
        case 'sermons':
            return {
                corpus,
                result: await window.api.search.searchText(contentLanguage, term, page, mode),
            };
        case 'bible':
            return { corpus, result: await window.api.bible.search(term, page, undefined, mode) };
        case 'books':
            return {
                corpus,
                result: await window.api.books.search(contentLanguage, term, page, mode),
            };
    }
}
