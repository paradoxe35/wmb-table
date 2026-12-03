// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import { useAppStore, useDocumentTabsStore } from '@renderer/stores';
import Highlights from '@renderer/views/options/highlights';
import Subject from '@renderer/views/options/subject';
import { useWmbReferenceModal } from '@renderer/components/wmb-reference';
import { buildSermonWmbLink } from '@shared/wmb-link';
import {
    buildParagraphReference,
    buildSermonDocumentIdentity,
    type HighlightItem,
    type NoteItemReference,
    type SubjectDocumentItem,
} from '@shared/types';

vi.mock('@renderer/hooks', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@renderer/hooks')>()),
    useOpenDocumentRequest: () => vi.fn(),
}));

const SERMON = buildSermonDocumentIdentity('47-0412', 2, 'fr');
const TITLE = 'La foi est une ferme assurance';
const now = new Date(2026, 10, 29, 10);
const MARKED_PARAGRAPH =
    '^Or la foi est une ferme assurance.^ ~[L’assemblée dit : “Amen.”—N.D.É.]~';
const PLAIN_PARAGRAPH = 'Or la foi est une ferme assurance. [L’assemblée dit : “Amen.”—N.D.É.]';

/** Saved by a version that showed the markup, so the text carries it. */
function highlightItem(): HighlightItem {
    return {
        id: 'hl1',
        groupId: 'g1',
        documentTitle: TITLE,
        documentIdentity: SERMON,
        paragraphIndex: 32,
        startOffset: 0,
        endOffset: 35,
        textSnippet: '^Or la foi est une ferme assurance',
        color: '#ffeb3b',
        languageCode: 'fr',
        createdAt: now,
        updatedAt: now,
    };
}

function subjectItem(): SubjectDocumentItem {
    return {
        id: 'si1',
        subjectId: 's1',
        sortOrder: 0,
        documentTitle: TITLE,
        documentReference: buildParagraphReference(SERMON, 32),
        textContent: MARKED_PARAGRAPH,
        createdAt: now,
        updatedAt: now,
    };
}

const noteReference: NoteItemReference = {
    id: 'r1',
    label: 'ref',
    noteId: 'n1',
    documentTitle: TITLE,
    documentReference: buildParagraphReference(SERMON, 32),
    textContent: MARKED_PARAGRAPH,
    createdAt: now,
    updatedAt: now,
};

beforeAll(async () => {
    await i18n.changeLanguage('fr');
});

beforeEach(() => {
    useAppStore.setState({ contentLanguage: 'fr' });
    useDocumentTabsStore.setState({ pendingNavigation: null });
    vi.stubGlobal('api', {
        highlights: {
            search: vi.fn(async () => ({
                items: [highlightItem()],
                total: 1,
                page: 0,
                pageSize: 20,
                hasMore: false,
            })),
        },
        subjects: {
            getAll: vi.fn(async () => [
                { id: 's1', name: 'La foi', date: '', documents: [], active: true },
            ]),
            getItems: vi.fn(async () => [subjectItem()]),
        },
        notes: { getReference: vi.fn(async () => noteReference) },
        documents: {
            getSermonContent: vi.fn(async () => ({
                meta: { title: TITLE, dateMs: 0, location: null },
                paragraphs: [{ paragraphIndex: 32, content: MARKED_PARAGRAPH }],
            })),
        },
    });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('sermon entries saved with markup', () => {
    it('shows a highlight snippet without its markers', async () => {
        render(<Highlights />);

        expect(await screen.findByText('32. Or la foi est une ferme assurance')).toBeTruthy();
    });

    it('shows a subject reference without its markers', async () => {
        render(
            <AntApp>
                <Subject />
            </AntApp>,
        );

        expect(await screen.findByText(PLAIN_PARAGRAPH, { exact: false })).toBeTruthy();
        expect(screen.queryByText(/\^/)).toBeNull();
    });

    it('previews a note reference without its markers', async () => {
        const { result } = renderHook(() => useWmbReferenceModal());
        act(() => result.current.showFromNoteReference('r1'));

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.content).toMatchObject({ paragraphText: PLAIN_PARAGRAPH });
    });

    it('previews a sermon link without its markers', async () => {
        const { result } = renderHook(() => useWmbReferenceModal());
        const href = buildSermonWmbLink({
            type: 'sermon',
            sermonId: '47-0412',
            languageCode: 'fr',
            translationId: 2,
            paragraphIndex: 32,
        });
        act(() => {
            result.current.showFromWmbHref(href);
        });

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.content).toMatchObject({ paragraphText: PLAIN_PARAGRAPH });
    });
});
