import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Input, Modal, Spin, message, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import {
    fetchLanguageWorkspace,
    useApplyLanguageWorkspace,
    useModalVisible,
} from '@renderer/hooks';
import {
    useAppStore,
    useDocumentTabsStore,
    useInstalledLanguagesStore,
    useSermonStore,
} from '@renderer/stores';
import { LANGUAGE_EVENT } from '@renderer/utils/events';
import {
    buildDownloadErrorMessage,
    clearDownloadProgress,
    startDownloadProgress,
    updateDownloadProgress,
} from '@renderer/lib/download-feedback';
import type {
    DownloadableLanguage,
    InstalledLanguage,
    LanguageDownloadProgress,
    LanguageInstalledEvent,
} from '@shared/types';
import { searchList } from '@renderer/utils/searchable';
import { useTtsStore } from '@renderer/stores/tts.store';
import { stopAllTtsPlayback } from '@renderer/services/tts-audio-player';
import LanguageRow, { type LanguageItem } from './library-language-row';

const { Text } = Typography;

function mergeLanguageItems(
    installed: InstalledLanguage[],
    available: DownloadableLanguage[],
): LanguageItem[] {
    const installedCodes = new Set(installed.map((i) => i.code));
    const merged: LanguageItem[] = [];

    for (const lang of installed) {
        merged.push({
            code: lang.code,
            language: lang.language,
            enLanguage: lang.enLanguage,
            installed: true,
            updateAvailable: lang.updateAvailable,
            sermonsCount: lang.sermonsCount,
            sizeOnDisk: lang.sizeOnDisk,
            filesize: 0,
        });
    }

    for (const lang of available) {
        if (!installedCodes.has(lang.code)) {
            merged.push({
                code: lang.code,
                language: lang.language,
                enLanguage: lang.enLanguage,
                installed: false,
                updateAvailable: false,
                sermonsCount: lang.sermonsAvailable,
                sizeOnDisk: 0,
                filesize: lang.filesize,
            });
        }
    }

    return merged;
}

export default function LibraryModal() {
    const { t } = useTranslation();
    const { visible, hide, setVisible } = useModalVisible();
    const [languages, setLanguages] = useState<LanguageItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
    const [searchQuery, setSearchQuery] = useState('');
    const applyLanguageWorkspace = useApplyLanguageWorkspace();
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const setContentLanguage = useAppStore((s) => s.setContentLanguage);
    const setActiveBibleVersion = useAppStore((s) => s.setActiveBibleVersion);
    const tabs = useDocumentTabsStore((s) => s.tabs);
    const resetTts = useTtsStore((s) => s.reset);
    const [, startTransition] = useTransition();
    const hasLoadedLanguagesRef = useRef(false);
    const refreshGenerationRef = useRef(0);

    const refresh = useCallback(async (): Promise<void> => {
        const generation = ++refreshGenerationRef.current;

        setLoading(!hasLoadedLanguagesRef.current);
        try {
            const [installed, available] = await Promise.all([
                window.api.languages.getInstalled(),
                window.api.languages.getAvailable(),
            ]);

            if (generation !== refreshGenerationRef.current) {
                return;
            }

            useInstalledLanguagesStore.setState({
                installedLanguages: installed,
                hydrated: true,
            });
            hasLoadedLanguagesRef.current = true;
            setLanguages(mergeLanguageItems(installed, available));
        } catch {
            // Keep existing modal data on transient failures.
        } finally {
            if (generation === refreshGenerationRef.current) {
                setLoading(false);
            }
        }
    }, []);

    const filteredLanguages = useMemo(() => {
        const sorted = searchList(
            languages,
            searchQuery,
            (l) => `${l.language} ${l.enLanguage} ${l.code}`,
            (a, b) => a.language.localeCompare(b.language),
        );
        const installed = sorted.filter((l) => l.installed);
        const available = sorted.filter((l) => !l.installed);
        return [...installed, ...available];
    }, [languages, searchQuery]);

    // Listen for open events (DOM event + IPC push from menu)
    useEffect(() => {
        const show = () => setVisible(true);
        window.addEventListener(LANGUAGE_EVENT.openLibrary, show);
        const unsubPush = window.api.on.openLibrary(show);
        return () => {
            window.removeEventListener(LANGUAGE_EVENT.openLibrary, show);
            unsubPush();
        };
    }, [setVisible]);

    // Auto-open only when no languages installed or no content language persisted
    useEffect(() => {
        let cancelled = false;

        Promise.all([
            window.api.languages.getInstalled({ includeStats: false }),
            window.api.app.getContentLanguage(),
        ]).then(([inst, contentLang]) => {
            if (!cancelled && (inst.length === 0 || !contentLang)) {
                setVisible(true);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [setVisible]);

    useEffect(() => {
        if (visible) {
            void refresh();
            setSearchQuery('');
        }
    }, [visible, refresh]);

    const setTabs = useDocumentTabsStore((s) => s.setTabs);
    const setLoaded = useAppStore((s) => s.setLoaded);
    const setSermons = useSermonStore((s) => s.setSermons);
    const notifyLibraryChanged = useCallback(() => {
        window.dispatchEvent(new Event(LANGUAGE_EVENT.catalogChanged));
    }, []);

    const loadLanguageWorkspace = useCallback(
        async (
            langCode: string,
            options?: {
                saveTabsForLanguage?: string | null;
                persistContentLanguage?: boolean;
                closeModal?: boolean;
            },
        ) => {
            if (options?.saveTabsForLanguage) {
                await window.api.documents.saveTabs(options.saveTabsForLanguage, tabs);
            }

            stopAllTtsPlayback();
            resetTts();

            if (options?.persistContentLanguage !== false) {
                await window.api.app.setContentLanguage(langCode);
            }

            const workspace = await fetchLanguageWorkspace(langCode);
            startTransition(() => {
                applyLanguageWorkspace(langCode, workspace);
                setLoaded(true);
            });

            if (options?.closeModal) {
                hide();
            }
        },
        [applyLanguageWorkspace, hide, resetTts, setLoaded, tabs],
    );

    useEffect(() => {
        const unsub1 = window.api.on.languageDownloadProgress((p: LanguageDownloadProgress) => {
            setDownloadProgress((prev) => updateDownloadProgress(prev, p.langCode, p.percentage));
        });
        const unsub2 = window.api.on.languageInstalled(
            async ({ langCode, action }: LanguageInstalledEvent) => {
                setDownloadProgress((prev) => clearDownloadProgress(prev, langCode));

                if (action === 'updated' && contentLanguage === langCode) {
                    try {
                        await loadLanguageWorkspace(langCode, {
                            saveTabsForLanguage: langCode,
                            persistContentLanguage: false,
                        });
                    } catch (err) {
                        console.error('[LibraryModal] Failed to reload updated language:', err);
                        message.error(t('Échec de la sélection de la langue'));
                    }
                }

                void refresh();
                notifyLibraryChanged();
                message.success(
                    action === 'updated'
                        ? t('Langue mise à jour avec succès')
                        : t('Langue téléchargée avec succès'),
                );
            },
        );
        const unsub3 = window.api.on.languageInstallFailed(({ langCode, error }) => {
            setDownloadProgress((prev) => clearDownloadProgress(prev, langCode));
            message.error(buildDownloadErrorMessage(t, error));
        });
        return () => {
            unsub1();
            unsub2();
            unsub3();
        };
    }, [contentLanguage, loadLanguageWorkspace, notifyLibraryChanged, refresh, t]);

    const handleSelectLanguage = useCallback(
        async (langCode: string, options?: { preserveCurrentTabs?: boolean }) => {
            try {
                const previousLang = contentLanguage;
                await loadLanguageWorkspace(langCode, {
                    saveTabsForLanguage:
                        previousLang && options?.preserveCurrentTabs !== false
                            ? previousLang
                            : null,
                    closeModal: true,
                });
            } catch (err) {
                console.error('[LibraryModal] Failed to select language:', err);
                message.error(t('Échec de la sélection de la langue'));
            }
        },
        [contentLanguage, loadLanguageWorkspace, t],
    );

    const handleInstall = (langCode: string) => {
        setDownloadProgress((prev) => startDownloadProgress(prev, langCode));
        void window.api.languages.install(langCode).catch(() => {});
    };

    const handleDelete = async (langCode: string) => {
        await window.api.languages.delete(langCode);
        if (contentLanguage === langCode) {
            const remaining = await window.api.languages.getInstalled({ includeStats: false });
            if (remaining.length > 0) {
                await handleSelectLanguage(remaining[0].code, { preserveCurrentTabs: false });
            } else {
                stopAllTtsPlayback();
                resetTts();

                await window.api.app.setContentLanguage(null);
                setContentLanguage(null);
                setActiveBibleVersion(null);
                setSermons([]);
                setTabs([]);
            }
        }
        void refresh();
        notifyLibraryChanged();
        message.success(t('Langue supprimée'));
    };

    const hasInstalledLanguages = languages.some((l) => l.installed);
    const canClose = hasInstalledLanguages && !!contentLanguage;

    return (
        <Modal
            title={t('Bibliothèque')}
            open={visible}
            onCancel={canClose ? hide : undefined}
            closable={canClose}
            mask={{ closable: canClose }}
            keyboard={canClose}
            footer={null}
            width={560}
            style={{ border: 'none', outline: 'none' }}
        >
            {loading ? (
                <div className="flex flex-center" style={{ padding: '2rem' }}>
                    <Spin />
                </div>
            ) : (
                <>
                    {!hasInstalledLanguages && (
                        <div
                            style={{
                                padding: '4px 0 12px',
                                color: 'var(--ant-color-text-secondary)',
                            }}
                        >
                            {t('Téléchargez une langue pour commencer')}
                        </div>
                    )}
                    <Input.Search
                        placeholder={t('Rechercher une langue...')}
                        allowClear
                        onChange={(e) => setSearchQuery(e.target.value)}
                        value={searchQuery}
                        style={{ marginBottom: 12 }}
                    />
                    <div className="modal-scroll-area">
                        {filteredLanguages.length === 0 ? (
                            <div
                                style={{
                                    padding: '16px 0',
                                    textAlign: 'center',
                                    color: 'var(--ant-color-text-secondary)',
                                }}
                            >
                                {t('Aucune langue trouvée')}
                            </div>
                        ) : (
                            (() => {
                                const installedLangs = filteredLanguages.filter((l) => l.installed);
                                const availableLangs = filteredLanguages.filter(
                                    (l) => !l.installed,
                                );
                                return (
                                    <div
                                        style={{
                                            display: 'grid',
                                            gridTemplateColumns: 'minmax(0, 1fr) auto',
                                        }}
                                    >
                                        {installedLangs.length > 0 && (
                                            <>
                                                <Text
                                                    type="secondary"
                                                    style={{
                                                        fontSize: 'var(--fs-rel-lg)',
                                                        padding: '8px 12px 4px',
                                                        gridColumn: '1 / -1',
                                                    }}
                                                >
                                                    {t('Mes langues')}
                                                </Text>
                                                {installedLangs.map((lang) => (
                                                    <LanguageRow
                                                        key={lang.code}
                                                        lang={lang}
                                                        isActive={lang.code === contentLanguage}
                                                        isDownloading={
                                                            downloadProgress[lang.code] != null
                                                        }
                                                        downloadPercent={
                                                            downloadProgress[lang.code] ?? 0
                                                        }
                                                        onSelect={() =>
                                                            handleSelectLanguage(lang.code)
                                                        }
                                                        onInstall={() => handleInstall(lang.code)}
                                                        onDelete={() => handleDelete(lang.code)}
                                                    />
                                                ))}
                                            </>
                                        )}
                                        {availableLangs.length > 0 && (
                                            <>
                                                <Text
                                                    type="secondary"
                                                    style={{
                                                        fontSize: 'var(--fs-rel-lg)',
                                                        padding: '8px 12px 4px',
                                                        gridColumn: '1 / -1',
                                                    }}
                                                >
                                                    {t('Disponibles')}
                                                </Text>
                                                {availableLangs.map((lang) => (
                                                    <LanguageRow
                                                        key={lang.code}
                                                        lang={lang}
                                                        isActive={false}
                                                        isDownloading={
                                                            downloadProgress[lang.code] != null
                                                        }
                                                        downloadPercent={
                                                            downloadProgress[lang.code] ?? 0
                                                        }
                                                        onSelect={() =>
                                                            handleSelectLanguage(lang.code)
                                                        }
                                                        onInstall={() => handleInstall(lang.code)}
                                                        onDelete={() => handleDelete(lang.code)}
                                                    />
                                                ))}
                                            </>
                                        )}
                                    </div>
                                );
                            })()
                        )}
                    </div>
                </>
            )}
        </Modal>
    );
}
