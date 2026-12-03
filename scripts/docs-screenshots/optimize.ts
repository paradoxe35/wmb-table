import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export const TOOLS_DIR = 'tmp/docs-screenshot-tools';

interface SharpImage {
    png(options?: Record<string, unknown>): SharpImage;
    composite(layers: { input: Buffer; top: number; left: number }[]): SharpImage;
    extend(options: Record<string, unknown>): SharpImage;
    metadata(): Promise<{ width?: number; height?: number }>;
    toBuffer(): Promise<Buffer>;
}

interface Sharp {
    (input: Buffer | { create: Record<string, unknown> }): SharpImage;
}

let sharp: Sharp | null = null;

/**
 * sharp is not a dependency of the app; it is installed under tmp/ only for this tool
 * (see the README next to this file).
 */
function loadSharp(repoRoot: string): Sharp {
    if (sharp) return sharp;
    const dir = join(repoRoot, TOOLS_DIR);
    if (!existsSync(join(dir, 'node_modules/sharp'))) {
        throw new Error(
            `sharp is missing. Run: npm install --prefix ${TOOLS_DIR} --no-save sharp@0.35.4 dejavu-fonts-ttf@2.37.3 (or pass --raw)`,
        );
    }
    sharp = createRequire(join(dir, 'package.json'))('sharp') as Sharp;
    return sharp;
}

/** A palette PNG keeps interface screenshots sharp at a quarter of the size. */
export async function optimizePng(png: Buffer, repoRoot: string): Promise<Buffer> {
    return loadSharp(repoRoot)(png)
        .png({ palette: true, quality: 90, effort: 10, compressionLevel: 9 })
        .toBuffer();
}

const STACK_GAP = 16;
const PIECE_MARGIN = 12;

/**
 * Puts several captures one above the other as one picture, separated by a grey band and,
 * for captures cut out of a white page, given back a white margin.
 */
export async function stackImages(
    pieces: Buffer[],
    repoRoot: string,
    whiteMargin = true,
): Promise<Buffer> {
    const sharpFn = loadSharp(repoRoot);
    const white = { r: 255, g: 255, b: 255 };
    const images = await Promise.all(
        pieces.map((piece) =>
            sharpFn(piece)
                .extend({
                    top: whiteMargin ? PIECE_MARGIN : 0,
                    bottom: whiteMargin ? PIECE_MARGIN : 0,
                    background: white,
                })
                .png()
                .toBuffer(),
        ),
    );
    const sizes = await Promise.all(images.map((image) => sharpFn(image).metadata()));
    const width = Math.max(...sizes.map((size) => size.width ?? 0));
    const height =
        sizes.reduce((sum, size) => sum + (size.height ?? 0), 0) + STACK_GAP * (images.length - 1);
    let top = 0;
    const layers = images.map((input, index) => {
        const layer = { input, top, left: 0 };
        top += (sizes[index].height ?? 0) + STACK_GAP;
        return layer;
    });
    return sharpFn({
        create: { width, height, channels: 3, background: { r: 229, g: 231, b: 235 } },
    })
        .composite(layers)
        .png()
        .toBuffer();
}
