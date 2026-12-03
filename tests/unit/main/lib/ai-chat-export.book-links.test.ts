import { describe, expect, it, vi } from 'vitest';
import type { AiConversation, AiMessage } from '@shared/ai.types';
import type { ResolvedBookLink } from '@shared/book-link-resolution';

vi.mock('electron', () => ({ app: { getLocale: () => 'fr', isPackaged: false } }));

const { buildAiConversationExportHtml } = await import('@main/lib/ai-chat-export');

const CONVERSATION: AiConversation = {
    id: 'c1',
    title: 'Sardes',
    summary: null,
    aiTitle: false,
    createdAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
};

function answer(content: string): AiMessage {
    return {
        id: 'm1',
        conversationId: 'c1',
        role: 'assistant',
        content,
        toolCalls: [],
        toolResults: [],
        createdAt: '2026-12-02T10:00:00.000Z',
    };
}

const RESOLUTIONS: Record<string, ResolvedBookLink> = {
    'wmb://book/1/en/13/89': {
        status: 'resolved',
        href: 'wmb://book/1/fr/7',
        label: 'Exposé Des Sept Âges De L’Église, Chapitre 7',
    },
    'wmb://book/1/fr/13/91': { status: 'unresolved', reason: 'page-only' },
    'wmb://book/2/en/62/7': {
        status: 'resolved',
        href: 'wmb://book/2/en/62/7',
        label: 'Spiritual Building Stone No. 62, [4] “The Seventh Seal” (63-0324E), par. 23',
    },
};

describe('the PDF of a conversation', () => {
    it('cites book links as the chips do and never prints a link the library cannot place', async () => {
        const resolveBookLink = vi.fn(async (href: string) => RESOLUTIONS[href]);
        const html = await buildAiConversationExportHtml(
            CONVERSATION,
            [
                answer(
                    [
                        'Voir [An Exposition of the Seven Church Ages, « L’Âge de l’Église de SARDES », p. 89-90](wmb://book/1/en/13/89).',
                        'Le nom ([p. 91](wmb://book/1/fr/13/91)).',
                        'Une pierre [Stone 62, [4]](wmb://book/2/en/62/7).',
                        'Un sermon [L’Âge de l’Église de Sardes, §27](wmb://sermon/60-1209/fr/3/27).',
                    ].join('\n\n'),
                ),
            ],
            resolveBookLink,
        );

        expect(html).toContain(
            '<span class="reference-link">Exposé Des Sept Âges De L’Église, Chapitre 7</span>',
        );
        expect(html).not.toContain('An Exposition of the Seven Church Ages');
        expect(html).toContain(
            '<span class="reference-link reference-link--unresolved">p. 91</span>',
        );
        expect(html).toContain('[4] “The Seventh Seal” (63-0324E), par. 23');
        expect(html).toContain(
            '<span class="reference-link">L’Âge de l’Église de Sardes, §27</span>',
        );
        expect(resolveBookLink.mock.calls.map(([href, label]) => [href, label])).toEqual([
            [
                'wmb://book/1/en/13/89',
                'An Exposition of the Seven Church Ages, « L’Âge de l’Église de SARDES », p. 89-90',
            ],
            ['wmb://book/1/fr/13/91', 'p. 91'],
            ['wmb://book/2/en/62/7', 'Stone 62, [4]'],
        ]);
    });

    it('cites a reference a model wrapped in 【】 brackets like the chips', async () => {
        const html = await buildAiConversationExportHtml(
            CONVERSATION,
            [answer('Période【p. 89-90】(wmb://book/1/en/13/89).')],
            async (href) => RESOLUTIONS[href],
        );

        expect(html).toContain(
            '<span class="reference-link">Exposé Des Sept Âges De L’Église, Chapitre 7</span>',
        );
        expect(html).not.toContain('wmb://');
    });

    it('keeps the model label when the catalogue cannot be read', async () => {
        const html = await buildAiConversationExportHtml(
            CONVERSATION,
            [answer('[Exposé, p. 237](wmb://book/1/fr/7/5)')],
            async () => ({ status: 'unverified' }),
        );

        expect(html).toContain('<span class="reference-link">Exposé, p. 237</span>');
    });
});
