import { Collapse, Divider, Space, Tag, Typography } from 'antd';
import { GlobalOutlined, LaptopOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useAppStore } from '@renderer/stores/app.store';
import { useResolvedUiLanguage } from '@renderer/hooks';
import { languageLabel, PROVIDER_CATALOG, voiceLanguageCode } from '@shared/tts.types';
import type {
    TtsProviderLocality,
    TtsProviderMeta,
    TtsProviderSettings,
    TtsProviderType,
    TtsSettings,
    TtsVoice,
} from '@shared/tts.types';
import { compatibleServerLocality } from '@shared/openai-tts-server';

const { Text } = Typography;

// ── Shared props ──

export interface ProviderConfigProps {
    settings: TtsSettings;
    onUpdate: (s: Partial<TtsSettings>) => void;
}

interface HintProps {
    children: string;
}

interface FieldProps {
    label: string;
    hint?: string;
    children: React.ReactNode;
}

interface LocalityTagProps {
    type: TtsProviderLocality;
}

// ── Helpers ──

/** Settings speak like a document in the library language, so a preview sounds like reading. */
export function useSettingsSpeechLanguage(): string {
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const uiLanguage = useResolvedUiLanguage();
    return contentLanguage ?? uiLanguage;
}

export function formatBytes(bytes: number, t: TFunction): string {
    if (bytes < 1024) return `${bytes} ${t('o')}`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${t('Ko')}`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} ${t('Mo')}`;
}

/** Whole gigabytes only, so no decimal separator has to follow the language. */
export function formatMegabytes(megabytes: number, t: TFunction): string {
    if (megabytes < 1000 || megabytes % 1000 !== 0) return `${megabytes} ${t('Mo')}`;
    return `${megabytes / 1000} ${t('Go')}`;
}

export function providerUpdate(
    settings: TtsSettings,
    provider: TtsProviderType,
    field: string,
    value: unknown,
): Partial<TtsSettings> {
    return providerConfigUpdate(settings, provider, { [field]: value });
}

export function providerConfigUpdate(
    settings: TtsSettings,
    provider: TtsProviderType,
    patch: Partial<TtsProviderSettings>,
): Partial<TtsSettings> {
    return {
        providers: {
            ...settings.providers,
            [provider]: { ...settings.providers[provider], ...patch },
        },
    };
}

const CONNECTION_FIELDS: (keyof TtsProviderSettings)[] = ['apiKey', 'baseUrl'];

/**
 * A change of key or server: saved at once, then the providers and language support are rechecked.
 * Provider cards send every provider back, so only a value that differs from the saved one counts.
 */
export function changesProviderConnection(
    settings: TtsSettings,
    partial: Partial<TtsSettings>,
): boolean {
    const changed = Object.entries(partial.providers ?? {}) as [
        TtsProviderType,
        TtsProviderSettings | undefined,
    ][];
    return changed.some(
        ([provider, cfg]) =>
            cfg &&
            CONNECTION_FIELDS.some(
                (field) => field in cfg && cfg[field] !== settings.providers[provider]?.[field],
            ),
    );
}

/** Where a provider reads from; an OpenAI-compatible server nearby is Local. */
export function providerLocality(
    settings: TtsSettings,
    provider: TtsProviderType,
): TtsProviderLocality {
    if (provider === 'openai-compatible') {
        return compatibleServerLocality(settings.providers['openai-compatible'] ?? {});
    }
    return PROVIDER_CATALOG[provider].locality;
}

export function groupVoicesByLanguage(
    voices: TtsVoice[],
    uiLanguage: string,
    contentLanguage?: string,
) {
    const langPrefix = contentLanguage ? voiceLanguageCode(contentLanguage) : '';
    const filtered = langPrefix
        ? voices.filter((v) =>
              v.languageCodes.some((languageCode) => languageCode.startsWith(langPrefix)),
          )
        : voices;
    const list = filtered.length > 0 ? filtered : voices;

    const groups = new Map<string, TtsVoice[]>();
    for (const v of list) {
        const lang =
            v.languageCodes.find((languageCode) => languageCode.startsWith(langPrefix)) ??
            v.languageCodes[0] ??
            'other';

        if (!groups.has(lang)) {
            groups.set(lang, []);
        }
        groups.get(lang)!.push(v);
    }

    return Array.from(groups.entries()).map(([lang, items]) => ({
        label: languageLabel(lang, uiLanguage),
        options: items.map((v) => ({
            label: v.name,
            value: v.id,
        })),
    }));
}

// ── UI components ──

export function Hint({ children }: HintProps) {
    return (
        <Text
            type="secondary"
            style={{ fontSize: 'var(--fs-rel-lg)', display: 'block', marginTop: 2 }}
        >
            {children}
        </Text>
    );
}

export function Field({ label, hint, children }: FieldProps) {
    return (
        <div>
            <Text strong style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                {label}
            </Text>
            {hint && <Hint>{hint}</Hint>}
            <div style={{ marginTop: 4 }}>{children}</div>
        </div>
    );
}

export function LocalityTag({ type }: LocalityTagProps) {
    const { t } = useTranslation();
    return type === 'local' ? (
        <Tag color="green" icon={<LaptopOutlined />}>
            {t('Local')}
        </Tag>
    ) : (
        <Tag color="blue" icon={<GlobalOutlined />}>
            {t('Internet')}
        </Tag>
    );
}

/** A provider's name with where it reads from, and Free for a free online voice. */
export function ProviderTitle({
    settings,
    provider,
}: {
    settings: TtsSettings;
    provider: TtsProviderType;
}) {
    const { t } = useTranslation();
    const meta = PROVIDER_CATALOG[provider];
    const locality = providerLocality(settings, provider);
    return (
        <span>
            {t(meta.label)} <LocalityTag type={locality} />
            {meta.free && locality !== 'local' && (
                <>
                    {' '}
                    <FreeTag />
                </>
            )}
        </span>
    );
}

export function FreeTag() {
    const { t } = useTranslation();
    return <Tag color="green">{t('Gratuit')}</Tag>;
}

export function ApiKeyLink({ provider }: { provider: TtsProviderType }) {
    const { t } = useTranslation();
    const meta = PROVIDER_CATALOG[provider] as TtsProviderMeta | undefined;
    const url = meta?.apiKeyUrl;
    if (!url) return null;

    return (
        <Text
            type="secondary"
            style={{ fontSize: 'var(--fs-rel-lg)', cursor: 'pointer' }}
            onClick={() => window.api.app.openExternal(url)}
        >
            <a style={{ fontSize: 'inherit' }}>{t('Obtenir une clé API')}</a>
        </Text>
    );
}

/** The closed "Paramètres avancés" every provider keeps its model, then its voice cloning, in. */
export function AdvancedSettings({
    model,
    children,
}: {
    model?: React.ReactNode;
    children?: React.ReactNode;
}) {
    const { t } = useTranslation();
    return (
        <Collapse
            size="small"
            ghost
            items={[
                {
                    key: 'advanced',
                    label: (
                        <Text strong style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                            {t('Paramètres avancés')}
                        </Text>
                    ),
                    children: (
                        <Space orientation="vertical" size="small" style={{ width: '100%' }}>
                            {model}
                            {model && children && <Divider style={{ margin: '4px 0' }} />}
                            {children}
                        </Space>
                    ),
                },
            ]}
        />
    );
}
