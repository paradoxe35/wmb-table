import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Button, Card, Segmented, Select, Space, Tag, Tooltip, Typography, message } from 'antd';
import {
    BookOutlined,
    CheckCircleOutlined,
    ClockCircleOutlined,
    CloudSyncOutlined,
    DesktopOutlined,
    FontSizeOutlined,
    GlobalOutlined,
    PauseCircleOutlined,
    ReloadOutlined,
    SyncOutlined,
    TranslationOutlined,
} from '@ant-design/icons';
import { MoonIcon, SunIcon } from '@renderer/components/icons';
import type { BackupStatus } from '@shared/types';
import {
    useAppStore,
    useInstalledLanguagesStore,
    selectHasLanguageUpdates,
} from '@renderer/stores';
import { useAppUpdateStore } from '@renderer/stores/app-update.store';
import { useThemeStore, type FontSizeOption, type ThemeMode } from '@renderer/stores/theme.store';
import {
    UI_LANGUAGE_OPTIONS,
    getSupportedUiLanguage,
    resolveUiLanguage,
    type UiLanguagePreference,
} from '@shared/constants';
import { DOCS_LINK } from '@renderer/utils/constants';
import { LANGUAGE_EVENT, SYNC_EVENT } from '@renderer/utils/events';

const { Text } = Typography;
const UI_LANGUAGE_LABELS = UI_LANGUAGE_OPTIONS.reduce<Record<string, string>>((acc, option) => {
    if (option.value !== 'auto') {
        acc[option.value] = option.label;
    }
    return acc;
}, {});
const WRAPPING_ROW_STYLE: React.CSSProperties = {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '4px 12px',
};
const SEGMENTED_STYLE: React.CSSProperties = {
    maxWidth: '100%',
    overflowX: 'auto',
    scrollbarWidth: 'thin',
};

function formatLanguageDisplay(
    code: string | null | undefined,
    installedLanguages: Array<{ code: string; language: string }>,
    t: TFunction,
): string {
    if (!code) {
        return t('Non défini');
    }

    const installedMatch = installedLanguages.find((language) => language.code === code);
    const supportedUiLanguage = getSupportedUiLanguage(code);
    const label =
        installedMatch?.language ??
        (supportedUiLanguage ? UI_LANGUAGE_LABELS[supportedUiLanguage] : null) ??
        code;

    return `${label} (${code})`;
}

function formatUiLanguageDisplay(code: string): string {
    return `${UI_LANGUAGE_LABELS[code] ?? code} (${code})`;
}

function buildUiLanguageDescription({
    contentLanguage,
    contentLanguageDisplay,
    supportedContentUiLanguage,
    effectiveUiLanguageDisplay,
    fallbackUiLanguageDisplay,
    uiLanguagePreference,
    t,
}: {
    contentLanguage: string | null;
    contentLanguageDisplay: string;
    supportedContentUiLanguage: string | null;
    effectiveUiLanguageDisplay: string;
    fallbackUiLanguageDisplay: string;
    uiLanguagePreference: UiLanguagePreference;
    t: TFunction;
}): string {
    if (uiLanguagePreference === 'auto') {
        if (contentLanguage) {
            if (supportedContentUiLanguage) {
                return t(
                    'Automatique suit la langue active de la bibliothèque. Actuellement : {{uiLanguage}}.',
                    { uiLanguage: effectiveUiLanguageDisplay },
                );
            } else {
                return t(
                    "La langue active de la bibliothèque, {{libraryLanguage}}, n'est pas disponible pour l'interface. L'application utilise {{fallbackLanguage}}.",
                    {
                        libraryLanguage: contentLanguageDisplay,
                        fallbackLanguage: fallbackUiLanguageDisplay,
                    },
                );
            }
        }

        return t('Automatique utilise actuellement {{uiLanguage}}.', {
            uiLanguage: effectiveUiLanguageDisplay,
        });
    }

    if (contentLanguage) {
        if (supportedContentUiLanguage === uiLanguagePreference) {
            return t(
                "L'interface est fixée sur {{uiLanguage}}. Utilisez Automatique pour la garder synchronisée avec la bibliothèque.",
                { uiLanguage: effectiveUiLanguageDisplay },
            );
        } else {
            if (supportedContentUiLanguage) {
                return t(
                    "L'interface est fixée sur {{uiLanguage}}. Bibliothèque : {{libraryLanguage}}.",
                    {
                        uiLanguage: effectiveUiLanguageDisplay,
                        libraryLanguage: contentLanguageDisplay,
                    },
                );
            }
        }
    }

    return t("L'interface est fixée sur {{uiLanguage}}.", {
        uiLanguage: effectiveUiLanguageDisplay,
    });
}

function LibraryUpdateNotice() {
    const { t } = useTranslation();
    const openLibrary = useCallback(() => {
        window.dispatchEvent(new Event(LANGUAGE_EVENT.openLibrary));
    }, []);
    return (
        <Space size="small" className="general-tab__library-update">
            <Text style={{ color: 'var(--ant-color-warning-text)' }}>
                {t('Mise à jour disponible')}
            </Text>
            <Button size="small" onClick={openLibrary}>
                {t('Gérer la bibliothèque')}
            </Button>
        </Space>
    );
}

export default function GeneralTab() {
    const { t } = useTranslation();
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const installedLanguages = useInstalledLanguagesStore((s) => s.installedLanguages);
    const hasLanguageUpdates = useInstalledLanguagesStore(selectHasLanguageUpdates);
    const updateInfo = useAppUpdateStore((s) => s.info);
    const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);

    const installedCount = installedLanguages.length;
    const contentLanguageName = useMemo(
        () => installedLanguages.find((l) => l.code === contentLanguage)?.language ?? '',
        [installedLanguages, contentLanguage],
    );

    const themeMode = useThemeStore((s) => s.themeMode);
    const setThemeMode = useThemeStore((s) => s.setThemeMode);
    const fontSizeOption = useThemeStore((s) => s.fontSizeOption);
    const setFontSizeOption = useThemeStore((s) => s.setFontSizeOption);
    const uiLanguagePreference = useThemeStore((s) => s.uiLanguagePreference);
    const setUiLanguagePreference = useThemeStore((s) => s.setUiLanguagePreference);

    const handleUiLanguageChange = useCallback(
        (pref: UiLanguagePreference) => {
            setUiLanguagePreference(pref);
            window.api.app.setUiLanguage(pref);
        },
        [setUiLanguagePreference],
    );

    const effectiveUiLanguage = useMemo(
        () => resolveUiLanguage(uiLanguagePreference, contentLanguage),
        [contentLanguage, uiLanguagePreference],
    );
    const supportedContentUiLanguage = useMemo(
        () => getSupportedUiLanguage(contentLanguage),
        [contentLanguage],
    );
    const contentLanguageDisplay = useMemo(
        () => formatLanguageDisplay(contentLanguage, installedLanguages, t),
        [contentLanguage, installedLanguages, t],
    );
    const effectiveUiLanguageDisplay = useMemo(
        () => formatUiLanguageDisplay(effectiveUiLanguage),
        [effectiveUiLanguage],
    );
    const fallbackUiLanguageDisplay = useMemo(
        () => formatUiLanguageDisplay(resolveUiLanguage('auto', null)),
        [],
    );

    const uiLanguageDescription = useMemo(() => {
        return buildUiLanguageDescription({
            contentLanguage,
            contentLanguageDisplay,
            supportedContentUiLanguage,
            effectiveUiLanguageDisplay,
            fallbackUiLanguageDisplay,
            uiLanguagePreference,
            t,
        });
    }, [
        contentLanguage,
        contentLanguageDisplay,
        supportedContentUiLanguage,
        effectiveUiLanguageDisplay,
        fallbackUiLanguageDisplay,
        t,
        uiLanguagePreference,
    ]);

    const refreshBackup = useCallback(() => {
        window.api.backup.getStatus().then((s) => setBackupStatus(s ?? null));
    }, []);

    useEffect(() => {
        refreshBackup();
    }, [refreshBackup]);

    // Stay in sync when backup status changes
    useEffect(() => {
        const cleanupAccess = window.api.on.backupAccessStatus(() => refreshBackup());
        const handleSync = () => refreshBackup();
        window.addEventListener(SYNC_EVENT.syncCompleted, handleSync);
        return () => {
            cleanupAccess();
            window.removeEventListener(SYNC_EVENT.syncCompleted, handleSync);
        };
    }, [refreshBackup]);

    const openDocs = useCallback(() => {
        window.api.app.openExternal(DOCS_LINK).catch(() => {
            message.error(t("Impossible d'ouvrir la documentation"));
        });
    }, [t]);

    const backupValue = backupStatus?.active ? (
        <Tag color="green" icon={<CheckCircleOutlined />}>
            {t('Actif')}
        </Tag>
    ) : backupStatus ? (
        <Tag icon={<PauseCircleOutlined />}>{t('En pause')}</Tag>
    ) : (
        <Text type="secondary">{t('Non connecté')}</Text>
    );

    const updateValue = (() => {
        switch (updateInfo?.type) {
            case 'hasUpdate':
                return (
                    <Tag color="blue">
                        v{updateInfo.updateInfo?.version} {t('disponible')}
                    </Tag>
                );
            case 'downloading':
                return <Tag color="blue">{t('Téléchargement de la mise à jour')}</Tag>;
            case 'downloaded':
                return <Tag color="blue">{t('Mise à jour prête')}</Tag>;
            case 'checking':
                return <Tag>{t('Vérification des mises à jour...')}</Tag>;
            case 'error':
                return <Tag color="red">{t('Erreur !')}</Tag>;
            case 'noUpdate':
                return (
                    <Tag color="green" icon={<CheckCircleOutlined />}>
                        {t('À jour')}
                    </Tag>
                );
            default:
                return <Text type="secondary">—</Text>;
        }
    })();

    const items: { icon: React.ReactNode; label: string; value: React.ReactNode }[] = [
        {
            icon: <TranslationOutlined />,
            label: t('Langue de la bibliothèque'),
            value: <Text>{contentLanguageName || '—'}</Text>,
        },
        {
            icon: <GlobalOutlined />,
            label: t('Langues installées'),
            value: <Text>{installedCount}</Text>,
        },
        ...(hasLanguageUpdates
            ? [
                  {
                      icon: <SyncOutlined />,
                      label: t('Bibliothèque'),
                      value: <LibraryUpdateNotice />,
                  },
              ]
            : []),
        { icon: <CloudSyncOutlined />, label: t('Sauvegarde'), value: backupValue },
        { icon: <ReloadOutlined />, label: t('Mise à jour'), value: updateValue },
    ];

    const themeOptions: {
        value: ThemeMode;
        icon: React.ReactNode;
        label: string;
        description: string;
    }[] = [
        {
            value: 'auto',
            icon: <ClockCircleOutlined style={{ fontSize: 'var(--fs-base)' }} />,
            label: t('Automatique'),
            description: t('Utilise le thème clair en journée et le thème sombre le soir.'),
        },
        {
            value: 'system',
            icon: <DesktopOutlined style={{ fontSize: 'var(--fs-base)' }} />,
            label: t('Système'),
            description: t("Suit automatiquement l'apparence définie par votre système."),
        },
        {
            value: 'light',
            icon: <SunIcon style={{ fontSize: 'var(--fs-base)' }} />,
            label: t('Clair'),
            description: t('Utilise toujours le thème clair.'),
        },
        {
            value: 'dark',
            icon: <MoonIcon style={{ fontSize: 'var(--fs-base)' }} />,
            label: t('Sombre'),
            description: t('Utilise toujours le thème sombre.'),
        },
    ];

    return (
        <Card size="small" variant="borderless">
            <Space direction="vertical" style={{ width: '100%' }} size="middle">
                {/* Theme switcher */}
                <div style={WRAPPING_ROW_STYLE}>
                    <Space size="small">
                        <Text type="secondary">
                            <SunIcon style={{ fontSize: 'var(--fs-base)' }} />
                        </Text>
                        <Text type="secondary">{t('Apparence')}</Text>
                    </Space>
                    <Segmented
                        size="small"
                        style={SEGMENTED_STYLE}
                        value={themeMode}
                        onChange={(val) => setThemeMode(val as ThemeMode)}
                        options={themeOptions.map((o) => ({
                            value: o.value,
                            label: (
                                <Tooltip
                                    placement="top"
                                    mouseEnterDelay={0.2}
                                    title={o.description}
                                >
                                    <Space size={4}>
                                        {o.icon}
                                        <span>{o.label}</span>
                                    </Space>
                                </Tooltip>
                            ),
                        }))}
                    />
                </div>

                {/* Font size */}
                <div style={WRAPPING_ROW_STYLE}>
                    <Space size="small">
                        <Text type="secondary">
                            <FontSizeOutlined />
                        </Text>
                        <Text type="secondary">{t('Taille du texte')}</Text>
                    </Space>
                    <Segmented
                        size="small"
                        style={SEGMENTED_STYLE}
                        value={fontSizeOption}
                        onChange={(val) => setFontSizeOption(val as FontSizeOption)}
                        options={[
                            { value: 'small', label: t('Petit') },
                            { value: 'default', label: t('Normal') },
                            { value: 'large', label: t('Grand') },
                            { value: 'x-large', label: t('Très grand') },
                        ]}
                    />
                </div>

                {/* UI language */}
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 16,
                    }}
                >
                    <Space orientation="vertical" size={2}>
                        <Space size="small">
                            <Text type="secondary">
                                <TranslationOutlined />
                            </Text>
                            <Text>{t("Langue de l'interface")}</Text>
                        </Space>
                        <Text type="secondary" style={{ maxWidth: 460, whiteSpace: 'normal' }}>
                            {uiLanguageDescription}
                        </Text>
                    </Space>
                    <Select
                        size="small"
                        value={uiLanguagePreference}
                        onChange={(val) => handleUiLanguageChange(val as UiLanguagePreference)}
                        options={UI_LANGUAGE_OPTIONS.map((o) => ({
                            value: o.value,
                            label: o.value === 'auto' ? t(o.label) : o.label,
                        }))}
                        style={{ width: 140 }}
                    />
                </div>

                {items.map((item) => (
                    <div key={item.label} style={WRAPPING_ROW_STYLE}>
                        <Space size="small">
                            <Text type="secondary">{item.icon}</Text>
                            <Text type="secondary">{item.label}</Text>
                        </Space>
                        {item.value}
                    </div>
                ))}
                <div style={WRAPPING_ROW_STYLE}>
                    <Space size="small">
                        <Text type="secondary">
                            <BookOutlined />
                        </Text>
                        <Text type="secondary">{t("Documentation d'utilisation")}</Text>
                    </Space>
                    <Button size="small" onClick={openDocs}>
                        {t('Ouvrir')}
                    </Button>
                </div>
            </Space>
        </Card>
    );
}
