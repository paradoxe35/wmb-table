import type { AiCustomProviderConfig } from './ai.types';

export type BaseUrlProblem = 'empty' | 'invalid' | 'scheme' | 'extra';

export type BaseUrlCheck = { ok: true; url: string } | { ok: false; problem: BaseUrlProblem };

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0']);

/**
 * Trims a provider base URL, drops trailing slashes and checks it is an http(s) URL.
 * `defaultPath` is appended when the URL has no path (Ollama serves its OpenAI API under `/v1`).
 */
export function normalizeBaseUrl(
    raw: string | undefined,
    options: { defaultPath?: string } = {},
): BaseUrlCheck {
    const input = (raw ?? '').trim();
    if (!input) return { ok: false, problem: 'empty' };
    if (!HAS_SCHEME.test(input)) return { ok: false, problem: 'scheme' };
    const trimmed = input.replace(/\/+$/, '');

    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return { ok: false, problem: 'invalid' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, problem: 'scheme' };
    }
    if (!parsed.hostname) return { ok: false, problem: 'invalid' };

    const hasPath = parsed.pathname !== '/';
    const url = !hasPath && options.defaultPath ? `${trimmed}${options.defaultPath}` : trimmed;
    return { ok: true, url };
}

export function normalizeApiKey(raw: string | undefined): string | undefined {
    const trimmed = raw?.trim();
    return trimmed ? trimmed : undefined;
}

export function isLocalBaseUrl(url: string | undefined): boolean {
    const check = normalizeBaseUrl(url);
    if (!check.ok) return false;
    return LOCAL_HOSTNAMES.has(new URL(check.url).hostname);
}

const PRIVATE_IPV4 = [
    /^127\./,
    /^10\./,
    /^192\.168\./,
    /^172\.(1[6-9]|2\d|3[01])\./,
    /^169\.254\./,
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
    /^0\.0\.0\.0$/,
];
const IPV4_MAPPED = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/;

function mappedIpv4(host: string): string | undefined {
    const match = IPV4_MAPPED.exec(host);
    if (!match) return undefined;
    const [high, low] = [parseInt(match[1], 16), parseInt(match[2], 16)];
    return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
}
const PRIVATE_IPV6 = [/^::1$/, /^f[cd][0-9a-f]{2}:/, /^fe[89ab][0-9a-f]:/];
const LOCAL_NAME_SUFFIXES = ['.localhost', '.local', '.lan', '.home.arpa', '.internal'];

function isLocalNetworkHost(hostname: string): boolean {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || LOCAL_NAME_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
        return true;
    }
    const address = mappedIpv4(host) ?? host;
    if (address.includes(':')) return PRIVATE_IPV6.some((range) => range.test(address));
    if (/^[\d.]+$/.test(address)) return PRIVATE_IPV4.some((range) => range.test(address));
    return !host.includes('.');
}

/** On this computer or the local network: loopback, private ranges and LAN host names. */
export function isLocalNetworkBaseUrl(url: string | undefined): boolean {
    const check = normalizeBaseUrl(url);
    if (!check.ok) return false;
    return isLocalNetworkHost(new URL(check.url).hostname);
}

/** Trims every field and normalizes the base URL; throws when the base URL is not usable. */
export function normalizeCustomProvider(provider: AiCustomProviderConfig): AiCustomProviderConfig {
    const baseUrl = normalizeBaseUrl(provider.baseUrl);
    if (!baseUrl.ok) {
        throw new Error(
            `Invalid base URL for custom provider "${provider.name}" (${baseUrl.problem}).`,
        );
    }
    return {
        ...provider,
        name: provider.name.trim(),
        baseUrl: baseUrl.url,
        apiKey: normalizeApiKey(provider.apiKey),
        defaultModel: provider.defaultModel.trim(),
        model: provider.model?.trim() || undefined,
    };
}
