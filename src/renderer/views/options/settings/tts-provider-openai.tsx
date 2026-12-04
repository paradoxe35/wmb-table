import { Select, Space, type SelectProps } from 'antd';
import { useTranslation } from 'react-i18next';
import type { TtsProviderInfo, TtsProviderSettings } from '@shared/tts.types';
import { LANG_LABELS_NATIVE, voiceLanguageCode } from '@shared/tts.types';
import { normalizeApiKey } from '@shared/ai-provider-input';
import DebouncedInput from '@renderer/components/debounced-input';
import {
    AdvancedSettings,
    ApiKeyLink,
    Field,
    providerConfigUpdate,
    useSettingsSpeechLanguage,
    type ProviderConfigProps,
} from './tts-shared';
import { ClonedTag, VoiceCloningSettings } from './tts-voice-clone';
import { useOpenAiVoiceCloning } from './use-openai-voice-cloning';

const CLONE_LANGUAGES = Object.keys(LANG_LABELS_NATIVE);

interface OpenAIConfigProps extends ProviderConfigProps {
    info?: TtsProviderInfo;
}

export default function OpenAIConfig({ settings, info, onUpdate }: OpenAIConfigProps) {
    const { t } = useTranslation();
    const speechLanguage = useSettingsSpeechLanguage();
    const cfg = settings.providers.openai;
    const onChange = (patch: Partial<TtsProviderSettings>) =>
        onUpdate(providerConfigUpdate(settings, 'openai', patch));
    const apiKey = normalizeApiKey(cfg.apiKey);
    const cloning = useOpenAiVoiceCloning({ kind: 'official' }, Boolean(apiKey), apiKey);
    const clonedVoices = cfg.clonedVoices ?? [];
    const builtInOptions = (info?.voices ?? []).map((v) => ({ label: v.name, value: v.id }));
    const voiceOptions: SelectProps['options'] = clonedVoices.length
        ? [
              {
                  label: t('Voix clonées'),
                  options: clonedVoices.map((voice) => ({
                      label: (
                          <span>
                              {voice.name}
                              <ClonedTag />
                          </span>
                      ),
                      value: voice.id,
                  })),
              },
              { label: 'OpenAI', options: builtInOptions },
          ]
        : builtInOptions;

    async function deleteVoice(voiceId: string) {
        await window.api.tts.deleteClonedVoice('openai', voiceId);
        onChange({
            clonedVoices: clonedVoices.filter((voice) => voice.id !== voiceId),
            ...(cfg.voiceId === voiceId ? { voiceId: undefined } : {}),
        });
    }

    return (
        <Space orientation="vertical" style={{ width: '100%' }} size="small">
            <Field
                label={t('Clé API OpenAI')}
                hint={t(
                    'Votre clé secrète OpenAI. Elle est stockée en toute sécurité sur votre ordinateur.',
                )}
            >
                <DebouncedInput
                    id="tts-openai-key"
                    password
                    value={cfg.apiKey ?? ''}
                    placeholder="sk-..."
                    onChange={(apiKey) => onChange({ apiKey })}
                />
                <ApiKeyLink provider="openai" />
            </Field>
            <Field
                label={t('Voix')}
                hint={t('Marin et Cedar sont recommandées pour la meilleure qualité.')}
            >
                <Select
                    style={{ width: '100%' }}
                    value={cfg.voiceId ?? 'nova'}
                    onChange={(voiceId) => onChange({ voiceId })}
                    options={voiceOptions}
                />
            </Field>
            <AdvancedSettings
                model={
                    <Field
                        label={t('Modèle')}
                        hint={t('Le choix par défaut offre la meilleure qualité.')}
                    >
                        <Select
                            style={{ width: '100%' }}
                            value={cfg.model ?? info?.defaultModel ?? ''}
                            onChange={(model) => onChange({ model })}
                            options={(info?.availableModels ?? []).map((m) => ({
                                label: m,
                                value: m,
                            }))}
                        />
                    </Field>
                }
            >
                {cloning.supported && (
                    <VoiceCloningSettings
                        providerType="openai"
                        clonedVoices={clonedVoices}
                        consent={cloning}
                        referenceLanguage="fr"
                        languages={CLONE_LANGUAGES}
                        defaultLanguage={voiceLanguageCode(speechLanguage)}
                        onCloned={(_id, voice) =>
                            onChange({ clonedVoices: [...clonedVoices, voice], voiceId: voice.id })
                        }
                        onDelete={deleteVoice}
                    />
                )}
            </AdvancedSettings>
        </Space>
    );
}
