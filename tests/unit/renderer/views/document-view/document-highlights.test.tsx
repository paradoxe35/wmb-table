// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentIdentity, HighlightItem } from '@shared/types';
import { useDocumentHighlights } from '@renderer/views/document-view/hooks/document-interaction-hooks';

function sermon(translationId: number): DocumentIdentity {
    return { documentType: 'sermon', languageCode: 'fr', sermonId: '65-1212', translationId };
}

function highlight(id: string): HighlightItem {
    return { id, paragraphIndex: 3 } as HighlightItem;
}

let getByDocument: ReturnType<typeof vi.fn>;

beforeEach(() => {
    getByDocument = vi.fn();
    (window as unknown as { api: unknown }).api = { highlights: { getByDocument } };
});

describe('useDocumentHighlights', () => {
    it('does not paint the previous translation’s highlights once the tab moves to another', async () => {
        let resolveFallback: (items: HighlightItem[]) => void = () => {};
        getByDocument.mockImplementation((identity: DocumentIdentity) =>
            identity.documentType === 'sermon' && identity.translationId === 4
                ? Promise.resolve([highlight('saved-on-t4')])
                : new Promise((resolve) => (resolveFallback = resolve)),
        );

        const { result, rerender } = renderHook(({ identity }) => useDocumentHighlights(identity), {
            initialProps: { identity: sermon(4) },
        });
        await waitFor(() =>
            expect(result.current.highlights.map((h) => h.id)).toEqual(['saved-on-t4']),
        );

        rerender({ identity: sermon(2) });
        expect(result.current.highlights).toEqual([]);
        expect(result.current.highlightsByParagraph.size).toBe(0);

        resolveFallback([highlight('saved-on-shp')]);
        await waitFor(() =>
            expect(result.current.highlights.map((h) => h.id)).toEqual(['saved-on-shp']),
        );
    });

    it('ignores a late answer for a document that is no longer shown', async () => {
        let resolveFirst: (items: HighlightItem[]) => void = () => {};
        getByDocument
            .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
            .mockResolvedValueOnce([highlight('shp')]);

        const { result, rerender } = renderHook(({ identity }) => useDocumentHighlights(identity), {
            initialProps: { identity: sermon(4) },
        });
        rerender({ identity: sermon(2) });
        await waitFor(() => expect(result.current.highlights.map((h) => h.id)).toEqual(['shp']));

        resolveFirst([highlight('t4')]);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(result.current.highlights.map((h) => h.id)).toEqual(['shp']);
    });
});
