import { useEffect, useRef } from 'react';
import { message } from 'antd';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '@renderer/stores';
import { useTtsStore } from '@renderer/stores/tts.store';
import { describeTtsChoiceWarning } from '@renderer/lib/tts-choice-warning';

const shown = new Set<string>();

/**
 * Says what is wrong with the chosen voice or model as soon as a reading starts, alongside the
 * first segment rather than after it, and once per document so a restart says nothing new.
 */
export function useTtsChoiceWarnings(): void {
    const { t, i18n } = useTranslation();
    const contentLanguage = useAppStore((state) => state.contentLanguage);
    const languageRef = useRef(contentLanguage);
    languageRef.current = contentLanguage;

    useEffect(() => {
        return useTtsStore.subscribe((state, previous) => {
            if (state.status !== 'loading' || previous.status === 'loading') return;
            const { documentKey, settings } = state;
            const language = languageRef.current;
            if (!documentKey || !language || settings?.activeProvider === 'browser') return;

            void window.api.tts
                .getChoiceWarnings(language)
                .then((warnings) => {
                    for (const warning of warnings) {
                        const key = `${documentKey}\n${JSON.stringify(warning)}`;
                        if (shown.has(key)) continue;
                        shown.add(key);
                        message.warning(describeTtsChoiceWarning(t, warning, i18n.language));
                    }
                })
                .catch(() => undefined);
        });
    }, [i18n, t]);
}
