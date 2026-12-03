import type { BookChapterSummary } from './books.types';

const SERMON_DATE = /(\d{2})-(\d{2})-?(\d{2})/g;
/** One or two cited sermons could be shared by different Stones by chance. */
const MIN_SHARED_SERMONS = 2;

/** "63-0324" for "63-0324E", "63-03-24" or "(63-0324e)": editions print dates differently. */
export function sermonDatesIn(text: string | null | undefined): string[] {
    return [...(text ?? '').matchAll(SERMON_DATE)].map(([, yy, mm, dd]) => `${yy}-${mm}${dd}`);
}

function fingerprint(chapter: BookChapterSummary): string | null {
    const dates = chapter.sermonDates ?? [];
    return dates.length >= MIN_SHARED_SERMONS ? dates.join(' ') : null;
}

function withFingerprint(chapters: readonly BookChapterSummary[], key: string) {
    return chapters.filter((chapter) => fingerprint(chapter) === key);
}

/**
 * The Stone of another edition that is provably the same: its Reference list cites exactly the
 * same sermons and no other Stone of either edition cites that set. Undefined when unsure.
 */
export function findSameStone(
    stone: BookChapterSummary,
    stoneEdition: readonly BookChapterSummary[],
    otherEdition: readonly BookChapterSummary[],
): BookChapterSummary | undefined {
    const key = fingerprint(stone);
    if (!key || withFingerprint(stoneEdition, key).length !== 1) return undefined;
    const matches = withFingerprint(otherEdition, key);
    return matches.length === 1 ? matches[0] : undefined;
}
