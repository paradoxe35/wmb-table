import { selectHasAppUpdate, useAppUpdateStore } from '@renderer/stores/app-update.store';
import {
    selectHasLanguageUpdates,
    useInstalledLanguagesStore,
} from '@renderer/stores/installed-languages.store';
import { SETTINGS_TAB_KEYS, type SettingsTabValue } from '@renderer/stores/app.store';

export interface SettingsAttention {
    libraryUpdate: boolean;
    appUpdate: boolean;
}

export function needsSettingsAttention(attention: SettingsAttention): boolean {
    return Object.values(attention).some(Boolean);
}

export function useSettingsAttention(): SettingsAttention {
    return {
        libraryUpdate: useInstalledLanguagesStore(selectHasLanguageUpdates),
        appUpdate: useAppUpdateStore(selectHasAppUpdate),
    };
}

const TAB_ATTENTION: Partial<Record<SettingsTabValue, keyof SettingsAttention>> = {
    [SETTINGS_TAB_KEYS.languages]: 'libraryUpdate',
    [SETTINGS_TAB_KEYS.update]: 'appUpdate',
};

export function tabNeedsAttention(tab: string, attention: SettingsAttention): boolean {
    const source = TAB_ATTENTION[tab as SettingsTabValue];
    return !!source && attention[source];
}
