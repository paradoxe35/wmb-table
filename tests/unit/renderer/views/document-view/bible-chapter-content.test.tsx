// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BibleBook } from '@shared/types';
import { useBibleChapterContent } from '@renderer/views/document-view/hooks';

const verse: BibleBook = {
    id: '43N-3-16',
    bookName: 'Jean',
    book: '43N',
    testament: 'N',
    chapter: '3',
    verse: '16',
    content: 'Car Dieu a tant aimé le monde.',
};

const getBooks = vi.fn<(request: unknown) => Promise<BibleBook[]>>();
Object.assign(window, { api: { bible: { getBooks } } });

beforeEach(() => {
    getBooks.mockReset();
});

describe('the chapter of a Bible version that is not downloaded', () => {
    it('is not read until the version is downloaded, then read', async () => {
        getBooks.mockResolvedValue([verse]);
        const { result, rerender } = renderHook(
            ({ enabled }) => useBibleChapterContent('43N', '3', 'missing-1', enabled),
            { initialProps: { enabled: false } },
        );

        expect(getBooks).not.toHaveBeenCalled();
        expect(result.current).toEqual({ verses: [], loading: false });

        rerender({ enabled: true });

        await waitFor(() => expect(result.current.verses).toEqual([verse]));
        expect(getBooks).toHaveBeenCalledWith({
            book: '43N',
            chapter: '3',
            bibleVersionAbbreviation: 'missing-1',
        });
    });

    it('is read again after an empty answer instead of keeping it', async () => {
        getBooks.mockResolvedValueOnce([]);
        const first = renderHook(() => useBibleChapterContent('43N', '3', 'missing-2'));
        await waitFor(() => expect(first.result.current.loading).toBe(false));
        first.unmount();

        getBooks.mockResolvedValueOnce([verse]);
        const second = renderHook(() => useBibleChapterContent('43N', '3', 'missing-2'));

        await waitFor(() => expect(second.result.current.verses).toEqual([verse]));
        expect(getBooks).toHaveBeenCalledTimes(2);
    });
});
