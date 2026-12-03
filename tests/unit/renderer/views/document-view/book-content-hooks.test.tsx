// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookChapterContent } from '@shared/books.types';
import { useBooksStore } from '@renderer/stores/books.store';
import { useBookChapterContent } from '@renderer/views/document-view/hooks/book-content-hooks';
import { CHURCH_AGES_FR } from '../../../../helpers/renderer-books';

function chapterWith(text: string): BookChapterContent {
    return {
        book: CHURCH_AGES_FR,
        chapter: { chapter: 2, label: '2', title: 'La Vision De Patmos', sections: [] },
        paragraphs: [{ lineIndex: 1, kind: 'text', content: text }],
    };
}

const TAB = { bookId: 1, bookChapter: 2, bookLanguageCode: 'fr' };
let getChapterContent: ReturnType<typeof vi.fn>;

beforeEach(() => {
    getChapterContent = vi.fn(async () => chapterWith('Ancien texte'));
    (window as unknown as { api: unknown }).api = {
        books: { getChapterContent, getInstalledPacks: vi.fn(async () => []) },
    };
    useBooksStore.setState({ packStatus: {}, installedRevision: 0 });
});

describe('useBookChapterContent', () => {
    it('reads a chapter again once its pack is updated instead of showing the cached text', async () => {
        const first = renderHook(() => useBookChapterContent(TAB));
        await waitFor(() =>
            expect(first.result.current.content?.paragraphs[0].content).toBe('Ancien texte'),
        );
        first.unmount();

        const cached = renderHook(() => useBookChapterContent(TAB));
        expect(cached.result.current.content?.paragraphs[0].content).toBe('Ancien texte');
        expect(getChapterContent).toHaveBeenCalledTimes(1);

        getChapterContent.mockResolvedValue(chapterWith('Nouveau texte'));
        act(() => useBooksStore.setState({ installedRevision: 1 }));

        await waitFor(() =>
            expect(cached.result.current.content?.paragraphs[0].content).toBe('Nouveau texte'),
        );
        expect(getChapterContent).toHaveBeenCalledTimes(2);
    });
});
