import { useEffect, useRef, useState } from 'react';
import { Alert, AutoComplete, Button, Select, Space, Spin, Typography } from 'antd';
import { ApiOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { TtsProviderSettings } from '@shared/tts.types';
import {
    compatibleServerConnection,
    normalizeOpenAiTtsBaseUrl,
    type OpenAiTtsConnection,
} from '@shared/openai-tts-server';
import {
    customServerDefaultModel,
    customServerDefaultVoice,
    listedModels,
} from '@shared/openai-tts-choice';
import { normalizeApiKey } from '@shared/ai-provider-input';
import DebouncedInput from '@renderer/components/debounced-input';
import { useResolvedUiLanguage } from '@renderer/hooks';
import { useDebouncedCommit } from '@renderer/hooks/use-debounced-commit';
import { getTtsErrorText } from '@renderer/lib/tts-error';
import { describeBaseUrlProblem } from './ai-shared';
import {
    AdvancedSettings,
    Field,
    providerConfigUpdate,
    useSettingsSpeechLanguage,
    type ProviderConfigProps,
} from './tts-shared';
import { useOpenAiServerCatalog, type ServerCatalogState } from './use-openai-server-catalog';
import { useOpenAiVoiceCloning } from './use-openai-voice-cloning';
import { VoiceCloningSettings } from './tts-voice-clone';
import { cloningLanguages, cloningNote, modelText, voiceOptions } from './tts-openai-server-choice';

const { Text } = Typography;
const FREE_TEXT_DELAY_MS = 500;
const EXAMPLE_ADDRESS = 'http://localhost:8000/v1';

type AutoCompleteOptions = NonNullable<React.ComponentProps<typeof AutoComplete>['options']>;

/** A list to pick from that also takes any typed value, for servers that list nothing. */
function FreeTextSelect({
    id,
    value,
    placeholder,
    options,
    onChange,
}: {
    id: string;
    value: string;
    placeholder: string;
    options: AutoCompleteOptions;
    onChange: (value: string) => void;
}) {
    const [localValue, setLocalValue] = useState(value);
    const commit = useDebouncedCommit((next: string) => onChange(next.trim()), FREE_TEXT_DELAY_MS);
    const focusedRef = useRef(false);
    const [typing, setTyping] = useState(false);

    useEffect(() => {
        if (focusedRef.current || commit.isPending()) return;
        setLocalValue(value);
    }, [value, commit]);

    function matches(input: string, option?: AutoCompleteOptions[number]): boolean {
        if (!typing) return true;
        const query = input.toLowerCase();
        const searchText = (option as { searchText?: string } | undefined)?.searchText;
        return [option?.value, searchText ?? option?.label].some((text) =>
            String(text ?? '')
                .toLowerCase()
                .includes(query),
        );
    }

    return (
        <AutoComplete
            id={id}
            style={{ width: '100%' }}
            value={localValue}
            placeholder={placeholder}
            options={options}
            showSearch={{ filterOption: matches }}
            onChange={(next: string) => {
                setTyping(true);
                setLocalValue(next);
                commit.schedule(next);
            }}
            onSelect={(next: string) => {
                setTyping(false);
                setLocalValue(next);
                commit.cancel();
                onChange(next);
            }}
            onFocus={() => {
                focusedRef.current = true;
                setTyping(false);
            }}
            onBlur={() => {
                focusedRef.current = false;
                commit.flush();
            }}
        />
    );
}

function CatalogStatus({ state, onRefresh }: { state: ServerCatalogState; onRefresh: () => void }) {
    const { t } = useTranslation();
    const { models, voices } = state.catalog;

    return (
        <Space orientation="vertical" size={4} style={{ width: '100%' }}>
            <Space size={8} wrap>
                <Button
                    size="small"
                    icon={<ApiOutlined />}
                    loading={state.status === 'loading'}
                    onClick={onRefresh}
                >
                    {t('Tester la connexion')}
                </Button>
                {state.status === 'loading' && (
                    <Text type="secondary" style={{ fontSize: 'var(--fs-rel-lg)' }}>
                        <Spin size="small" /> {t('Connexion au serveur…')}
                    </Text>
                )}
                {state.status === 'ready' && (models.length > 0 || voices.length > 0) && (
                    <Text type="success" style={{ fontSize: 'var(--fs-rel-lg)' }}>
                        {t('Le serveur répond : {{models}} modèle(s), {{voices}} voix.', {
                            models: models.length,
                            voices: voices.length,
                        })}
                    </Text>
                )}
            </Space>
            {state.status === 'error' && (
                <Alert
                    type="error"
                    showIcon
                    role="alert"
                    title={getTtsErrorText(t, state.error, 'La connexion a échoué.')}
                />
            )}
            {state.status === 'ready' && models.length === 0 && voices.length === 0 && (
                <Alert
                    type="info"
                    showIcon
                    title={t(
                        'Le serveur ne liste ni modèle ni voix. Saisissez-les tels que le serveur les attend.',
                    )}
                />
            )}
        </Space>
    );
}

function addressError(t: TFunction, value: string): string | undefined {
    if (!value.trim()) return undefined;
    const check = normalizeOpenAiTtsBaseUrl(value);
    return check.ok ? undefined : describeBaseUrlProblem(t, check.problem);
}

function cleanAddress(value: string): string {
    const check = normalizeOpenAiTtsBaseUrl(value);
    return check.ok ? check.url : value.trim();
}

/** A plain list when the server lists something, as on the other providers; else free text. */
function ServerChoice({
    id,
    value,
    placeholder,
    options,
    onChange,
}: {
    id: string;
    value: string;
    placeholder: string;
    options: AutoCompleteOptions;
    onChange: (value: string) => void;
}) {
    if (options.length === 0) {
        return (
            <FreeTextSelect
                id={id}
                value={value}
                placeholder={placeholder}
                options={options}
                onChange={onChange}
            />
        );
    }
    return (
        <Select
            id={id}
            style={{ width: '100%' }}
            value={value || undefined}
            placeholder={placeholder}
            showSearch={{ optionFilterProp: 'searchText' }}
            options={options as NonNullable<React.ComponentProps<typeof Select>['options']>}
            onChange={(next: string) => onChange(next)}
        />
    );
}

function ServerFields({
    cfg,
    connection,
    onChange,
}: {
    cfg: TtsProviderSettings;
    connection: OpenAiTtsConnection;
    onChange: (patch: Partial<TtsProviderSettings>) => void;
}) {
    const { t } = useTranslation();
    const uiLanguage = useResolvedUiLanguage();
    const speechLanguage = useSettingsSpeechLanguage();
    const { baseUrl, apiKey } = connection;
    const catalogState = useOpenAiServerCatalog(baseUrl, apiKey);
    const cloning = useOpenAiVoiceCloning({ kind: 'compatible', baseUrl, apiKey });
    const { catalog } = catalogState;
    const { models, voices } = catalog;
    const ownModels = listedModels(models);
    const chosenVoice = voices.find((voice) => voice.id === cfg.voiceId);
    const model = cfg.model || customServerDefaultModel(models, speechLanguage, chosenVoice);
    const voice = cfg.voiceId || customServerDefaultVoice(catalog, model, speechLanguage) || '';
    const cloneLanguages = cloningLanguages(models, cloning);

    async function deleteVoice(voiceId: string) {
        await window.api.tts.deleteClonedVoice('openai-compatible', voiceId);
        if (cfg.voiceId === voiceId) onChange({ voiceId: undefined });
        await catalogState.refresh();
    }

    return (
        <Space orientation="vertical" style={{ width: '100%' }} size="small">
            <CatalogStatus state={catalogState} onRefresh={() => void catalogState.refresh()} />
            <Field
                label={t('Voix')}
                hint={t('Les voix marquées « cloné » sont vos voix personnalisées.')}
            >
                <ServerChoice
                    id="tts-openai-voice"
                    value={voice}
                    placeholder={t('Voix par défaut du serveur')}
                    options={voiceOptions(voices, t, uiLanguage, speechLanguage)}
                    onChange={(voiceId) => onChange({ voiceId: voiceId || undefined })}
                />
            </Field>
            <AdvancedSettings>
                {cloning.supported && (
                    <VoiceCloningSettings
                        providerType="openai-compatible"
                        clonedVoices={voices.filter((item) => item.isCloned)}
                        consent={cloning}
                        referenceLanguage="fr"
                        languages={cloneLanguages}
                        defaultLanguage={speechLanguage}
                        note={cloningNote(t, cloning)}
                        onCloned={(voiceId) => {
                            onChange({ voiceId });
                            void catalogState.refresh();
                        }}
                        onDelete={deleteVoice}
                    />
                )}
                <Field
                    label={t('Modèle')}
                    hint={t('Le choix par défaut convient pour la plupart des usages.')}
                >
                    <ServerChoice
                        id="tts-openai-model"
                        value={cfg.model || (ownModels.length > 0 ? model : '')}
                        placeholder={model}
                        options={ownModels.map((item) => ({
                            label: modelText(item, uiLanguage),
                            searchText: modelText(item, uiLanguage),
                            value: item.id,
                        }))}
                        onChange={(next) => onChange({ model: next || undefined })}
                    />
                </Field>
            </AdvancedSettings>
        </Space>
    );
}

export default function OpenAiCompatibleConfig({ settings, onUpdate }: ProviderConfigProps) {
    const { t } = useTranslation();
    const cfg = settings.providers['openai-compatible'];
    const connection = compatibleServerConnection(cfg);

    function update(patch: Partial<TtsProviderSettings>) {
        onUpdate(providerConfigUpdate(settings, 'openai-compatible', patch));
    }

    /** Models and voices belong to a server, so another address starts over at its defaults. */
    function changeAddress(raw: string) {
        const next = compatibleServerConnection({ baseUrl: raw });
        if (next?.baseUrl === connection?.baseUrl) return;
        update({ baseUrl: next?.baseUrl, model: undefined, voiceId: undefined });
    }

    return (
        <Space orientation="vertical" style={{ width: '100%' }} size="small">
            <Field
                label={t('Adresse du serveur')}
                hint={t(
                    "L'adresse de votre serveur de voix compatible OpenAI, qui se termine en général par /v1.",
                )}
            >
                <DebouncedInput
                    id="tts-openai-base-url"
                    value={cfg.baseUrl ?? ''}
                    placeholder={EXAMPLE_ADDRESS}
                    validate={(value) => addressError(t, value)}
                    normalize={cleanAddress}
                    onChange={changeAddress}
                />
            </Field>
            <Field
                label={t('Clé API')}
                hint={t("Facultative : laissez vide si votre serveur n'en demande pas.")}
            >
                <DebouncedInput
                    id="tts-openai-server-key"
                    password
                    value={cfg.apiKey ?? ''}
                    placeholder={t('Optionnel')}
                    normalize={(value) => value.trim()}
                    onChange={(value) => update({ apiKey: normalizeApiKey(value) })}
                />
            </Field>
            {connection ? (
                <ServerFields
                    key={connection.baseUrl}
                    cfg={cfg}
                    connection={connection}
                    onChange={update}
                />
            ) : (
                <Alert
                    type="info"
                    showIcon
                    title={t(
                        "Indiquez l'adresse de votre serveur de voix pour commencer, par exemple {{example}}.",
                        { example: EXAMPLE_ADDRESS },
                    )}
                />
            )}
        </Space>
    );
}
