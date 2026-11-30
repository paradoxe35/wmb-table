import type { StudyContent } from '../content/types';
import type { Clip, DocsApp } from '../docs-app';
import type { SeedResult } from '../seed';

export interface ShotContext {
    app: DocsApp;
    content: StudyContent;
    /** Null only for the screenshots taken before the profile is prepared. */
    seed: SeedResult | null;
    mockBaseUrl: string;
}

export interface ShotImages {
    images: Buffer[];
    /** Captures cut tight out of white text get a white margin back (default true). */
    whiteMargin?: boolean;
}

export interface Shot {
    /** The placeholder's file name without the language prefix and extension. */
    name: string;
    /** Taken on the fresh profile, before the library is installed. */
    beforeSetup?: boolean;
    /**
     * Brings the app to the state to capture. Returns the area to keep, nothing for the whole
     * window, or several captures to show one above the other.
     */
    run(ctx: ShotContext): Promise<Clip | ShotImages | void>;
    /** Leaves the app as the next screenshot expects it (menus closed, settings restored). */
    cleanup?(ctx: ShotContext): Promise<void>;
}
