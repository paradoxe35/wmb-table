// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SelectProps } from 'antd';
import type { TtsSettings } from '@shared/tts.types';

let lastSelect: SelectProps | null = null;
let contentLanguage: string | null = 'fr';

vi.mock('antd', async (importOriginal) => ({
    ...(await importOriginal<typeof import('antd')>()),
    Select: (props: SelectProps) => {
        lastSelect = props;
        return null;
    },
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, values?: Record<string, string>) =>
            key.replace(/{{(\w+)}}/g, (_, name: string) => values?.[name] ?? ''),
    }),
}));
vi.mock('@renderer/stores/app.store', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage }),
}));
vi.mock('@renderer/hooks', () => ({ useResolvedUiLanguage: () => 'fr' }));

const voice = (name: string, lang: string, isDefault = false) =>
    ({
        name,
        lang,
        voiceURI: name,
        default: isDefault,
        localService: true,
    }) as SpeechSynthesisVoice;

const AFRIKAANS = voice('Afrikaans espeak-ng', 'af', true);
const AMERICAN = voice('English (America) espeak-ng', 'en-US');
const BELGIAN = voice('French (Belgium) espeak-ng', 'fr-BE');
const FRENCH = voice('French (France) espeak-ng', 'fr-FR');
const FRENCH_ADAM = voice('French (France)+Adam espeak-ng', 'fr-FR');
const ESPEAK = [AFRIKAANS, AMERICAN, BELGIAN, FRENCH, FRENCH_ADAM];

let available: SpeechSynthesisVoice[] = ESPEAK;
const listeners = new Set<() => void>();
Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
        getVoices: () => available,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    },
});

const { default: BrowserConfig } =
    await import('@renderer/views/options/settings/tts-provider-browser');

function renderPicker(voiceId: string | undefined, onUpdate = vi.fn()) {
    const settings = {
        providers: { browser: { voiceId, pitch: 1, volume: 1 } },
    } as unknown as TtsSettings;
    const view = render(<BrowserConfig settings={settings} onUpdate={onUpdate} />);
    return { view, select: () => lastSelect!, onUpdate };
}

type Group = { label: string; options: { label: string; value: string }[] };
const groups = (select: SelectProps) =>
    (select.options as Group[]).map((group) => ({
        label: group.label,
        values: group.options.map((option) => option.value),
    }));

beforeEach(() => {
    lastSelect = null;
    contentLanguage = 'fr';
    available = ESPEAK;
    listeners.clear();
});

describe('BrowserConfig voice picker', () => {
    it('shows the automatic voice of the library language in the placeholder, with no value', () => {
        const { select } = renderPicker(undefined);
        expect(select().value).toBeUndefined();
        expect(select().placeholder).toBe('Automatique : French (France) espeak-ng');
        contentLanguage = 'en';
        renderPicker(undefined);
        expect(lastSelect!.placeholder).toBe('Automatique : English (America) espeak-ng');
    });

    it('shows a chosen voice as the value, the automatic one included', () => {
        expect(renderPicker(BELGIAN.voiceURI).select().value).toBe(BELGIAN.voiceURI);
        expect(renderPicker(FRENCH.voiceURI).select().value).toBe(FRENCH.voiceURI);
    });

    it('treats a chosen voice the computer no longer has as automatic', () => {
        expect(renderPicker('Removed voice').select().value).toBeUndefined();
    });

    it('lists the library language voices before their variants', () => {
        expect(groups(renderPicker(undefined).select())).toEqual([
            { label: 'Voix principales', values: [BELGIAN.voiceURI, FRENCH.voiceURI] },
            { label: 'Variantes', values: [FRENCH_ADAM.voiceURI] },
        ]);
    });

    it('keeps a chosen voice of another language listed', () => {
        const { select } = renderPicker(AMERICAN.voiceURI);
        expect(select().value).toBe(AMERICAN.voiceURI);
        expect(groups(select())[0].values).toEqual([
            AMERICAN.voiceURI,
            BELGIAN.voiceURI,
            FRENCH.voiceURI,
        ]);
    });

    it('lists the voices flat when the computer has no variants', () => {
        available = [AMERICAN, BELGIAN, FRENCH];
        expect(renderPicker(undefined).select().options).toEqual([
            { label: `${BELGIAN.name} (fr-BE)`, value: BELGIAN.voiceURI },
            { label: `${FRENCH.name} (fr-FR)`, value: FRENCH.voiceURI },
        ]);
    });

    it('saves the picked voice, and clearing goes back to automatic', () => {
        const { select, onUpdate } = renderPicker(BELGIAN.voiceURI);
        act(() => select().onChange?.(FRENCH.voiceURI, []));
        expect(onUpdate).toHaveBeenLastCalledWith({
            providers: { browser: expect.objectContaining({ voiceId: FRENCH.voiceURI }) },
        });
        expect(select().allowClear).toBeTruthy();
        act(() => select().onChange?.(undefined, []));
        expect(onUpdate).toHaveBeenLastCalledWith({
            providers: { browser: expect.objectContaining({ voiceId: undefined }) },
        });
    });

    it('fills the list when the computer reports its voices late', () => {
        available = [];
        const { select } = renderPicker(undefined);
        expect(select().options).toEqual([]);
        expect(select().placeholder).toBe('Voix par défaut du système');

        available = ESPEAK;
        act(() => listeners.forEach((listener) => listener()));
        expect(select().placeholder).toBe('Automatique : French (France) espeak-ng');
        expect(groups(select())[0].values).toEqual([BELGIAN.voiceURI, FRENCH.voiceURI]);
    });

    it('stops listening once closed', () => {
        const { view } = renderPicker(undefined);
        expect(listeners.size).toBe(1);
        view.unmount();
        expect(listeners.size).toBe(0);
    });
});
