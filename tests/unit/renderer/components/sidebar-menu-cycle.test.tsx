// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import { useAppStore } from '@renderer/stores/app.store';

vi.mock('@renderer/components/audio-document-player-indicator', () => ({
    default: () => null,
}));

const { default: SidebarMenu } = await import('@renderer/components/layout/sidebar-menu');

let nextOption: () => void;

beforeEach(() => {
    (window as unknown as { api: unknown }).api = {
        on: {
            switchOnOptions: (callback: () => void) => {
                nextOption = callback;
                return () => undefined;
            },
        },
    };
});

afterEach(cleanup);

describe('Ctrl+Shift+Tab through the left menu', () => {
    it('goes from Soulignages back to Historique, with no Bible page in between', () => {
        useAppStore.setState({ mainView: 'options', optionView: 'history' });
        render(<SidebarMenu collapsed={false} />);
        const visited: string[] = [];
        for (let i = 0; i < 5; i++) {
            act(() => nextOption());
            visited.push(useAppStore.getState().optionView);
        }
        expect(visited).toEqual(['search', 'subject', 'editor', 'highlights', 'history']);
    });
});

describe('the option view at start', () => {
    it('is Search, since the open page is never saved in a profile', async () => {
        vi.resetModules();
        const { useAppStore: freshStore } = await import('@renderer/stores/app.store');
        expect(freshStore.getState().optionView).toBe('search');
    });
});
