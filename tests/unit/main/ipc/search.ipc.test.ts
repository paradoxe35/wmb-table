import { describe, expect, it, vi } from 'vitest';
import { SearchChannels } from '@shared/ipc.types';
import type { SimilarSermonHit } from '@shared/types';

const mocks = vi.hoisted(() => ({
    registerHandler: vi.fn(),
    findSimilarSermons: vi.fn(),
}));

vi.mock('@main/ipc/ipc-bridge', () => ({ registerHandler: mocks.registerHandler }));
vi.mock('@main/services/tantivy.service', () => ({
    findSimilarSermons: mocks.findSimilarSermons,
}));
vi.mock('@main/database/repositories/suggestions.repository', () => ({}));
vi.mock('@main/services/search.service', () => ({ searchSermons: vi.fn() }));
vi.mock('@main/database/repositories/reference.repository', () => ({
    tantivyDatesToSermonIds: (dates: number[]) =>
        new Map(dates.map((date) => [date, [`sermon-${date}`]])),
}));
vi.mock('@main/services/reference-data.service', () => ({
    getSermonMeta: () => ({ title: 'Faith Is The Substance' }),
}));

const { registerSearchHandlers } = await import('@main/ipc/search.ipc');
registerSearchHandlers();
const handlers = new Map(
    mocks.registerHandler.mock.calls.map(([channel, handler]) => [
        channel as string,
        handler as (...args: unknown[]) => Promise<unknown>,
    ]),
);

async function findSimilar(snippet: string) {
    mocks.findSimilarSermons.mockResolvedValueOnce({
        hits: [
            {
                translationId: 1,
                tantivySermonDate: 470301,
                score: 3,
                paragraphs: [{ paragraphIndex: 32, snippet, score: 3 }],
            },
        ],
        total: 1,
    });
    const result = (await handlers.get(SearchChannels.findSimilarSermons)!(
        {},
        'en',
        1,
        470101,
        4,
    )) as { hits: SimilarSermonHit[] };
    return result.hits[0].paragraphs[0].snippet;
}

describe('similar sermons', () => {
    it('shows each excerpt without the markup', async () => {
        expect(
            await findSimilar(
                '^Now faith is the substance of things hoped for.^ ~[Congregation says, “Amen.”—Ed.]~',
            ),
        ).toBe('Now faith is the substance of things hoped for. [Congregation says, “Amen.”—Ed.]');
    });

    it('cuts a long excerpt after the markup is gone', async () => {
        const excerpt = await findSimilar(`^${'a'.repeat(299)}^ b`);
        expect(excerpt).toBe('a'.repeat(299) + ' ');
    });
});
