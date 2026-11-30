import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const repoRoot = resolve(import.meta.dirname, '../..');
const GUIDE_DIRS: Record<string, string> = {
    fr: 'docs/guide',
    en: 'docs/en/guide',
    es: 'docs/es/guide',
};
const PLACEHOLDER = /<ScreenshotPlaceholder\s+([\s\S]*?)\/>/g;

function attributes(source: string): Record<string, string> {
    return Object.fromEntries([...source.matchAll(/(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
}

/** Width and height from the PNG header, so the page keeps the image's place while it loads. */
function pngSize(path: string): { width: number; height: number } {
    const header = readFileSync(path).subarray(16, 24);
    return { width: header.readUInt32BE(0), height: header.readUInt32BE(4) };
}

/**
 * Replaces every placeholder of a guide language whose screenshot exists in
 * docs/public/screenshots/<lang>/ with the image; placeholders without one are left as they are.
 */
function apply(lang: string): void {
    const guideDir = join(repoRoot, GUIDE_DIRS[lang] ?? '');
    if (!GUIDE_DIRS[lang]) throw new Error(`Unknown guide language "${lang}"`);
    const imagesDir = join(repoRoot, 'docs/public/screenshots', lang);
    const left: string[] = [];
    let replaced = 0;
    for (const page of readdirSync(guideDir).filter((file) => file.endsWith('.md'))) {
        const path = join(guideDir, page);
        const markdown = readFileSync(path, 'utf8');
        const updated = markdown.replace(PLACEHOLDER, (placeholder, source: string) => {
            const { file, label } = attributes(source);
            const image = join(imagesDir, file);
            if (!existsSync(image)) {
                left.push(`${page}: ${file}`);
                return placeholder;
            }
            replaced++;
            const { width, height } = pngSize(image);
            return `<DocScreenshot src="/screenshots/${lang}/${file}" alt="${label}" width="${width}" height="${height}" />`;
        });
        if (updated !== markdown) writeFileSync(path, updated);
    }
    console.log(`${replaced} placeholders replaced in ${GUIDE_DIRS[lang]}`);
    if (left.length > 0) console.log(`Left without a screenshot:\n  ${left.join('\n  ')}`);
}

const { values } = parseArgs({ options: { lang: { type: 'string', default: 'fr' } } });
apply(values.lang ?? 'fr');
