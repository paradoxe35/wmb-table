import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SelectProps } from 'antd';
import type { TtsProviderInfo, TtsSettings, TtsVoice } from '@shared/tts.types';

const selects: SelectProps[] = [];
let contentLanguage: string | null = 'fr';

vi.mock('antd', async (importOriginal) => ({
    ...(await importOriginal<typeof import('antd')>()),
    Select: (props: SelectProps) => {
        selects.push(props);
        return null;
    },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@renderer/stores/app.store', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage }),
}));
vi.mock('@renderer/hooks', () => ({ useResolvedUiLanguage: () => 'fr' }));

const { default: EdgeConfig } = await import('@renderer/views/options/settings/tts-provider-edge');

const voice = (id: string, gender: TtsVoice['gender']): TtsVoice => ({
    id,
    name: id,
    languageCodes: [id.split('-')[0]],
    gender,
});
const INFO = {
    voices: [
        voice('fr-BE-CharlineNeural', 'female'),
        voice('fr-BE-GerardNeural', 'male'),
        voice('en-US-AndrewNeural', 'male'),
    ],
} as TtsProviderInfo;

/** `null` info: the voice list is still loading. */
function shownVoice(voiceId: string | undefined, info: TtsProviderInfo | null = INFO) {
    selects.length = 0;
    const settings = { providers: { edge: { voiceId } } } as unknown as TtsSettings;
    renderToStaticMarkup(
        <EdgeConfig settings={settings} info={info ?? undefined} onUpdate={vi.fn()} />,
    );
    return selects[0].value;
}

beforeEach(() => {
    contentLanguage = 'fr';
});

describe('EdgeConfig voice picker', () => {
    it('shows the voice that will be heard instead of one Edge dropped', () => {
        expect(shownVoice('fr-FR-DeniseNeural')).toBe('fr-BE-CharlineNeural');
        expect(shownVoice('fr-FR-HenriNeural')).toBe('fr-BE-GerardNeural');
    });

    it('shows a listed voice as chosen', () => {
        expect(shownVoice('en-US-AndrewNeural')).toBe('en-US-AndrewNeural');
    });

    it('shows the voice of the library language when none is chosen', () => {
        expect(shownVoice(undefined)).toBe('fr-BE-GerardNeural');
        contentLanguage = 'en';
        expect(shownVoice('')).toBe('en-US-AndrewNeural');
    });

    it('shows the chosen voice while the voice list is loading', () => {
        expect(shownVoice('fr-FR-DeniseNeural', null)).toBe('fr-FR-DeniseNeural');
        expect(shownVoice(undefined, null)).toBeUndefined();
    });
});
