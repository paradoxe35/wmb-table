// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { message, type SelectProps } from 'antd';
import {
    createDefaultTtsSettings,
    type TtsProviderSettings,
    type TtsProviderType,
    type TtsSettings,
} from '@shared/tts.types';

const selects: SelectProps[] = [];
type ProviderCardProps = { onUpdate: (partial: Partial<TtsSettings>) => void };
let providerCard: ProviderCardProps | null = null;
vi.mock('antd', async (importOriginal) => ({
    ...(await importOriginal<typeof import('antd')>()),
    Select: (props: SelectProps) => {
        selects.push(props);
        return null;
    },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@renderer/stores/app.store', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/hooks', () => ({ useResolvedUiLanguage: () => 'fr' }));
for (const provider of [
    'browser',
    'sherpa',
    'elevenlabs',
    'openai',
    'openai-compatible',
    'edge',
    'cartesia',
]) {
    vi.doMock(`@renderer/views/options/settings/tts-provider-${provider}`, () => ({
        default: (props: ProviderCardProps) => {
            providerCard = props;
            return null;
        },
    }));
}
vi.mock('@renderer/services/tts-audio-player', () => ({ ttsAudioPlayer: { play: vi.fn() } }));
vi.mock('@renderer/lib/feature-reminders', () => ({ markFeatureReminderUsed: vi.fn() }));
vi.mock('@renderer/hooks/browser-reading', () => ({ pauseBrowserReading: vi.fn() }));
vi.mock('@renderer/views/options/components/inline-help-popover', () => ({
    default: () => null,
}));
vi.mock('@renderer/views/options/components/option-help-content', () => ({
    getTtsSettingsHelp: () => null,
}));

const { useTtsStore } = await import('@renderer/stores/tts.store');
const { default: TtsTab } = await import('@renderer/views/options/settings/tts-tab');
const { providerConfigUpdate } = await import('@renderer/views/options/settings/tts-shared');

const MANUAL: Record<string, TtsProviderSettings> = {
    edge: { voiceId: 'en-GB-RyanNeural' },
    sherpa: { voiceId: 'vits-en#3', model: 'vits-en' },
    cartesia: { voiceId: 'cartesia-en', apiKey: 'k' },
    'openai-compatible': { baseUrl: 'http://127.0.0.1:8000/v1', model: 'english' },
};

let stored: TtsSettings;
const tts = {
    getSettings: vi.fn(async () => structuredClone(stored)),
    getProviders: vi.fn(async () => []),
    getCacheSize: vi.fn(async () => 0),
    updateSettings: vi.fn(async (partial: Partial<TtsSettings>) => {
        stored = { ...stored, ...partial };
        return structuredClone(stored);
    }),
    resolveConfigForLanguage: vi.fn(async () => {
        stored.providers[stored.activeProvider] = { voiceId: 'french-voice', model: 'french' };
        return structuredClone(stored);
    }),
    previewVoice: vi.fn(async () => ({ audioBase64: '', mimeType: 'audio/mp3' })),
};
Object.assign(window, {
    api: { tts, app: { openExternal: vi.fn() }, on: new Proxy({}, { get: () => () => () => {} }) },
});

function chooseByHand(type: TtsProviderType, autoSwitchVoice = true) {
    stored = createDefaultTtsSettings();
    stored.activeProvider = type;
    stored.autoSwitchVoice = autoSwitchVoice;
    stored.providers[type] = { ...MANUAL[type] };
    useTtsStore.getState().setSettings(structuredClone(stored));
}

async function testTheVoice() {
    render(<TtsTab />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /Tester la voix/ }));
    await waitFor(() => expect(tts.previewVoice).toHaveBeenCalled());
}

beforeEach(() => {
    vi.clearAllMocks();
    selects.length = 0;
});

describe.each(['edge', 'sherpa', 'openai-compatible', 'cartesia'] as const)(
    'testing a voice chosen by hand on %s',
    (type) => {
        it.each([true, false])('keeps the choice, auto-switch %s', async (autoSwitchVoice) => {
            chooseByHand(type, autoSwitchVoice);
            await testTheVoice();

            expect(tts.resolveConfigForLanguage).not.toHaveBeenCalled();
            expect(tts.previewVoice).toHaveBeenCalledWith('fr');
            expect(useTtsStore.getState().settings?.providers[type]).toEqual(MANUAL[type]);
        });
    },
);

describe('switching the provider in the settings', () => {
    it('still picks the voice of the library language on the new provider', async () => {
        chooseByHand('edge');
        render(<TtsTab />);
        await act(async () => {});
        const providerSelect = selects.findLast((props) => props.value === 'edge')!;

        await act(async () => providerSelect.onChange?.('cartesia', []));

        await waitFor(() => expect(tts.resolveConfigForLanguage).toHaveBeenCalledWith('fr'));
    });
});

describe.each(['edge', 'sherpa', 'openai-compatible', 'cartesia'] as const)(
    'a choice made in the %s card while another provider has a key',
    (type) => {
        async function changeInCard(patch: TtsProviderSettings) {
            chooseByHand(type);
            stored.providers.openai = { apiKey: 'sk-saved' };
            useTtsStore.getState().setSettings(structuredClone(stored));
            render(<TtsTab />);
            await act(async () => {});
            const current = useTtsStore.getState().settings!;
            await act(async () =>
                providerCard!.onUpdate(providerConfigUpdate(current, type, patch)),
            );
            await act(() => new Promise((done) => setTimeout(done, 600)));
        }

        it('is saved as it is, without the automatic switch', async () => {
            await changeInCard({ voiceId: 'picked-by-hand', model: 'picked-model' });

            expect(tts.updateSettings).toHaveBeenCalled();
            expect(tts.resolveConfigForLanguage).not.toHaveBeenCalled();
            expect(stored.providers[type]).toMatchObject({
                voiceId: 'picked-by-hand',
                model: 'picked-model',
            });
        });

        it('a new server that cannot be looked up is still saved, with no error', async () => {
            const error = vi.spyOn(message, 'error');
            tts.resolveConfigForLanguage.mockRejectedValueOnce(new Error('server down'));
            await changeInCard({ apiKey: 'new-key', baseUrl: 'http://127.0.0.1:9000/v1' });

            expect(error).not.toHaveBeenCalled();
            expect(useTtsStore.getState().settings?.providers[type]).toMatchObject({
                apiKey: 'new-key',
                baseUrl: 'http://127.0.0.1:9000/v1',
            });
        });

        it('a new key or server still runs the automatic switch', async () => {
            await changeInCard({ apiKey: 'new-key', baseUrl: 'http://127.0.0.1:9000/v1' });
            await waitFor(() => expect(tts.resolveConfigForLanguage).toHaveBeenCalledWith('fr'));
        });
    },
);
