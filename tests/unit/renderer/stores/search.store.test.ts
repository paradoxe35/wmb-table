// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { useSearchStore } from '@renderer/stores';

const STORAGE_KEY = 'wmb-search';

beforeEach(() => {
    localStorage.clear();
    useSearchStore.setState({ searchCorpus: 'sermons', searchMode: 'exact' });
});

function saved(): unknown {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')?.state;
}

describe('search.store corpus', () => {
    it('searches sermons by default', () => {
        expect(useSearchStore.getInitialState().searchCorpus).toBe('sermons');
    });

    it('keeps the chosen corpus apart from the search mode', () => {
        useSearchStore.getState().setSearchCorpus('books');
        useSearchStore.getState().setSearchMode('any');

        expect(useSearchStore.getState().searchCorpus).toBe('books');
        expect(useSearchStore.getState().searchMode).toBe('any');

        useSearchStore.getState().setSearchCorpus('bible');
        expect(useSearchStore.getState().searchMode).toBe('any');
    });
});

describe('search.store persistence', () => {
    it('saves only the corpus and the mode, not the per-tab search state', () => {
        useSearchStore.getState().setSearchCorpus('books');
        useSearchStore.getState().setSearchMode('all');
        useSearchStore.getState().openSearchBar('tab-1');

        expect(saved()).toEqual({ searchCorpus: 'books', searchMode: 'all' });
    });

    it('restores the corpus and the mode chosen before a restart', async () => {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ state: { searchCorpus: 'bible', searchMode: 'any' }, version: 0 }),
        );

        await useSearchStore.persist.rehydrate();

        expect(useSearchStore.getState().searchCorpus).toBe('bible');
        expect(useSearchStore.getState().searchMode).toBe('any');
    });

    it.each([[{ searchCorpus: 'podcasts', searchMode: 'fuzzy' }], [{ searchCorpus: 42 }], [{}]])(
        'falls back to sermons and exact for a saved value it does not know: %j',
        async (state) => {
            useSearchStore.setState({ searchCorpus: 'books', searchMode: 'all' });
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, version: 0 }));

            await useSearchStore.persist.rehydrate();

            expect(useSearchStore.getState().searchCorpus).toBe('sermons');
            expect(useSearchStore.getState().searchMode).toBe('exact');
        },
    );

    it('keeps the defaults when the saved data is not JSON', async () => {
        localStorage.setItem(STORAGE_KEY, '{not json');

        await useSearchStore.persist.rehydrate();
        expect(useSearchStore.getState().searchCorpus).toBe('sermons');
    });
});
