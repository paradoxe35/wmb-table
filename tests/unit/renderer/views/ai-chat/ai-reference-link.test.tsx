// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseWmbLink } from '@shared/wmb-link';
import type { BookChapterContent, BookChapterSummary } from '@shared/books.types';
import { CHURCH_AGES_FR } from '../../../../helpers/renderer-books';

const navigate = vi.fn();

vi.mock('@renderer/hooks/use-wmb-link', () => ({
    parseWmbLink,
    useWmbLinkNavigate: () => navigate,
}));
vi.mock('@renderer/stores', () => ({
    useAppStore: (select: (state: { contentLanguage: string }) => unknown) =>
        select({ contentLanguage: 'fr' }),
}));

const { default: AssistantMarkdown } =
    await import('@renderer/views/options/ai-chat/assistant-markdown');
const { clearResolvedBookLinksForTesting } =
    await import('@renderer/views/options/ai-chat/use-resolved-book-link');

const SARDIS: BookChapterSummary = {
    chapter: 7,
    label: '7',
    title: 'L’Âge De L’Église De Sardes',
    sections: [],
    pdf: { displayNumber: '7', startPage: '235', endPage: '277' },
};

const SARDIS_CONTENT: BookChapterContent = {
    book: CHURCH_AGES_FR,
    chapter: SARDIS,
    paragraphs: [
        {
            lineIndex: 5,
            kind: 'text',
            content: 'L’Âge de Sardes, ou cinquième âge de l’Église…',
            reference: { page: '237', pageStart: true, pageBreaks: [], footnotes: [] },
        },
    ],
};

const books = {
    getBooks: vi.fn(async () => [CHURCH_AGES_FR]),
    getChapters: vi.fn(async () => [
        { chapter: 0, label: '', title: 'Introduction', sections: [] },
        SARDIS,
    ]),
    getChapterContent: vi.fn(async () => SARDIS_CONTENT),
};

const OWNER_ANSWER = [
    'Voici les points essentiels, [An Exposition of the Seven Church Ages, « L’Âge de l’Église de SARDES », p. 89-90](wmb://book/1/fr/13/89).',
    'Le nom signifie « celui qui reste » ([p. 91](wmb://book/1/fr/13/91)).',
    '« Je connais tes œuvres » ([Apocalypse 3:1](wmb://bible/66N/3/1/lsg/Apocalypse)).',
    'Voir aussi [L’Âge de l’Église de Sardes, §27](wmb://sermon/60-1209/fr/3/27) et [Exposé, p. 237](wmb://book/1/fr/7/5).',
].join('\n\n');

function chip(text: string): HTMLElement {
    return screen.getByText(text).closest('.ai-reference-tag') as HTMLElement;
}

beforeEach(() => {
    vi.clearAllMocks();
    clearResolvedBookLinksForTesting();
    vi.stubGlobal('api', { books });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('book references in an assistant answer', () => {
    it('repairs, relabels or disables each book chip and leaves Bible and sermon chips as written', async () => {
        render(<AssistantMarkdown content={OWNER_ANSWER} streaming={false} />);

        await waitFor(() =>
            expect(screen.getByText('Exposé Des Sept Âges De L’Église, Chapitre 7')).toBeTruthy(),
        );
        expect(chip('Exposé Des Sept Âges De L’Église, Chapitre 7').dataset.href).toBe(
            'wmb://book/1/fr/7',
        );
        expect(chip('Exposé Des Sept Âges De L’Église, p. 237').dataset.href).toBe(
            'wmb://book/1/fr/7/5',
        );
        await waitFor(() => expect(chip('p. 91').getAttribute('aria-disabled')).toBe('true'));
        expect(chip('Apocalypse 3:1').dataset.href).toBe('wmb://bible/66N/3/1/lsg/Apocalypse');
        expect(chip('L’Âge de l’Église de Sardes, §27').dataset.href).toBe(
            'wmb://sermon/60-1209/fr/3/27',
        );
        expect(screen.queryByText(/An Exposition of the Seven Church Ages/)).toBeNull();
    });

    it('opens the repaired target, never the chapter the model wrote', async () => {
        render(<AssistantMarkdown content={OWNER_ANSWER} streaming={false} />);
        await waitFor(() =>
            expect(screen.getByText('Exposé Des Sept Âges De L’Église, Chapitre 7')).toBeTruthy(),
        );

        fireEvent.click(chip('Exposé Des Sept Âges De L’Église, Chapitre 7'));
        fireEvent.keyDown(chip('Exposé Des Sept Âges De L’Église, p. 237'), { key: 'Enter' });
        fireEvent.click(chip('p. 91'));
        fireEvent.click(chip('Apocalypse 3:1'));
        fireEvent.click(chip('L’Âge de l’Église de Sardes, §27'));

        expect(navigate.mock.calls.map(([href]) => href)).toEqual([
            'wmb://book/1/fr/7',
            'wmb://book/1/fr/7/5',
            'wmb://bible/66N/3/1/lsg/Apocalypse',
            'wmb://sermon/60-1209/fr/3/27',
        ]);
    });

    it('says why a disabled chip does nothing when it gets the keyboard focus', async () => {
        render(<AssistantMarkdown content={OWNER_ANSWER} streaming={false} />);
        await waitFor(() => expect(chip('p. 91').getAttribute('aria-disabled')).toBe('true'));

        expect(chip('p. 91').tabIndex).toBe(0);
        fireEvent.focus(chip('p. 91'));

        await waitFor(() => expect(screen.getByText('Référence introuvable')).toBeTruthy());
    });

    it('keeps the link as written and clickable when the catalogue cannot be read', async () => {
        books.getBooks.mockRejectedValue(new Error('ipc'));
        render(
            <AssistantMarkdown content="[Exposé, p. 237](wmb://book/1/fr/7/5)" streaming={false} />,
        );
        await act(async () => {
            await Promise.resolve();
        });

        fireEvent.click(chip('Exposé, p. 237'));
        expect(navigate).toHaveBeenCalledWith('wmb://book/1/fr/7/5');
        books.getBooks.mockReset();
        books.getBooks.mockImplementation(async () => [CHURCH_AGES_FR]);
    });

    it('reads the catalogue once for a link shown twice', async () => {
        const content =
            '[Exposé, p. 237](wmb://book/1/fr/7/5) [Exposé, p. 237](wmb://book/1/fr/7/5)';
        render(<AssistantMarkdown content={content} streaming={false} />);

        await waitFor(() =>
            expect(screen.getAllByText('Exposé Des Sept Âges De L’Église, p. 237')).toHaveLength(2),
        );
        expect(books.getChapterContent).toHaveBeenCalledTimes(1);
    });
});
