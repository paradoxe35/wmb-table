import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { ResolvedTheme } from '@shared/theme';
import { startMockLlmServer } from '../../tests/e2e/mock-llm/server';
import { chatScenarios } from './chat-scenarios';
import { contentFor, LANGUAGES } from './content/index';
import { DocsApp } from './docs-app';
import { optimizePng, stackImages } from './optimize';
import { prepareProfile } from './prepare';
import { shots } from './shots/index';
import type { Shot, ShotContext } from './shots/types';

const repoRoot = resolve(import.meta.dirname, '../..');

const USAGE = `Usage: xvfb-run -a node --import ./scripts/ts-aliases.mjs scripts/docs-screenshots/run.ts [options]
  --lang <code>     page language: ${LANGUAGES.join(', ')} (default fr)
  --only <names>    only these screenshots, by file name without the language prefix
                    (repeat or comma-separate, e.g. --only notes-list-page,history-page)
  --out <dir>       output folder (default docs/public/screenshots/<lang>)
  --theme <theme>   light or dark (default light)
  --raw             keep the PNG as captured, without palette compression
  --list            list the screenshot names and exit`;

interface Options {
    lang: string;
    only: string[];
    outDir: string;
    raw: boolean;
    theme: ResolvedTheme;
}

const THEMES: readonly ResolvedTheme[] = ['light', 'dark'];

function parseOptions(): Options | null {
    const { values } = parseArgs({
        args: process.argv.slice(2).filter((arg) => arg !== '--'),
        options: {
            lang: { type: 'string', default: 'fr' },
            only: { type: 'string', multiple: true },
            out: { type: 'string' },
            theme: { type: 'string', default: 'light' },
            raw: { type: 'boolean', default: false },
            list: { type: 'boolean', default: false },
            help: { type: 'boolean', default: false },
        },
    });
    if (values.help) {
        console.log(USAGE);
        return null;
    }
    if (values.list) {
        console.log(shots.map((shot) => shot.name).join('\n'));
        return null;
    }
    const only = (values.only ?? []).flatMap((value) => value.split(',')).filter(Boolean);
    const unknown = only.filter((name) => !shots.some((shot) => shot.name === name));
    if (unknown.length > 0) throw new Error(`Unknown screenshot(s): ${unknown.join(', ')}`);
    const theme = THEMES.find((candidate) => candidate === values.theme);
    if (!theme) throw new Error(`Unknown theme: ${values.theme}`);
    const lang = values.lang ?? 'fr';
    return {
        lang,
        only,
        outDir: resolve(values.out ?? join(repoRoot, 'docs/public/screenshots', lang)),
        raw: values.raw ?? false,
        theme,
    };
}

async function run(options: Options): Promise<number> {
    const content = contentFor(options.lang);
    const selected = shots.filter(
        (shot) => options.only.length === 0 || options.only.includes(shot.name),
    );
    mkdirSync(options.outDir, { recursive: true });
    const server = await startMockLlmServer({ scenarios: chatScenarios(content) });
    const app = new DocsApp({
        repoRoot,
        lang: options.lang,
        cacheDir: join(repoRoot, 'tmp/e2e-cache'),
        booksPackDir: join(repoRoot, 'tmp/books-packs'),
    });
    const stopAll = async () => {
        await app.stop();
        await server.close();
    };
    process.once('SIGINT', () => void stopAll().then(() => process.exit(130)));

    const failures: string[] = [];
    try {
        await app.start();
        const firstStart = selected.filter((shot) => shot.beforeSetup);
        const ctx: ShotContext = { app, content, seed: null, mockBaseUrl: server.baseUrl };
        for (const shot of firstStart) await takeShot(shot, ctx, options, failures);
        ctx.seed = await prepareProfile(app, content, server.baseUrl, options.theme);
        for (const shot of selected.filter((s) => !s.beforeSetup)) {
            await takeShot(shot, ctx, options, failures);
        }
    } finally {
        await stopAll();
    }
    console.log(
        `\n${selected.length - failures.length}/${selected.length} screenshots written to ${options.outDir}`,
    );
    for (const failure of failures) console.log(`FAILED ${failure}`);
    return failures.length === 0 ? 0 : 1;
}

const SHOT_TIMEOUT_MS = 240_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} took more than ${ms / 1000} s`)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function takeShot(
    shot: Shot,
    ctx: ShotContext,
    options: Options,
    failures: string[],
): Promise<void> {
    const file = `${options.lang}-${shot.name}.png`;
    process.stdout.write(`${file}... `);
    try {
        const result = await withTimeout(shot.run(ctx), SHOT_TIMEOUT_MS, shot.name);
        const png =
            result && 'images' in result
                ? await stackImages(result.images, repoRoot, result.whiteMargin ?? true)
                : await ctx.app.screenshot(result ?? undefined);
        const output = options.raw ? png : await optimizePng(png, repoRoot);
        writeFileSync(join(options.outDir, file), output);
        console.log(`${Math.round(output.length / 1024)} KB`);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.log(`failed: ${message}`);
        failures.push(`${file}: ${message}`);
        await ctx.app.pressEscape().catch(() => undefined);
    } finally {
        await shot.cleanup?.(ctx).catch(() => undefined);
    }
}

const options = parseOptions();
if (options) {
    run(options)
        .then((code) => process.exit(code))
        .catch((error: unknown) => {
            console.error(error);
            process.exit(1);
        });
}
