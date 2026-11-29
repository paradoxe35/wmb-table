import { HighlightChannels } from '@shared/ipc.types';
import { registerHandler } from './ipc-bridge';
import * as highlightsRepo from '@main/database/repositories/highlights.repository';
import { exportHtmlToPdf } from '@main/lib/pdf-export';
import { buildHighlightsExportHtml } from '@main/lib/highlights-export';
import { withBookCitations } from '@main/services/books/book-line-citations';
import type { HighlightItem } from '@shared/types';

function locateBookLine(item: HighlightItem) {
    return item.documentIdentity.documentType === 'book'
        ? {
              identity: item.documentIdentity,
              lineIndex: item.paragraphIndex,
              range: { start: item.startOffset, end: item.endOffset },
          }
        : null;
}

export function registerHighlightsHandlers(): void {
    registerHandler(
        HighlightChannels.search,
        async (_event, query, page, pageSize, languageCode) => {
            const result = highlightsRepo.search(query, page, pageSize, languageCode);
            return { ...result, items: await withBookCitations(result.items, locateBookLine) };
        },
    );

    registerHandler(HighlightChannels.getByDocument, async (_event, documentIdentity) => {
        return highlightsRepo.getByDocument(documentIdentity);
    });

    registerHandler(HighlightChannels.create, async (_event, data) => {
        return highlightsRepo.create(data);
    });

    registerHandler(HighlightChannels.update, async (_event, id, data) => {
        return highlightsRepo.update(id, data);
    });

    registerHandler(HighlightChannels.delete, async (_event, id) => {
        highlightsRepo.deleteHighlight(id);
    });

    registerHandler(HighlightChannels.exportPdf, async (_event, languageCode) => {
        const result = highlightsRepo.search('', 0, 99999, languageCode);
        if (result.items.length === 0) {
            return { status: 'empty' } as const;
        }

        const html = await buildHighlightsExportHtml(
            await withBookCitations(result.items, locateBookLine),
        );
        return exportHtmlToPdf({
            html,
            defaultName: 'soulignages',
            directory: 'highlights',
        });
    });
}
