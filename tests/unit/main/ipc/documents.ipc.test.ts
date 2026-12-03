import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentChannels } from '@shared/ipc.types';
import type { SermonMeta } from '@shared/types';

const { registerHandlerMock, getSermonMetaMock, getTranslationsMock, getParagraphsMock } =
    vi.hoisted(() => ({
        registerHandlerMock: vi.fn(),
        getSermonMetaMock: vi.fn(),
        getTranslationsMock: vi.fn(),
        getParagraphsMock: vi.fn(),
    }));

vi.mock('@main/ipc/ipc-bridge', () => ({ registerHandler: registerHandlerMock }));
vi.mock('@main/database/repositories/tabs.repository', () => ({}));
vi.mock('@main/database/repositories/reading-positions.repository', () => ({}));
vi.mock('@main/services/reference-data.service', () => ({
    getSermonMeta: getSermonMetaMock,
    getTranslationsForSermonInLanguage: getTranslationsMock,
}));
vi.mock('@main/services/tantivy.service', () => ({
    getSermonParagraphs: getParagraphsMock,
    getInstalledLanguages: vi.fn(() => ['fr']),
}));

function meta(translationId: number): SermonMeta {
    return {
        id: `fr:${translationId}:65-1212`,
        translationId,
        languageCode: 'fr',
        sermonId: '65-1212',
        title: 'La Communion',
        enTitle: 'Communion',
        audioLink: null,
        translationName: translationId === 2 ? 'SHP' : 'VGR',
        dateMs: -127958400000,
        minutes: 60,
        location: null,
        cityState: null,
    };
}

async function getSermonContent(translationId: number) {
    const { registerDocumentsHandlers } = await import('@main/ipc/documents.ipc');
    registerDocumentsHandlers();
    const handler = registerHandlerMock.mock.calls.find(
        ([channel]) => channel === DocumentChannels.getSermonContent,
    )?.[1];
    return handler({}, 'fr', translationId, '65-1212');
}

describe('getSermonContent', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getParagraphsMock.mockResolvedValue([{ paragraphIndex: 1, content: 'Texte' }]);
    });

    it('reads the asked translation when the installed pack has it', async () => {
        getSermonMetaMock.mockReturnValue(meta(3));

        const content = await getSermonContent(3);

        expect(content.meta.translationId).toBe(3);
        expect(getParagraphsMock).toHaveBeenCalledWith('fr', 3, -127958400000);
        expect(getTranslationsMock).not.toHaveBeenCalled();
    });

    it('falls back to the first installed translation when the asked one has no text', async () => {
        getSermonMetaMock.mockReturnValue(null);
        getTranslationsMock.mockReturnValue([meta(2), meta(3)]);

        const content = await getSermonContent(4);

        expect(content.meta.translationId).toBe(2);
        expect(getParagraphsMock).toHaveBeenCalledWith('fr', 2, -127958400000);
    });

    it('answers null when no translation of the sermon is left', async () => {
        getSermonMetaMock.mockReturnValue(null);
        getTranslationsMock.mockReturnValue([]);

        expect(await getSermonContent(4)).toBeNull();
        expect(getParagraphsMock).not.toHaveBeenCalled();
    });
});
