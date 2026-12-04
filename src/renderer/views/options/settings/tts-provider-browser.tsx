import { useEffect, useMemo, useState } from 'react';
import { Select, Slider, Space, type SelectProps } from 'antd';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
    defaultSystemVoice,
    systemVoiceChoices,
    type SystemVoiceChoices,
} from '@renderer/services/system-voices';
import {
    Field,
    providerUpdate,
    useSettingsSpeechLanguage,
    type ProviderConfigProps,
} from './tts-shared';

function useBrowserVoices() {
    const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
    useEffect(() => {
        const load = () => setVoices(window.speechSynthesis.getVoices());
        load();
        window.speechSynthesis.addEventListener('voiceschanged', load);
        return () => window.speechSynthesis.removeEventListener('voiceschanged', load);
    }, []);
    return voices;
}

function voiceOptions(voices: SpeechSynthesisVoice[]) {
    return voices.map((v) => ({ label: `${v.name} (${v.lang})`, value: v.voiceURI }));
}

function voiceSelectOptions(
    choices: SystemVoiceChoices<SpeechSynthesisVoice>,
    t: TFunction,
): SelectProps['options'] {
    if (choices.variants.length === 0) return voiceOptions(choices.plain);
    return [
        { label: t('Voix principales'), options: voiceOptions(choices.plain) },
        { label: t('Variantes'), options: voiceOptions(choices.variants) },
    ];
}

export default function BrowserConfig({ settings, onUpdate }: ProviderConfigProps) {
    const { t } = useTranslation();
    const voices = useBrowserVoices();
    const cfg = settings.providers.browser;
    const language = useSettingsSpeechLanguage();
    const chosen = useMemo(
        () => voices.find((voice) => voice.voiceURI === cfg.voiceId),
        [voices, cfg.voiceId],
    );
    const automatic = useMemo(
        () => defaultSystemVoice(voices, language, navigator.languages),
        [voices, language],
    );
    const options = useMemo(
        () => voiceSelectOptions(systemVoiceChoices(voices, language, chosen), t),
        [voices, language, chosen, t],
    );

    return (
        <Space orientation="vertical" style={{ width: '100%' }} size="small">
            <Field
                label={t('Voix')}
                hint={t(
                    'Les voix disponibles dépendent de celles installées sur votre ordinateur.',
                )}
            >
                <Select
                    style={{ width: '100%' }}
                    value={chosen?.voiceURI}
                    placeholder={
                        automatic
                            ? t('Automatique : {{voice}}', { voice: automatic.name })
                            : t('Voix par défaut du système')
                    }
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    onChange={(v) =>
                        onUpdate(providerUpdate(settings, 'browser', 'voiceId', v || undefined))
                    }
                    options={options}
                />
            </Field>
            <Field
                label={t('Hauteur: {{value}}', { value: cfg.pitch ?? 1 })}
                hint={t('Ajuste la tonalité de la voix.')}
            >
                <Slider
                    min={0.5}
                    max={2}
                    step={0.1}
                    value={cfg.pitch ?? 1}
                    onChange={(v) => onUpdate(providerUpdate(settings, 'browser', 'pitch', v))}
                />
            </Field>
            <Field label={t('Volume: {{value}}%', { value: Math.round((cfg.volume ?? 1) * 100) })}>
                <Slider
                    min={0}
                    max={1}
                    step={0.1}
                    value={cfg.volume ?? 1}
                    onChange={(v) => onUpdate(providerUpdate(settings, 'browser', 'volume', v))}
                />
            </Field>
        </Space>
    );
}
