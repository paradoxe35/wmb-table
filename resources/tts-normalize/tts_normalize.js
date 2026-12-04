// The JS side of tts-normalize: loads tts_normalize.wasm (a module without imports) and wraps its
// C ABI (crates/tts-normalize-wasm/src/lib.rs). It runs anywhere WebAssembly does: Node, worker
// threads, Electron, browsers and web workers.

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const LEVELS = [null, "partial", "full"];

/**
 * Loads the module and returns a normalizer. `source` is the .wasm as bytes, a compiled
 * `WebAssembly.Module`, a file path (in Node) or a URL; by default the tts_normalize.wasm next to
 * this file.
 */
export async function init(source = new URL("./tts_normalize.wasm", import.meta.url)) {
  if (typeof source === "string" || source instanceof URL) {
    source = await read(source);
  }
  const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
  return wrap(await WebAssembly.instantiate(module, {}));
}

/** Like `init`, synchronously, from the .wasm bytes or a compiled `WebAssembly.Module`. */
export function initSync(source) {
  const module = source instanceof WebAssembly.Module ? source : new WebAssembly.Module(source);
  return wrap(new WebAssembly.Instance(module, {}));
}

async function read(location) {
  const isNode = typeof process === "object" && Boolean(process.versions?.node);
  if (isNode && (typeof location === "string" || location.protocol === "file:")) {
    const { readFile } = await import("node:fs/promises");
    return readFile(location);
  }
  const response = await fetch(location);
  if (!response.ok) {
    throw new Error(`tts-normalize: cannot load ${location}: HTTP ${response.status}`);
  }
  return response.arrayBuffer();
}

function wrap(instance) {
  const wasm = instance.exports;

  // Copies a string into a buffer that the call taking it frees.
  const pass = (text) => {
    const bytes = encoder.encode(text);
    const ptr = wasm.tts_alloc(bytes.length);
    new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes);
    return [ptr, bytes.length];
  };
  const output = (length) =>
    decoder.decode(new Uint8Array(wasm.memory.buffer, wasm.tts_output(), length));

  const languages = Object.freeze(output(wasm.tts_supported_languages()).split(","));

  return Object.freeze({
    normalize(text, language) {
      const [textPtr, textLength] = pass(String(text));
      const [languagePtr, languageLength] = pass(String(language));
      return output(wasm.tts_normalize(textPtr, textLength, languagePtr, languageLength));
    },
    supportedLanguages() {
      return [...languages];
    },
    supportLevel(language) {
      return LEVELS[wasm.tts_support_level(...pass(String(language)))];
    },
  });
}
