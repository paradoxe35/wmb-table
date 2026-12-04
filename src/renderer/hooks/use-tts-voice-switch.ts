import { useEffect, useRef } from 'react';
import { useAppStore } from '@renderer/stores';
import { useTtsStore } from '@renderer/stores/tts.store';

/**
 * The automatic voice switch, run when the library language changes; provider and server
 * changes are handled in the settings. A language the saved choice was matched to is left alone,
 * so a restart keeps a choice made by hand. A switch that fails is tried again.
 */
export function useTtsVoiceSwitch(): void {
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const autoSwitchVoice = useTtsStore((s) => s.settings?.autoSwitchVoice);
    const activeProvider = useTtsStore((s) => s.settings?.activeProvider);
    const voiceLanguage = useTtsStore(
        (s) => s.settings && s.settings.providers[s.settings.activeProvider]?.voiceLanguage,
    );
    const setSettings = useTtsStore((s) => s.setSettings);
    const handledLanguageRef = useRef<string | null>(null);

    useEffect(() => {
        if (!contentLanguage || !autoSwitchVoice || !activeProvider) return;
        if (activeProvider === 'browser') return;
        const previousLanguage = handledLanguageRef.current ?? voiceLanguage;
        handledLanguageRef.current = contentLanguage;
        if (previousLanguage === contentLanguage) return;

        let cancelled = false;
        window.api.tts
            .resolveConfigForLanguage(contentLanguage)
            .then((resolved) => {
                if (!cancelled && resolved) setSettings(resolved);
            })
            .catch(() => {
                if (handledLanguageRef.current === contentLanguage) {
                    handledLanguageRef.current = null;
                }
            });
        return () => {
            cancelled = true;
        };
    }, [activeProvider, autoSwitchVoice, contentLanguage, setSettings, voiceLanguage]);
}
