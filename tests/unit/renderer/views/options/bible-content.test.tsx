// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import type { BibleBook } from '@shared/types';
import { useAppStore } from '@renderer/stores/app.store';
import { BibleContent } from '@renderer/views/options/bible/bible-content';

const verse: BibleBook = {
    id: 'verse-1',
    bookName: 'Genèse',
    book: '01O',
    testament: 'O',
    chapter: '1',
    verse: '1',
    content: 'Au commencement, Dieu créa les cieux et la terre.',
};

beforeEach(() => {
    (window as unknown as { api: unknown }).api = {
        bible: {
            getIndexes: vi.fn(async () => ({
                Genèse: { book: '01O', testament: 'O', chapters: '1' },
                Jean: { book: '43N', testament: 'N', chapters: '1' },
            })),
            getBooks: vi.fn(async () => [verse]),
        },
    };
    useAppStore.setState({ activeBibleVersion: null });
});

afterEach(cleanup);

describe('the Bible picker of note references', () => {
    it('lists both testaments and hands back the verse the reader picks', async () => {
        const onClick = vi.fn();
        render(<BibleContent onClick={onClick} />);
        await screen.findByText('Ancien Testament');
        screen.getByText('Nouveau Testament');

        fireEvent.click(screen.getByText('Genèse'));
        fireEvent.click(await screen.findByText(verse.content));
        expect(onClick).toHaveBeenCalledWith('verse-1');
        expect(screen.queryByRole('button', { name: /sujet/i })).toBeNull();
    });
});
