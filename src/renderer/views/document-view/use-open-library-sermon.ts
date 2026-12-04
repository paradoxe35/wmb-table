import { useCallback } from 'react';
import { buildPendingNavigation, useOpenDocumentRequest, useSermonLookup } from '@renderer/hooks';
import { useDocumentTabsStore } from '@renderer/stores';
import {
    buildParagraphReference,
    buildSermonDocumentIdentity,
    type SermonListItemWithTranslations,
} from '@shared/types';

function hasTextSelection(): boolean {
    const selection = window.getSelection();
    return !!selection && !selection.isCollapsed;
}

/**
 * Opens a sermon a book cites, in the library language, at the paragraph a Reference list names,
 * else at its start, with nothing flashed. A click that ends a text selection opens nothing.
 */
export function useOpenLibrarySermon() {
    const { getSermonById } = useSermonLookup();
    const openDocumentRequest = useOpenDocumentRequest();
    const setPendingNavigation = useDocumentTabsStore((s) => s.setPendingNavigation);

    const open = useCallback(
        (sermon: SermonListItemWithTranslations, paragraph?: number) => {
            if (hasTextSelection()) return;
            const request = {
                title: sermon.title,
                documentType: 'sermon',
                sermonId: sermon.sermonId,
                translationId: sermon.translationId,
                languageCode: sermon.languageCode,
            } as const;
            const identity = buildSermonDocumentIdentity(
                sermon.sermonId,
                sermon.translationId,
                sermon.languageCode,
            );
            setPendingNavigation({
                ...buildPendingNavigation(
                    request,
                    buildParagraphReference(identity, paragraph ?? 1),
                ),
                ...(paragraph ? {} : { atStart: true }),
            });
            void openDocumentRequest(request);
        },
        [openDocumentRequest, setPendingNavigation],
    );

    return { getSermonById, open };
}
