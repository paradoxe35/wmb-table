// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SermonContent, SermonTab } from '@shared/types';
import { selectActiveSermonTab, useDocumentTabsStore } from '@renderer/stores';
import { useSermonContent } from '@renderer/views/document-view/hooks';

function content(translationId: number, title: string): SermonContent {
    return {
        meta: {
            id: `fr:${translationId}:65-1212`,
            translationId,
            languageCode: 'fr',
            sermonId: '65-1212',
            title,
            enTitle: 'Communion',
            audioLink: null,
            translationName: translationId === 2 ? 'SHP' : 'T4',
            dateMs: -127958400000,
            minutes: 60,
            location: null,
            cityState: null,
        },
        paragraphs: [{ paragraphIndex: 1, translationId, sermonId: 0, content: title }],
    } as SermonContent;
}

function openTab(translationId: number, documentId = '65-1212'): void {
    const tab: SermonTab = {
        type: 'sermon',
        title: 'Le repas du Seigneur',
        documentId,
        translationId,
        languageCode: 'fr',
        active: true,
    };
    useDocumentTabsStore.setState({ tabs: [tab], hydrated: true });
}

let getSermonContent: ReturnType<typeof vi.fn>;

beforeEach(() => {
    getSermonContent = vi.fn();
    (window as unknown as { api: unknown }).api = { documents: { getSermonContent } };
});

describe('useSermonContent', () => {
    it('moves a saved tab to the translation that was read when its own is not installed', async () => {
        getSermonContent.mockResolvedValue(content(2, 'La Communion'));
        openTab(4);

        const { result } = renderHook(() => useSermonContent());

        await waitFor(() => expect(result.current.content?.meta.translationId).toBe(2));
        expect(result.current.unavailable).toBe(false);
        expect(selectActiveSermonTab(useDocumentTabsStore.getState())).toMatchObject({
            translationId: 2,
            title: 'La Communion',
        });
        expect(getSermonContent).toHaveBeenCalledTimes(1);
        expect(getSermonContent).toHaveBeenCalledWith('fr', 4, '65-1212');
    });

    it('reports a sermon with no translation left in the language', async () => {
        getSermonContent.mockResolvedValue(null);
        openTab(4, '65-1207');

        const { result } = renderHook(() => useSermonContent());

        await waitFor(() => expect(result.current.unavailable).toBe(true));
        expect(result.current.content).toBeNull();
        expect(result.current.loading).toBe(false);
    });

    it('does not call other load errors unavailable', async () => {
        getSermonContent.mockRejectedValue(new Error('Tantivy worker restarted'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        openTab(4, '65-1208');

        const { result } = renderHook(() => useSermonContent());

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.unavailable).toBe(false);
        expect(result.current.content).toBeNull();
    });
});
