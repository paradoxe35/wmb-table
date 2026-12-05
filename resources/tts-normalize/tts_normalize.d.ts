/** How much of a language the normalizer reads. */
export type SupportLevel = "full" | "partial";

export interface Normalizer {
  /**
   * The text with its numbers, dates, times, amounts and abbreviations as words in `language`, a
   * code matched on its base ("fr", "fr-FR", "FR", "swh"). Text in a language without a
   * normalizer comes back as written.
   */
  normalize(text: string, language: string): string;
  /** The ISO 639-1 codes of the languages with a normalizer, those with full support first. */
  supportedLanguages(): string[];
  /** How much of a language the normalizer reads, or `null` when it leaves its text as written. */
  supportLevel(language: string): SupportLevel | null;
}

/** The .wasm as bytes, a compiled module, a file path (in Node) or a URL. */
export type WasmSource = string | URL | BufferSource | WebAssembly.Module;

/** Loads the module, by default the tts_normalize.wasm next to the loader. */
export function init(source?: WasmSource): Promise<Normalizer>;

/** Loads the module synchronously from its bytes or a compiled module. */
export function initSync(source: BufferSource | WebAssembly.Module): Normalizer;
