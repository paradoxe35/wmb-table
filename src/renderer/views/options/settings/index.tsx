import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Divider, Tabs, Typography } from 'antd';
import {
    CloudSyncOutlined,
    EllipsisOutlined,
    GlobalOutlined,
    InfoCircleOutlined,
    ReadOutlined,
    ReloadOutlined,
    CommentOutlined,
    SettingOutlined,
    SoundOutlined,
} from '@ant-design/icons';
import { useAppStore } from '@renderer/stores';
import AttentionBadge from '@renderer/components/attention-badge';
import { tabNeedsAttention, useSettingsAttention } from '@renderer/hooks/use-settings-attention';
import { SETTINGS_TAB_KEYS, type SettingsTabValue } from '@renderer/stores/app.store';
import { useFoldedTabKeys } from './use-folded-tabs';
import GeneralTab from './general-tab';
import LibraryTab from './library-tab';
import BackupTab from './backup-tab';
import UpdateTab from './update-tab';
import TtsTab from './tts-tab';
import DocumentViewTab from './document-view-tab';
import AiTab from './ai-tab';

const { Title, Text } = Typography;

function AttentionTabLabel({
    tab,
    icon,
    label,
}: {
    tab: SettingsTabValue;
    icon: React.ReactNode;
    label: string;
}) {
    const { t } = useTranslation();
    const attention = useSettingsAttention();
    return (
        <AttentionBadge
            show={tabNeedsAttention(tab, attention)}
            title={t('Mise à jour disponible')}
            offset={[6, 2]}
        >
            <span>
                {icon} {label}
            </span>
        </AttentionBadge>
    );
}

function MoreTabsIcon({ foldedTabs }: { foldedTabs: string[] }) {
    const { t } = useTranslation();
    const attention = useSettingsAttention();
    return (
        <AttentionBadge
            show={foldedTabs.some((tab) => tabNeedsAttention(tab, attention))}
            title={t('Mise à jour disponible')}
        >
            <EllipsisOutlined />
        </AttentionBadge>
    );
}

export default function Settings() {
    const { t } = useTranslation();
    const showOptions = useAppStore((s) => s.showOptions);
    const openSettingsTab = useAppStore((s) => s.openSettingsTab);
    const activeTab = useAppStore((s) => s.settingsTab);
    const setSettingsTab = useAppStore((s) => s.setSettingsTab);
    const pageRef = useRef<HTMLDivElement>(null);
    const foldedTabs = useFoldedTabKeys(pageRef, activeTab);

    useEffect(() => {
        return window.api.on.openSettings(() => {
            showOptions('settings');
        });
    }, [showOptions]);

    useEffect(() => {
        return window.api.on.appUpdateMenu(() => openSettingsTab(SETTINGS_TAB_KEYS.update));
    }, [openSettingsTab]);

    const onTabChange = useCallback(
        (key: string) => setSettingsTab(key as SettingsTabValue),
        [setSettingsTab],
    );

    const tabItems = useMemo(
        () => [
            {
                key: SETTINGS_TAB_KEYS.general,
                label: (
                    <span>
                        <InfoCircleOutlined /> {t('Général')}
                    </span>
                ),
                children: <GeneralTab />,
            },
            {
                key: SETTINGS_TAB_KEYS.documentView,
                label: (
                    <span>
                        <ReadOutlined /> {t('Vue document')}
                    </span>
                ),
                children: <DocumentViewTab />,
            },
            {
                key: SETTINGS_TAB_KEYS.languages,
                label: (
                    <AttentionTabLabel
                        tab={SETTINGS_TAB_KEYS.languages}
                        icon={<GlobalOutlined />}
                        label={t('Bibliothèque')}
                    />
                ),
                children: <LibraryTab />,
            },
            {
                key: SETTINGS_TAB_KEYS.tts,
                label: (
                    <span>
                        <SoundOutlined /> {t('Lecture audio')}
                    </span>
                ),
                children: <TtsTab />,
            },
            {
                key: SETTINGS_TAB_KEYS.ai,
                label: (
                    <span>
                        <CommentOutlined /> {t('Assistant')}
                    </span>
                ),
                children: <AiTab />,
            },
            {
                key: SETTINGS_TAB_KEYS.backup,
                label: (
                    <span>
                        <CloudSyncOutlined /> {t('Sauvegarde')}
                    </span>
                ),
                children: <BackupTab />,
            },
            {
                key: SETTINGS_TAB_KEYS.update,
                label: (
                    <AttentionTabLabel
                        tab={SETTINGS_TAB_KEYS.update}
                        icon={<ReloadOutlined />}
                        label={t('Mise à jour')}
                    />
                ),
                children: <UpdateTab />,
            },
        ],
        [t],
    );

    return (
        <div
            ref={pageRef}
            className="settings-page"
            style={{
                boxSizing: 'border-box',
                width: '100%',
                padding: '16px 12px',
                maxWidth: 700,
                marginLeft: 'auto',
                marginRight: 'auto',
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <SettingOutlined style={{ fontSize: 'var(--fs-2xl)' }} />
                <Title level={5} style={{ margin: 0 }}>
                    {t('Paramètres')}
                </Title>
            </div>
            <Text type="secondary" style={{ fontSize: 'var(--fs-rel-xl)' }}>
                {t('Gérez les préférences de votre application.')}
            </Text>
            <Divider style={{ margin: '12px 0' }} />
            <Tabs
                className="settings-page__tabs"
                items={tabItems}
                activeKey={activeTab}
                onChange={onTabChange}
                more={{ icon: <MoreTabsIcon foldedTabs={foldedTabs} /> }}
            />
        </div>
    );
}
