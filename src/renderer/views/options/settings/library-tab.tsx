import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Space, Typography } from 'antd';
import { GlobalOutlined } from '@ant-design/icons';
import { useAppStore, useInstalledLanguagesStore } from '@renderer/stores';
import { LANGUAGE_EVENT } from '@renderer/utils/events';

const { Text } = Typography;

export default function LibraryTab() {
    const { t } = useTranslation();
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const langs = useInstalledLanguagesStore((s) => s.installedLanguages);

    const openManager = useCallback(() => {
        window.dispatchEvent(new Event(LANGUAGE_EVENT.openLibrary));
    }, []);

    return (
        <Card size="small" variant="borderless">
            <Space orientation="vertical" style={{ width: '100%' }} size="small">
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                    }}
                >
                    <Text strong>
                        <GlobalOutlined /> {t('Langues installées')}
                    </Text>
                    <Button size="small" onClick={openManager}>
                        {t('Gérer la bibliothèque')}
                    </Button>
                </div>
                {langs.length === 0 ? (
                    <Text type="secondary">{t('Bibliothèque vide')}</Text>
                ) : (
                    langs.map((l) => (
                        <div
                            key={l.code}
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 12,
                                padding: '4px 0',
                            }}
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'baseline',
                                    gap: 8,
                                    minWidth: 0,
                                }}
                            >
                                <Text ellipsis={{ tooltip: l.language }} style={{ minWidth: 0 }}>
                                    {l.language}
                                </Text>
                                {l.code === contentLanguage && (
                                    <Text
                                        style={{
                                            flexShrink: 0,
                                            color: 'var(--ant-color-primary)',
                                            fontSize: 'var(--fs-rel-xl)',
                                        }}
                                    >
                                        {t('Actif')}
                                    </Text>
                                )}
                            </div>
                            <Text
                                type="secondary"
                                style={{ flexShrink: 0, fontSize: 'var(--fs-rel-xl)' }}
                            >
                                {l.sermonsCount} {t('sermons')}
                                {l.updateAvailable && (
                                    <>
                                        {' · '}
                                        <span style={{ color: 'var(--ant-color-warning-text)' }}>
                                            {t('Mise à jour disponible')}
                                        </span>
                                    </>
                                )}
                            </Text>
                        </div>
                    ))
                )}
            </Space>
        </Card>
    );
}
