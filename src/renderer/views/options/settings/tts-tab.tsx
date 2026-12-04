import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Button,
    Card,
    Divider,
    Popconfirm,
    Radio,
    Select,
    Slider,
    Space,
    Statistic,
    Switch,
    Typography,
    message,
} from 'antd';
import { BookOutlined, ReloadOutlined, SoundOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { resolveUiLanguage } from '@shared/constants';
import { useTtsStore } from '@renderer/stores/tts.store';
import { useAppStore } from '@renderer/stores/app.store';
import { useThemeStore } from '@renderer/stores/theme.store';
import { browserTts } from '@renderer/services/browser-tts';
import { pauseBrowserReading } from '@renderer/hooks/use-tts';
import { ttsAudioPlayer } from '@renderer/services/tts-audio-player';
import { markFeatureReminderUsed } from '@renderer/lib/feature-reminders';
import { getTtsDemoText } from '@shared/tts-demo-texts';
import {
    SEGMENT_GAP_MAX_MS,
    SEGMENT_GAP_MS,
    type TtsProviderType,
    type TtsSettings,
} from '@shared/tts.types';
import { DEFAULT_TTS_PROVIDER, PROVIDER_CATALOG } from '@shared/tts.types';
import { LocalityTag, FreeTag, Field, Hint, formatBytes, formatMegabytes } from './tts-shared';
import { debounce, getErrorMessage } from '@renderer/utils/functions';
import BrowserConfig from './tts-provider-browser';
import SherpaConfig from './tts-provider-sherpa';
import ElevenLabsConfig from './tts-provider-elevenlabs';
import OpenAIConfig from './tts-provider-openai';
import EdgeConfig from './tts-provider-edge';
import CartesiaConfig from './tts-provider-cartesia';
import { buildDocsGuideLink } from '@renderer/utils/constants';
import InlineHelpPopover from '../components/inline-help-popover';
import { getTtsSettingsHelp } from '../components/option-help-content';

const { Text } = Typography;

function mergeTtsSettings(settings: TtsSettings, partial: Partial<TtsSettings>): TtsSettings {
    const merged = { ...settings, ...partial };
    if (partial.providers) {
        merged.providers = { ...settings.providers, ...partial.providers };
    }
    return merged;
}

// ── Active provider config renderer ──

function ActiveProviderConfig({
    settings,
    onUpdate,
}: {
    settings: TtsSettings;
    onUpdate: (s: Partial<TtsSettings>) => void;
}) {
    const providers = useTtsStore((s) => s.providers);
    const getInfo = (type: TtsProviderType) => providers.find((p) => p.type === type);

    switch (settings.activeProvider) {
        case 'browser':
            return <BrowserConfig settings={settings} onUpdate={onUpdate} />;
        case 'sherpa':
            return (
                <SherpaConfig settings={settings} info={getInfo('sherpa')} onUpdate={onUpdate} />
            );
        case 'elevenlabs':
            return (
                <ElevenLabsConfig
                    settings={settings}
                    info={getInfo('elevenlabs')}
                    onUpdate={onUpdate}
                />
            );
        case 'openai':
            return (
                <OpenAIConfig settings={settings} info={getInfo('openai')} onUpdate={onUpdate} />
            );
        case 'edge':
            return <EdgeConfig settings={settings} info={getInfo('edge')} onUpdate={onUpdate} />;
        case 'cartesia':
            return (
                <CartesiaConfig
                    settings={settings}
                    info={getInfo('cartesia')}
                    onUpdate={onUpdate}
                />
            );
        default:
            return null;
    }
}

// ── Main tab ──

export default function TtsTab() {
    const { t } = useTranslation();
    const settings = useTtsStore((s) => s.settings);
    const setSettings = useTtsStore((s) => s.setSettings);
    const setProviders = useTtsStore((s) => s.setProviders);
    const triggerRecheck = useTtsStore((s) => s.triggerRecheck);
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const uiLanguagePreference = useThemeStore((s) => s.uiLanguagePreference);
    const [cacheSize, setCacheSize] = useState(0);
    const [previewing, setPreviewing] = useState(false);
    const latestChangeIdRef = useRef(0);
    const persistedSettingsRef = useRef<TtsSettings | null>(null);
    const fallbackLanguage = resolveUiLanguage(uiLanguagePreference, contentLanguage);

    const applyCanonicalSettings = useCallback(
        (nextSettings: TtsSettings) => {
            persistedSettingsRef.current = nextSettings;
            setSettings(nextSettings);
        },
        [setSettings],
    );

    const handlePreview = useCallback(async () => {
        if (!settings || previewing) return;
        const language = contentLanguage ?? fallbackLanguage;
        setPreviewing(true);
        try {
            const pendingSave = debouncedSaveRef.current.flush();
            if (pendingSave) {
                await pendingSave;
            }

            if (settings.activeProvider === 'browser') {
                const cfg = settings.providers.browser;
                pauseBrowserReading();
                browserTts.speak(getTtsDemoText(language), cfg?.voiceId, {
                    language,
                    rate: settings.rate ?? 1,
                    pitch: cfg?.pitch,
                    volume: cfg?.volume,
                });
            } else {
                if (settings.autoSwitchVoice) {
                    const resolved = await window.api.tts.resolveConfigForLanguage(language);
                    if (resolved) {
                        applyCanonicalSettings(resolved);
                    }
                }
                const result = await window.api.tts.previewVoice(language);
                ttsAudioPlayer.play(result.audioBase64, result.mimeType, settings.rate ?? 1);
            }

            markFeatureReminderUsed('tts');
        } catch (err) {
            message.error(t(getErrorMessage(err, 'Erreur lors de la prévisualisation de la voix')));
        } finally {
            setPreviewing(false);
        }
    }, [applyCanonicalSettings, settings, contentLanguage, fallbackLanguage, previewing, t]);

    useEffect(() => {
        window.api.tts.getSettings().then(applyCanonicalSettings);
        window.api.tts.getProviders().then(setProviders);
        window.api.tts.getCacheSize().then(setCacheSize);
    }, [applyCanonicalSettings, setProviders]);

    const persistSettings = useCallback(
        async (
            partial: Partial<TtsSettings>,
            changeId: number,
            options?: {
                hasApiKeyChange?: boolean;
                resolveVoice?: boolean;
            },
        ) => {
            try {
                const saved = await window.api.tts.updateSettings(partial);
                persistedSettingsRef.current = saved;

                if (options?.hasApiKeyChange) {
                    await window.api.tts.getProviders().then(setProviders);
                    triggerRecheck();
                }

                let nextSettings = saved;
                if (options?.resolveVoice && saved.autoSwitchVoice) {
                    const language = contentLanguage ?? fallbackLanguage;
                    const resolved = await window.api.tts.resolveConfigForLanguage(language);
                    if (resolved) {
                        nextSettings = resolved;
                        persistedSettingsRef.current = resolved;
                    }
                }

                if (changeId === latestChangeIdRef.current) {
                    setSettings(nextSettings);
                }
            } catch (err) {
                if (changeId === latestChangeIdRef.current && persistedSettingsRef.current) {
                    setSettings(persistedSettingsRef.current);
                }
                message.error(
                    t(
                        getErrorMessage(
                            err,
                            "Impossible d'enregistrer les paramètres de Lecture audio.",
                        ),
                    ),
                );
            }
        },
        [contentLanguage, fallbackLanguage, setProviders, setSettings, t, triggerRecheck],
    );

    // Debounced IPC save — prevents excessive writes for frequent changes (rate, volume, etc.)
    // Provider switches and API key changes bypass this and save immediately.
    const debouncedSave = useMemo(() => {
        return debounce((partial: Partial<TtsSettings>, changeId: number) => {
            return persistSettings(partial, changeId);
        }, 500);
    }, [persistSettings]);

    // Cleanup debounce on unmount
    const debouncedSaveRef = useRef(debouncedSave);
    debouncedSaveRef.current = debouncedSave;

    useEffect(() => {
        return () => {
            debouncedSaveRef.current.cancel();
        };
    }, []);

    const handleUpdate = useCallback(
        (partial: Partial<TtsSettings>) => {
            if (!settings) {
                return;
            }
            const changeId = latestChangeIdRef.current + 1;
            latestChangeIdRef.current = changeId;
            const updated = mergeTtsSettings(settings, partial);
            setSettings(updated);

            // Check if provider config contains an API key change
            const providerEntries = partial.providers ? Object.values(partial.providers) : [];
            const hasApiKeyChange = providerEntries.some((p) => p && 'apiKey' in p);

            // Provider switch or API key change: save immediately to avoid race conditions
            // (compatibility check in use-tts-setup fires on store update, needs fresh main-process state)
            if ('activeProvider' in partial || hasApiKeyChange) {
                debouncedSave.cancel();
                void persistSettings(partial, changeId, {
                    hasApiKeyChange,
                    resolveVoice: 'activeProvider' in partial || hasApiKeyChange,
                });
            } else {
                debouncedSave(partial, changeId);
            }
        },
        [settings, setSettings, debouncedSave, persistSettings],
    );

    const handleClearCache = useCallback(async () => {
        await window.api.tts.clearCache();
        setCacheSize(0);
        message.success(t('Cache audio vidé'));
    }, [t]);

    if (!settings) return null;

    const activeProvider = PROVIDER_CATALOG[settings.activeProvider]
        ? settings.activeProvider
        : DEFAULT_TTS_PROVIDER;
    const activeMeta = PROVIDER_CATALOG[activeProvider];

    function openDocs() {
        const url = buildDocsGuideLink('audio-and-tts', contentLanguage);
        void window.api.app.openExternal(url);
    }

    return (
        <Space orientation="vertical" style={{ width: '100%' }} size="middle">
            {/* Active provider selector */}
            <Card
                size="small"
                title={
                    <Space size={6}>
                        <span>{t('Lecture audio')}</span>
                        <InlineHelpPopover content={getTtsSettingsHelp(t)} />
                    </Space>
                }
                extra={
                    <Button
                        type="text"
                        size="small"
                        className="settings-doc-button"
                        icon={<BookOutlined />}
                        onClick={openDocs}
                        style={{ fontSize: 'var(--fs-rel-base)' }}
                    >
                        {t('Documentation')}
                    </Button>
                }
            >
                <Field
                    label={t('Fournisseur actif')}
                    hint={t('Le service qui lira le texte à voix haute.')}
                >
                    <Select
                        style={{ width: '100%' }}
                        value={activeProvider}
                        onChange={(v) => handleUpdate({ activeProvider: v })}
                        options={Object.entries(PROVIDER_CATALOG).map(([key, meta]) => ({
                            label: (
                                <span>
                                    {t(meta.label)} <LocalityTag type={meta.locality} />
                                    {meta.free && meta.locality !== 'local' && (
                                        <>
                                            {' '}
                                            <FreeTag />
                                        </>
                                    )}
                                </span>
                            ),
                            value: key,
                        }))}
                    />
                </Field>
                <Alert
                    type="info"
                    showIcon={false}
                    style={{ marginTop: 8 }}
                    title={
                        <Text type="secondary" style={{ fontSize: 'var(--fs-rel-lg)' }}>
                            {t(activeMeta.hint)}
                        </Text>
                    }
                />

                <Divider style={{ margin: '4px 0' }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Switch
                        size="small"
                        checked={settings.autoSwitchVoice}
                        onChange={(v) => handleUpdate({ autoSwitchVoice: v })}
                    />
                    <div>
                        <Text style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                            {t('Changer la voix automatiquement')}
                        </Text>
                        <Hint>
                            {t('Choisir automatiquement une voix adaptée à la langue du document.')}
                        </Hint>
                    </div>
                </div>
            </Card>

            {/* Active provider config */}
            <Card
                size="small"
                title={
                    <span>
                        {t(activeMeta.label)} <LocalityTag type={activeMeta.locality} />
                        {activeMeta.free && activeMeta.locality !== 'local' && (
                            <>
                                {' '}
                                <FreeTag />
                            </>
                        )}
                    </span>
                }
                extra={
                    <Button
                        size="small"
                        icon={<SoundOutlined />}
                        loading={previewing}
                        onClick={handlePreview}
                    >
                        {t('Tester la voix')}
                    </Button>
                }
            >
                <ActiveProviderConfig settings={settings} onUpdate={handleUpdate} />
            </Card>

            {/* Highlight & playback */}
            <Card size="small">
                <Space orientation="vertical" style={{ width: '100%' }} size="small">
                    <Field
                        label={t('Mode de surlignage')}
                        hint={t(
                            'Choisissez comment le texte est mis en évidence pendant la lecture.',
                        )}
                    >
                        <Radio.Group
                            value={settings.highlightMode}
                            onChange={(e) => handleUpdate({ highlightMode: e.target.value })}
                        >
                            <Radio value="sentence">{t('Phrase')}</Radio>
                            <Radio value="paragraph">{t('Paragraphe')}</Radio>
                        </Radio.Group>
                    </Field>
                    <Divider style={{ margin: '4px 0' }} />
                    <Field label={t('Vitesse de lecture: {{rate}}x', { rate: settings.rate ?? 1 })}>
                        <Slider
                            min={0.5}
                            max={2}
                            step={0.1}
                            value={settings.rate ?? 1}
                            onChange={(v) => handleUpdate({ rate: v })}
                        />
                    </Field>
                    <Divider style={{ margin: '4px 0' }} />
                    <Field
                        label={t('Pause entre les segments: {{gap}}s', {
                            gap: ((settings.segmentGapMs ?? SEGMENT_GAP_MS) / 1000).toFixed(1),
                        })}
                        hint={t('Durée de la pause entre chaque phrase ou paragraphe lu.')}
                    >
                        <Slider
                            min={0}
                            max={SEGMENT_GAP_MAX_MS}
                            step={50}
                            value={settings.segmentGapMs ?? SEGMENT_GAP_MS}
                            onChange={(v) => handleUpdate({ segmentGapMs: v })}
                        />
                    </Field>
                </Space>
            </Card>

            {/* Enhanced reading */}
            <Card size="small" title={t('Lecture améliorée')}>
                <Space orientation="vertical" style={{ width: '100%' }} size="small">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Switch
                            size="small"
                            checked={settings.readIntroduction}
                            onChange={(v) => handleUpdate({ readIntroduction: v })}
                        />
                        <div>
                            <Text style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                                {t("Lire l'introduction")}
                            </Text>
                            <Hint>
                                {t(
                                    'Annonce le titre, la date et le lieu avant de commencer la lecture.',
                                )}
                            </Hint>
                        </div>
                    </div>
                    <Divider style={{ margin: '4px 0' }} />
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Switch
                            size="small"
                            checked={settings.announceSegmentNumbers}
                            onChange={(v) => handleUpdate({ announceSegmentNumbers: v })}
                        />
                        <div>
                            <Text style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                                {t('Annoncer les numéros')}
                            </Text>
                            <Hint>
                                {t(
                                    'Annonce le numéro du verset ou du paragraphe avant de le lire.',
                                )}
                            </Hint>
                        </div>
                    </div>
                    <Divider style={{ margin: '4px 0' }} />
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Switch
                            size="small"
                            checked={settings.bibleReadEntireBook}
                            onChange={(v) => handleUpdate({ bibleReadEntireBook: v })}
                        />
                        <div>
                            <Text style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                                {t('Lire tout le livre (Bible)')}
                            </Text>
                            <Hint>
                                {t(
                                    'Continue automatiquement au chapitre suivant après avoir terminé.',
                                )}
                            </Hint>
                        </div>
                    </div>
                    <Divider style={{ margin: '4px 0' }} />
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Switch
                            size="small"
                            checked={settings.autoScrollToHighlight}
                            onChange={(v) => handleUpdate({ autoScrollToHighlight: v })}
                        />
                        <div>
                            <Text style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                                {t('Défiler automatiquement')}
                            </Text>
                            <Hint>
                                {t(
                                    'Fait défiler la page pour toujours voir le texte en cours de lecture.',
                                )}
                            </Hint>
                        </div>
                    </div>
                </Space>
            </Card>

            {/* Cache */}
            <Card size="small">
                <Field
                    label={t('Cache audio')}
                    hint={t('Les lectures passées sont conservées pour une relecture plus rapide.')}
                >
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 16,
                            marginTop: 4,
                        }}
                    >
                        <Statistic
                            title={t('Utilisé')}
                            value={formatBytes(cacheSize, t)}
                            valueStyle={{ fontSize: 'var(--fs-base)' }}
                        />
                        <Statistic
                            title={t('Limite')}
                            value={formatMegabytes(settings.cacheMaxSizeMb, t)}
                            valueStyle={{ fontSize: 'var(--fs-base)' }}
                        />
                        <Button
                            size="small"
                            icon={<ReloadOutlined />}
                            onClick={() => window.api.tts.getCacheSize().then(setCacheSize)}
                        />
                        <Popconfirm
                            title={t('Vider le cache audio ?')}
                            description={t('Toutes les lectures en mémoire seront supprimées.')}
                            onConfirm={handleClearCache}
                            okText={t('Vider')}
                            cancelText={t('Annuler')}
                        >
                            <Button size="small" danger>
                                {t('Vider')}
                            </Button>
                        </Popconfirm>
                    </div>
                </Field>
                <div style={{ marginTop: 8 }}>
                    <Text type="secondary" style={{ fontSize: 'var(--fs-rel-lg)' }}>
                        {t('Taille maximale du cache')}
                    </Text>
                    <Slider
                        min={100}
                        max={2000}
                        step={100}
                        value={settings.cacheMaxSizeMb}
                        onChange={(v) => handleUpdate({ cacheMaxSizeMb: v })}
                        marks={{
                            100: '100',
                            500: '500',
                            1000: formatMegabytes(1000, t),
                            2000: (
                                <span style={{ textWrap: 'nowrap', paddingRight: '5px' }}>
                                    {formatMegabytes(2000, t)}
                                </span>
                            ),
                        }}
                    />
                </div>
            </Card>
        </Space>
    );
}
