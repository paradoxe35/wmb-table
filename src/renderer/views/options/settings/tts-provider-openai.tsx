import { Button, Select, Space, type SelectProps } from 'antd';
import { UndoOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { TtsProviderInfo, TtsProviderSettings } from '@shared/tts.types';
import {
    OPENAI_TTS_DEFAULT_BASE_URL,
    normalizeOpenAiTtsBaseUrl,
    resolveOpenAiTtsConnection,
} from '@shared/openai-tts-server';
import { normalizeApiKey } from '@shared/ai-provider-input';
import DebouncedInput from '@renderer/components/debounced-input';
import { describeBaseUrlProblem } from './ai-shared';
import { ApiKeyLink, Field, providerConfigUpdate, type ProviderConfigProps } from './tts-shared';
import OpenAiServerFields from './tts-openai-server-fields';
import ClonedVoicesSection, { ClonedTag } from './tts-openai-voice-clone';
import { useOpenAiVoiceCloning } from './use-openai-voice-cloning';

function openAiServerUrlError(t: TFunction, value: string): string | undefined {
    const check = normalizeOpenAiTtsBaseUrl(value);
    return check.ok ? undefined : describeBaseUrlProblem(t, check.problem);
}

function cleanOpenAiServerUrl(value: string): string {
    const check = normalizeOpenAiTtsBaseUrl(value);
    return check.ok ? check.url : value.trim();
}

/**
 * The settings for another server, or null when it is the same one. Models and voices belong
 * to a server, so they start over at its defaults. `undefined` restores api.openai.com.
 */
function openAiServerChange(
    cfg: TtsProviderSettings,
    rawUrl: string | undefined,
): Partial<TtsProviderSettings> | null {
    const current = resolveOpenAiTtsConnection(cfg);
    const next = resolveOpenAiTtsConnection({ baseUrl: rawUrl });
    if (current.baseUrl === next.baseUrl) return null;
    return {
        baseUrl: next.custom ? next.baseUrl : undefined,
        model: undefined,
        voiceId: undefined,
    };
}

interface OpenAIConfigProps extends ProviderConfigProps {
    info?: TtsProviderInfo;
}

function OfficialServerFields({
    cfg,
    info,
    onChange,
}: {
    cfg: TtsProviderSettings;
    info?: TtsProviderInfo;
    onChange: (patch: Partial<TtsProviderSettings>) => void;
}) {
    const { t } = useTranslation();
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
            <Field label={t('Modèle')} hint={t('Le choix par défaut offre la meilleure qualité.')}>
                <Select
                    style={{ width: '100%' }}
                    value={cfg.model ?? info?.defaultModel ?? ''}
                    onChange={(model) => onChange({ model })}
                    options={(info?.availableModels ?? []).map((m) => ({ label: m, value: m }))}
                />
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
            <ClonedVoicesSection
                support={cloning}
                voices={clonedVoices}
                onCreated={(voice) =>
                    onChange({ clonedVoices: [...clonedVoices, voice], voiceId: voice.id })
                }
                onDelete={deleteVoice}
            />
        </Space>
    );
}

export default function OpenAIConfig({ settings, info, onUpdate }: OpenAIConfigProps) {
    const { t } = useTranslation();
    const cfg = settings.providers.openai;
    const connection = resolveOpenAiTtsConnection(cfg);

    function update(patch: Partial<TtsProviderSettings>) {
        onUpdate(providerConfigUpdate(settings, 'openai', patch));
    }

    function changeServer(rawUrl: string | undefined) {
        const patch = openAiServerChange(cfg, rawUrl);
        if (patch) update(patch);
    }

    return (
        <Space orientation="vertical" style={{ width: '100%' }} size="small">
            <Field
                label={t('Adresse du serveur')}
                hint={t(
                    "L'adresse d'OpenAI, ou celle d'un serveur compatible OpenAI, par exemple sur votre ordinateur.",
                )}
            >
                <DebouncedInput
                    id="tts-openai-base-url"
                    value={connection.baseUrl}
                    placeholder={OPENAI_TTS_DEFAULT_BASE_URL}
                    validate={(value) => openAiServerUrlError(t, value)}
                    normalize={cleanOpenAiServerUrl}
                    onChange={changeServer}
                />
                {connection.custom && (
                    <Button
                        size="small"
                        type="link"
                        icon={<UndoOutlined />}
                        style={{ paddingInline: 0, marginTop: 4 }}
                        onClick={() => changeServer(undefined)}
                    >
                        {t('Rétablir la valeur par défaut')}
                    </Button>
                )}
            </Field>
            {connection.custom ? (
                <OpenAiServerFields
                    key={connection.baseUrl}
                    cfg={cfg}
                    baseUrl={connection.baseUrl}
                    onChange={update}
                />
            ) : (
                <OfficialServerFields cfg={cfg} info={info} onChange={update} />
            )}
        </Space>
    );
}
