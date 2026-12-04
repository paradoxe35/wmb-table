import { Button, Select, Space } from 'antd';
import { UndoOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { TtsProviderInfo, TtsProviderSettings } from '@shared/tts.types';
import { OPENAI_TTS_DEFAULT_BASE_URL, resolveOpenAiTtsConnection } from '@shared/openai-tts-server';
import DebouncedInput from '@renderer/components/debounced-input';
import { ApiKeyLink, Field, providerConfigUpdate, type ProviderConfigProps } from './tts-shared';
import {
    cleanOpenAiServerUrl,
    openAiServerChange,
    openAiServerUrlError,
} from './tts-openai-server';
import OpenAiServerFields from './tts-openai-server-fields';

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
                    options={(info?.voices ?? []).map((v) => ({ label: v.name, value: v.id }))}
                />
            </Field>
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
