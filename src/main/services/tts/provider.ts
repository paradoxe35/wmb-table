import type {
    TtsProviderType,
    TtsProviderInfo,
    TtsProviderSettings,
    TtsSynthesizeRequest,
    TtsSynthesizeResult,
    TtsModelInfo,
    TtsModelDownloadProgress,
    TtsCompatibilityResult,
    TtsVoiceCloneRequest,
    TtsVoiceCloneResult,
    TtsVoice,
} from '@shared/tts.types';

export type TtsProviderDownloadProgress = Pick<TtsModelDownloadProgress, 'percentage' | 'phase'>;

export interface TtsProvider {
    readonly type: TtsProviderType;
    getInfo(): Promise<TtsProviderInfo>;
    checkCompatibility(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Promise<TtsCompatibilityResult>;
    synthesize(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult>;
    trimSilence(result: TtsSynthesizeResult): Promise<TtsSynthesizeResult>;
    previewVoice(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult>;
    downloadModel?(
        onProgress: (progress: TtsProviderDownloadProgress) => void,
        modelName?: string,
    ): Promise<void>;
    isModelReady?(): Promise<boolean>;
    getAvailableModels?(): TtsModelInfo[];
    deleteModel?(modelName: string): Promise<void>;
    /**
     * Return config fields to update for language compatibility, or null if already correct / not
     * applicable. Throws when the voices cannot be looked up.
     */
    resolveConfigForLanguage?(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Partial<TtsProviderSettings> | null | Promise<Partial<TtsProviderSettings> | null>;
    /** The model part of the cache key, when the saved model alone does not say what is heard. */
    cacheModelKey?(cfg?: TtsProviderSettings, language?: string): Promise<string>;
    /** Part of every cache key: changes whenever the same text would now sound different. */
    audioPipelineVersion?(): string;
    /** The voice a synthesis with this voice would really use, when the provider may replace it. */
    effectiveVoiceId?(voiceId: string | undefined, language: string): Promise<string | undefined>;
    // Voice cloning (optional — providers set supportsVoiceCloning: true)
    cloneVoice?(request: TtsVoiceCloneRequest): Promise<TtsVoiceCloneResult>;
    listClonedVoices?(): Promise<TtsVoice[]>;
    deleteClonedVoice?(voiceId: string): Promise<void>;
    setConfig(settings: TtsProviderSettings): void;
    dispose(): void;
}
