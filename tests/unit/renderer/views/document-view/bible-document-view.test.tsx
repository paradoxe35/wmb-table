// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import type { BibleBook, BibleTab, BibleVersionInfo } from '@shared/types';
import { useAppStore } from '@renderer/stores/app.store';
import { useBibleStore } from '@renderer/stores/bible.store';
import { useDocumentTabsStore } from '@renderer/stores/document-tabs.store';

class IntersectionObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
globalThis.IntersectionObserver ??=
    IntersectionObserverStub as unknown as typeof IntersectionObserver;

const { default: BibleDocumentView } =
    await import('@renderer/views/document-view/bible-document-view');

const LSG: BibleVersionInfo = {
    langCode: 'fr',
    abbreviation: 'lsg',
    name: 'Louis Segond',
    available: false,
};
const JOHN_3_16: BibleBook = {
    id: '43N-3-16',
    bookName: 'Jean',
    book: '43N',
    testament: 'N',
    chapter: '3',
    verse: '16',
    content: 'Car Dieu a tant aimé le monde.',
};
const TAB: BibleTab = {
    type: 'bible',
    title: 'Jean 3 (LSG)',
    documentId: '43N:3',
    bibleBook: '43N',
    bibleChapter: '3',
    bibleVersionAbbreviation: 'lsg',
    active: true,
};
const NOT_DOWNLOADED = 'Cette version de la Bible n’est pas téléchargée';
const OFFLINE = 'La liste des Bibles se charge dès que vous êtes connecté à internet.';

let allVersions: BibleVersionInfo[];
let bible: Record<string, ReturnType<typeof vi.fn>>;

function renderTab(): void {
    useDocumentTabsStore.setState({ tabs: [TAB], hydrated: true });
    render(<BibleDocumentView />);
}

beforeEach(() => {
    allVersions = [LSG];
    bible = {
        getAllVersions: vi.fn(async () => allVersions),
        getBooks: vi.fn(async () => (allVersions[0]?.available ? [JOHN_3_16] : [])),
        getIndexes: vi.fn(async () => ({})),
        downloadVersion: vi.fn(() => new Promise(() => undefined)),
    };
    (window as unknown as { api: unknown }).api = {
        bible,
        documents: {
            getReadingPosition: vi.fn(async () => null),
            saveReadingPosition: vi.fn(async () => undefined),
        },
        highlights: { getByDocument: vi.fn(async () => []) },
        tts: { stopPlayback: vi.fn(async () => undefined) },
    };
    useAppStore.setState({ contentLanguage: 'fr', mainView: 'document', activeBibleVersion: null });
    useBibleStore.setState({
        versions: [LSG],
        indexCurrent: true,
        indexLoading: false,
        indexRefreshRequest: 0,
        downloadProgress: {},
    });
});

afterEach(() => {
    cleanup();
});

describe('a Bible tab whose version is not downloaded', () => {
    it('offers the download of its version instead of an empty chapter', async () => {
        renderTab();

        await screen.findByText(NOT_DOWNLOADED);

        fireEvent.click(screen.getByRole('button', { name: /Louis Segond/ }));

        expect(bible.downloadVersion).toHaveBeenCalledWith('lsg');
        expect(useBibleStore.getState().downloadProgress).toEqual({ lsg: 0 });
    });

    it('reads the chapter once the version is downloaded', async () => {
        renderTab();
        await screen.findByText(NOT_DOWNLOADED);

        allVersions = [{ ...LSG, available: true }];
        act(() => useBibleStore.setState({ versions: allVersions }));

        await screen.findByText(JOHN_3_16.content);
        expect(screen.queryByText(NOT_DOWNLOADED)).toBeNull();
    });

    it('says a version missing from the current list is no longer offered', async () => {
        allVersions = [];
        renderTab();

        await screen.findByText(NOT_DOWNLOADED);
        screen.getByText('Cette version n’est plus proposée au téléchargement.');
        expect(screen.queryByRole('button', { name: /Louis Segond/ })).toBeNull();
        expect(useBibleStore.getState().indexRefreshRequest).toBe(0);
    });

    it('offers no download while the list comes from an older release cache', async () => {
        useBibleStore.setState({ indexCurrent: false });
        renderTab();

        await screen.findByText(OFFLINE);
        expect(screen.queryByRole('button', { name: /Louis Segond/ })).toBeNull();
        expect(useBibleStore.getState().indexRefreshRequest).toBe(1);
    });

    it('shows no offline text while the index is being fetched', async () => {
        useBibleStore.setState({ indexCurrent: false, indexLoading: true });
        renderTab();

        await screen.findByText(NOT_DOWNLOADED);
        expect(screen.queryByText(OFFLINE)).toBeNull();
    });

    it('reads the active version even before the list is fresh', async () => {
        allVersions = [{ ...LSG, available: false }];
        bible.getBooks.mockResolvedValue([JOHN_3_16]);
        useAppStore.setState({ activeBibleVersion: { ...LSG, available: true } });
        renderTab();

        await waitFor(() => expect(screen.getByText(JOHN_3_16.content)).toBeTruthy());
        expect(screen.queryByText(NOT_DOWNLOADED)).toBeNull();
    });
});
