import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpenAiServerCatalog } from '@shared/openai-tts-server';

export type ServerCatalogStatus = 'loading' | 'ready' | 'error';

export interface ServerCatalogState {
    status: ServerCatalogStatus;
    catalog: OpenAiServerCatalog;
    error?: unknown;
}

const EMPTY_CATALOG: OpenAiServerCatalog = { models: [], voices: [] };

/** Asks the server for its models and voices whenever its address or key changes. */
export function useOpenAiServerCatalog(baseUrl: string, apiKey: string | undefined) {
    const [state, setState] = useState<ServerCatalogState>({
        status: 'loading',
        catalog: EMPTY_CATALOG,
    });
    const latestRequestRef = useRef(0);

    const refresh = useCallback(async () => {
        const request = ++latestRequestRef.current;
        setState((current) => ({ ...current, status: 'loading', error: undefined }));
        try {
            const catalog = await window.api.tts.listOpenAiServerCatalog({
                kind: 'custom',
                baseUrl,
                serverApiKey: apiKey,
            });
            if (request === latestRequestRef.current) setState({ status: 'ready', catalog });
        } catch (error) {
            if (request === latestRequestRef.current) {
                setState({ status: 'error', catalog: EMPTY_CATALOG, error });
            }
        }
    }, [baseUrl, apiKey]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    return { ...state, refresh };
}
