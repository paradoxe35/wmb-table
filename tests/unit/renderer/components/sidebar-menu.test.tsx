import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDefaultAiSettings, type AiSettings } from '@shared/ai.types';

const appState = { mainView: 'options', optionView: 'history', showOptions: vi.fn() };

vi.mock('@renderer/stores', () => ({
    useAppStore: (selector: (state: typeof appState) => unknown) => selector(appState),
}));

vi.mock('@renderer/components/audio-document-player-indicator', () => ({
    default: () => null,
}));

const { default: SidebarMenu } = await import('@renderer/components/layout/sidebar-menu');

function renderWithStoredSettings(settings: AiSettings): string {
    vi.stubGlobal('window', {
        api: {
            ai: { getSettings: vi.fn().mockResolvedValue(settings) },
            on: { switchOnOptions: vi.fn(() => () => undefined) },
        },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    });
    return renderToStaticMarkup(<SidebarMenu collapsed={false} />);
}

describe('SidebarMenu', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('has no Bible page: the Bible lives in the right column and the Search page', () => {
        const html = renderWithStoredSettings(createDefaultAiSettings());
        const keys = [...html.matchAll(/data-menu-id="[^"]*-test-id-([a-z-]+)"/g)].map((m) => m[1]);
        expect(keys).toEqual([
            'history',
            'search',
            'subject',
            'editor',
            'highlights',
            'ai-chat',
            'settings',
        ]);
    });

    it('shows the assistant with the default settings', () => {
        const html = renderWithStoredSettings(createDefaultAiSettings());
        expect(html).toMatch(/data-menu-id="[^"]*ai-chat"/);
        expect(html).toContain('Assistant');
    });

    it('shows the assistant for an old profile that turned it off', () => {
        const html = renderWithStoredSettings({ ...createDefaultAiSettings(), enabled: false });
        expect(html).toMatch(/data-menu-id="[^"]*ai-chat"/);
    });

    it('keeps Settings in a footer outside the scrolling list, so a short window never hides it', () => {
        const html = renderWithStoredSettings(createDefaultAiSettings());
        const main = html.indexOf('sidebar-menu__main');
        const footer = html.indexOf('sidebar-menu__footer');
        const history = html.search(/data-menu-id="[^"]*-history"/);
        const settings = html.search(/data-menu-id="[^"]*-settings"/);
        expect(main).toBeGreaterThanOrEqual(0);
        expect(history).toBeGreaterThan(main);
        expect(history).toBeLessThan(footer);
        expect(settings).toBeGreaterThan(footer);
    });
});
