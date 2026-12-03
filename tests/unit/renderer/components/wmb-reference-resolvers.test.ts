// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveSermonFromWmb } from '@renderer/components/wmb-reference/resolvers';

const REF = {
    type: 'sermon' as const,
    sermonId: '55-0117',
    languageCode: 'cs',
    translationId: 1,
    paragraphIndex: 4,
};

let getSermonContent: ReturnType<typeof vi.fn>;

beforeEach(() => {
    getSermonContent = vi.fn();
    (window as unknown as { api: unknown }).api = { documents: { getSermonContent } };
});

describe('resolveSermonFromWmb', () => {
    it('titles a link to a removed translation with the translation that was read instead', async () => {
        getSermonContent.mockResolvedValue({
            meta: { title: 'Společenství', dateMs: 1, location: 'Phoenix', translationId: 2 },
            paragraphs: [{ paragraphIndex: 4, content: 'Text' }],
        });

        const preview = await resolveSermonFromWmb(REF);

        expect(getSermonContent).toHaveBeenCalledWith('cs', 1, '55-0117');
        expect(preview.title).toBe('Společenství');
        expect(preview.paragraphText).toBe('Text');
    });

    it('falls back to the sermon id when nothing of the sermon is left', async () => {
        getSermonContent.mockResolvedValue(null);

        const preview = await resolveSermonFromWmb({ ...REF, sermonId: '57-0922M' });

        expect(preview.title).toBe('57-0922M');
        expect(preview.paragraphText).toBeNull();
    });
});
