// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import i18n from '@renderer/i18n';
import { LocalityTag } from '@renderer/views/options/settings/tts-shared';

afterEach(async () => {
    await act(() => i18n.changeLanguage('fr'));
});

describe('LocalityTag', () => {
    it.each([
        ['fr', 'Internet'],
        ['en', 'Internet'],
        ['es', 'Internet'],
        ['pt', 'Internet'],
        ['sw', 'Mtandao'],
    ])('names a voice that needs a connection "%s: %s"', async (language, label) => {
        await act(() => i18n.changeLanguage(language));
        const { container } = render(<LocalityTag type="remote" />);
        expect(screen.getByText(label)).toBeTruthy();
        expect(container.querySelector('.anticon-global')).toBeTruthy();
    });

    it('keeps the local tag', async () => {
        await act(() => i18n.changeLanguage('en'));
        render(<LocalityTag type="local" />);
        expect(screen.getByText('Local')).toBeTruthy();
    });
});
