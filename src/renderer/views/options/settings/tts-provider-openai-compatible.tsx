import { useEffect, useRef, useState } from 'react';
import { Alert, AutoComplete, Button, Space, Spin, Typography } from 'antd';
import { ApiOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { LANG_LABELS_NATIVE, languageLabel, voiceLanguageCode } from '@shared/tts.types';
import type { TtsChoiceWarning, TtsProviderSettings, TtsVoice } from '@shared/tts.types';
import {
    compatibleServerConnection,
    normalizeOpenAiTtsBaseUrl,
    type OpenAiServerModel,
    type OpenAiTtsConnection,
    type VoiceCloningSupport,
} from '@shared/openai-tts-server';
import {
    customServerDefaultModel,
    customServerDefaultVoice,
    listedModels,
    openAiServerChoiceWarnings,
} from '@shared/openai-tts-choice';
import { normalizeApiKey } from '@shared/ai-provider-input';
import DebouncedInput from '@renderer/components/debounced-input';
import { useResolvedUiLanguage } from '@renderer/hooks';
import { useDebouncedCommit } from '@renderer/hooks/use-debounced-commit';
import { getTtsErrorText } from '@renderer/lib/tts-error';
import { describeTtsChoiceWarning } from '@renderer/lib/tts-choice-warning';
import { describeBaseUrlProblem } from './ai-shared';
import {
    Field,
    providerConfigUpdate,
    useSettingsSpeechLanguage,
    type ProviderConfigProps,
} from './tts-shared';
import { useOpenAiServerCatalog, type ServerCatalogState } from './use-openai-server-catalog';
import { useOpenAiVoiceCloning } from './use-openai-voice-cloning';
import { ClonedTag, ServerVoiceCloning } from './tts-voice-clone';

const { Text } = Typography;
const FREE_TEXT_DELAY_MS = 500;
const EXAMPLE_ADDRESS = 'http://localhost:8000/v1';

type AutoCompleteOptions = NonNullable<React.ComponentProps<typeof AutoComplete>['options']>;

function genderLabel(t: TFunction, gender: TtsVoice['gender']): string | undefined {
    if (gender === 'female') return t('Femme');
    if (gender === 'male') return t('Homme');
    if (gender === 'neutral') return t('Neutre');
    return undefined;
}

function voiceText(voice: TtsVoice, t: TFunction): string {
    const name = voice.name === voice.id ? voice.id : `${voice.name} (${voice.id})`;
    const gender = genderLabel(t, voice.gender);
    return gender ? `${name} · ${gender}` : name;
}

function modelText(model: OpenAiServerModel, uiLanguage: string): string {
    return model.language ? `${model.id} (${languageLabel(model.language, uiLanguage)})` : model.id;
}

function voiceOption(voice: TtsVoice, t: TFunction) {
    const text = voiceText(voice, t);
    return {
        label: voice.isCloned ? (
            <span>
                {text}
                <ClonedTag />
            </span>
        ) : (
            text
        ),
        searchText: text,
        value: voice.id,
    };
}

/**
 * Cloned voices first, in their own group, then the server's voices by language, the reading
 * language first and voices of no stated language last.
 */
function voiceOptions(
    voices: TtsVoice[],
    t: TFunction,
    uiLanguage: string,
    speechLanguage: string,
): AutoCompleteOptions {
    const cloned = voices.filter((voice) => voice.isCloned);
    const builtIn = voices.filter((voice) => !voice.isCloned);
    const clonedGroup = cloned.length
        ? [{ label: t('Voix clonées'), options: cloned.map((voice) => voiceOption(voice, t)) }]
        : [];
    if (builtIn.every((voice) => voice.languageCodes.length === 0)) {
        return clonedGroup.length
            ? [
                  ...clonedGroup,
                  {
                      label: t('Autres voix'),
                      options: builtIn.map((voice) => voiceOption(voice, t)),
                  },
              ]
            : builtIn.map((voice) => voiceOption(voice, t));
    }

    const groups = new Map<string, TtsVoice[]>();
    for (const voice of builtIn) {
        const language = voice.languageCodes[0] ?? '';
        groups.set(language, [...(groups.get(language) ?? []), voice]);
    }
    const reading = voiceLanguageCode(speechLanguage);
    const rank = (language: string) => (language === reading ? 0 : language ? 1 : 2);
    const byLanguage = [...groups.entries()]
        .sort(([a], [b]) => rank(a) - rank(b))
        .map(([language, items]) => ({
            label: language ? languageLabel(language, uiLanguage) : t('Autres voix'),
            options: items.map((voice) => voiceOption(voice, t)),
        }));
    return [...clonedGroup, ...byLanguage];
}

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

function ChoiceWarnings({ warnings }: { warnings: TtsChoiceWarning[] }) {
    const { t } = useTranslation();
    const uiLanguage = useResolvedUiLanguage();
    if (warnings.length === 0) return null;
    return (
        <Alert
            type="warning"
            showIcon
            role="alert"
            title={
                <Space orientation="vertical" size={2}>
                    {warnings.map((warning) => (
                        <span key={JSON.stringify(warning)}>
                            {describeTtsChoiceWarning(t, warning, uiLanguage)}
                        </span>
                    ))}
                </Space>
            }
        />
    );
}

function cloningNote(t: TFunction, support: VoiceCloningSupport): string | undefined {
    if (!support.cloningModels?.length) return undefined;
    return t('Les voix clonées ne fonctionnent qu’avec ces modèles : {{models}}.', {
        models: support.cloningModels.join(', '),
        interpolation: { escapeValue: false },
    });
}

function cloningLanguages(models: OpenAiServerModel[], support: VoiceCloningSupport): string[] {
    const languages = models
        .filter((model) => support.cloningModels?.includes(model.id) && model.language)
        .map((model) => model.language as string);
    return languages.length > 0 ? [...new Set(languages)] : Object.keys(LANG_LABELS_NATIVE);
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
    const autoModel = customServerDefaultModel(models, speechLanguage, chosenVoice);
    const autoModelInfo = models.find((model) => model.id === autoModel);
    const autoVoice = customServerDefaultVoice(catalog, cfg.model || autoModel, speechLanguage);
    const autoVoiceInfo = voices.find((voice) => voice.id === autoVoice);
    const warnings =
        catalogState.status === 'ready'
            ? openAiServerChoiceWarnings(catalog, cfg, speechLanguage)
            : [];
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
                label={t('Modèle')}
                hint={t('Laissez vide pour lire chaque document avec le modèle de sa langue.')}
            >
                <FreeTextSelect
                    id="tts-openai-model"
                    value={cfg.model ?? ''}
                    placeholder={t('Automatique : {{model}}', {
                        model: autoModelInfo ? modelText(autoModelInfo, uiLanguage) : autoModel,
                        interpolation: { escapeValue: false },
                    })}
                    options={ownModels.map((model) => ({
                        label: modelText(model, uiLanguage),
                        value: model.id,
                    }))}
                    onChange={(model) => onChange({ model: model || undefined })}
                />
            </Field>
            <Field
                label={t('Voix')}
                hint={t(
                    'Toute voix peut lire toutes les langues des modèles avec lesquels elle fonctionne.',
                )}
            >
                <FreeTextSelect
                    id="tts-openai-voice"
                    value={cfg.voiceId ?? ''}
                    placeholder={
                        autoVoice
                            ? t('Automatique : {{voice}}', {
                                  voice: autoVoiceInfo ? voiceText(autoVoiceInfo, t) : autoVoice,
                                  interpolation: { escapeValue: false },
                              })
                            : t('Voix par défaut du serveur')
                    }
                    options={voiceOptions(voices, t, uiLanguage, speechLanguage)}
                    onChange={(voiceId) => onChange({ voiceId: voiceId || undefined })}
                />
            </Field>
            <ChoiceWarnings warnings={warnings} />
            <ServerVoiceCloning
                key={cloneLanguages.join()}
                providerType="openai-compatible"
                support={cloning}
                voices={voices.filter((voice) => voice.isCloned)}
                languages={cloneLanguages}
                defaultLanguage={
                    cloneLanguages.includes(voiceLanguageCode(speechLanguage))
                        ? voiceLanguageCode(speechLanguage)
                        : cloneLanguages[0]
                }
                note={cloningNote(t, cloning)}
                onCloned={(voiceId) => {
                    onChange({ voiceId });
                    void catalogState.refresh();
                }}
                onDelete={deleteVoice}
            />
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
