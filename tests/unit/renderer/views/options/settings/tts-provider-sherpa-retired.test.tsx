// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultTtsSettings, type TtsModelInfo, type TtsSettings } from '@shared/tts.types';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@renderer/stores', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/hooks', () => ({ useResolvedUiLanguage: () => 'fr' }));
vi.mock('@renderer/services/tts-audio-player', () => ({ ttsAudioPlayer: { play: vi.fn() } }));

const { default: SherpaConfig } =
    await import('@renderer/views/options/settings/tts-provider-sherpa');

const RETIRED = 'vits-piper-fr_FR-siwis-low-int8';

const models: TtsModelInfo[] = [
    {
        langCode: ['fr-FR'],
        modelName: 'vits-piper-fr_FR-siwis-medium',
        voiceName: 'siwis',
        installed: false,
        engine: 'piper',
        quality: 'medium',
        filesizeMb: 64,
    },
    {
        langCode: ['fr-FR'],
        modelName: RETIRED,
        voiceName: 'siwis (ancienne)',
        installed: true,
        engine: 'piper',
        quality: 'low',
        filesizeMb: 13,
        notRecommended: true,
    },
];

const tts = {
    getProviderModels: vi.fn(async () => models),
    getProviders: vi.fn(async () => []),
    deleteProviderModel: vi.fn(async () => {}),
    downloadModel: vi.fn(async () => {}),
    previewVoice: vi.fn(),
};
Object.assign(window, {
    api: { tts, on: new Proxy({}, { get: () => () => () => {} }) },
});

function settingsWith(model?: string): TtsSettings {
    const settings = createDefaultTtsSettings();
    settings.providers.sherpa = model ? { model, voiceId: `${model}:0` } : {};
    return settings;
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('SherpaConfig with an installed voice the catalog no longer offers', () => {
    it('lists it among installed voices, tagged, with a delete button that deletes it', async () => {
        render(<SherpaConfig settings={settingsWith(RETIRED)} onUpdate={vi.fn()} />);

        const label = await screen.findByText('Voix installées ({{count}})');
        const list = label.closest('div')!.parentElement!;
        await waitFor(() => expect(within(list).getByText('Non recommandée')).toBeTruthy());
        expect(within(list).getAllByText(/siwis \(ancienne\)/).length).toBeGreaterThan(0);

        await act(async () => fireEvent.click(within(list).getByLabelText('Supprimer')));
        await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Oui' })));

        await waitFor(() =>
            expect(tts.deleteProviderModel).toHaveBeenCalledWith('sherpa', RETIRED),
        );
    });

    it('shows its name in the active voice select', async () => {
        render(<SherpaConfig settings={settingsWith(RETIRED)} onUpdate={vi.fn()} />);

        await screen.findByText('Voix active');
        await waitFor(() =>
            expect(screen.getAllByTitle(/^siwis \(ancienne\) · .+ · piper$/)).toHaveLength(1),
        );
    });

    it('still suggests a recommended voice for the language', async () => {
        render(<SherpaConfig settings={settingsWith()} onUpdate={vi.fn()} />);

        expect(await screen.findByText('Télécharger « {{name}} »')).toBeTruthy();
    });
});
