import { beforeEach, describe, expect, it } from 'vitest';
import { useSearchStore } from '@renderer/stores';

beforeEach(() => {
    useSearchStore.setState({ searchCorpus: 'sermons', searchMode: 'exact' });
});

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
