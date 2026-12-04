import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
    HistoryOutlined,
    GroupOutlined,
    SearchOutlined,
    EditOutlined,
    BgColorsOutlined,
    CommentOutlined,
    SettingOutlined,
} from '@ant-design/icons';
import { Menu, Layout } from 'antd';
import type { MenuProps } from 'antd';
import { useAppStore } from '@renderer/stores';
import {
    needsSettingsAttention,
    useSettingsAttention,
} from '@renderer/hooks/use-settings-attention';
import AttentionBadge from '../attention-badge';
import AudioDocumentPlayerIndicator from '../audio-document-player-indicator';

const { Sider } = Layout;

type OptionDef = { key: string; name: string; icon: React.ReactNode };

/** A collapsed antd menu gives its icons the item's 40px line height, so the dot moves down to the glyph. */
const COLLAPSED_MENU_ICON_DOT_OFFSET: [number, number] = [0, 13];

const mainOptions: OptionDef[] = [
    { key: 'history', name: 'Historique', icon: <HistoryOutlined /> },
    { key: 'search', name: 'Recherche', icon: <SearchOutlined /> },
    { key: 'subject', name: 'Sujets', icon: <GroupOutlined /> },
    { key: 'editor', name: 'Notes', icon: <EditOutlined /> },
    { key: 'highlights', name: 'Soulignages', icon: <BgColorsOutlined /> },
];

export default function SidebarMenu({
    collapsed,
    onCollapse,
}: {
    collapsed: boolean;
    onCollapse?: (collapsed: boolean) => void;
}) {
    const { t } = useTranslation();
    const mainView = useAppStore((s) => s.mainView);
    const optionView = useAppStore((s) => s.optionView);
    const showOptions = useAppStore((s) => s.showOptions);
    const optionViewRef = useRef(optionView);
    optionViewRef.current = optionView;

    const toItem = useCallback(
        (op: OptionDef) => ({
            key: op.key,
            icon: op.icon,
            label: t(op.name),
            onClick: () => showOptions(op.key as 'search'),
        }),
        [showOptions, t],
    );

    const menuItems: MenuProps['items'] = useMemo(
        () => [
            ...mainOptions.map(toItem),
            { type: 'divider' as const },
            {
                key: 'ai-chat',
                icon: <CommentOutlined />,
                label: t('Assistant'),
                onClick: () => showOptions('ai-chat'),
            },
        ],
        [showOptions, t, toItem],
    );

    const settingsNeedAttention = needsSettingsAttention(useSettingsAttention());
    const bottomMenuItems: MenuProps['items'] = useMemo(
        () => [
            toItem({
                key: 'settings',
                name: 'Paramètres',
                icon: (
                    <AttentionBadge
                        show={settingsNeedAttention}
                        title={t('Mise à jour disponible')}
                        offset={collapsed ? COLLAPSED_MENU_ICON_DOT_OFFSET : undefined}
                    >
                        <SettingOutlined />
                    </AttentionBadge>
                ),
            }),
        ],
        [collapsed, settingsNeedAttention, t, toItem],
    );

    useEffect(() => {
        return window.api.on.switchOnOptions(() => {
            let index = mainOptions.findIndex((v) => optionViewRef.current === v.key);
            index = index >= 0 && mainOptions[index + 1] ? index + 1 : 0;
            showOptions(mainOptions[index].key as 'search');
        });
    }, [showOptions]);

    const selectedKeys = mainView === 'options' ? [optionView] : [];

    return (
        <Sider
            className="layout__sidebar"
            theme="light"
            collapsible
            collapsed={collapsed}
            onCollapse={onCollapse}
        >
            <div className="sidebar-menu">
                <div className="sidebar-menu__main">
                    <Menu
                        mode="inline"
                        style={{ borderInlineEnd: 'none' }}
                        selectedKeys={selectedKeys}
                        items={menuItems}
                    />
                </div>
                <div className="sidebar-menu__footer">
                    <AudioDocumentPlayerIndicator />
                    <Menu
                        mode="inline"
                        style={{ borderInlineEnd: 'none' }}
                        selectedKeys={selectedKeys}
                        items={bottomMenuItems}
                    />
                </div>
            </div>
        </Sider>
    );
}
