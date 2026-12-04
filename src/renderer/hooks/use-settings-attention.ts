import { selectHasAppUpdate, useAppUpdateStore } from '@renderer/stores/app-update.store';
import {
    selectHasLanguageUpdates,
    useInstalledLanguagesStore,
} from '@renderer/stores/installed-languages.store';

/** Each thing in Settings that waits for the user; a new source is one more field. */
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
