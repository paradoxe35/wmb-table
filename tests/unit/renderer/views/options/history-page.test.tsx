// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import { useAppStore } from '@renderer/stores';
import History from '@renderer/views/options/history';
import type { DocumentIdentity, HistoryData, HistoryDataItem } from '@shared/types';

const DECEMBER_2_2026 = new Date(2026, 11, 2).getTime();
const createdAt = new Date(2026, 11, 2, 11, 53);

const identities: Record<string, DocumentIdentity> = {
    sermon: { documentType: 'sermon', sermonId: '63-0825M', translationId: 3, languageCode: 'fr' },
    bible: {
        documentType: 'bible',
        bibleBook: '62N',
        bibleChapter: '5',
        bibleVersionAbbreviation: 'LSG',
    },
    book: { documentType: 'book', bookId: 1, bookChapter: 3, bookLanguageCode: 'fr' },
    custom: { documentType: 'custom', customDocumentId: 'c1' },
    future: { documentType: 'magazine', magazineId: 'm-7' } as unknown as DocumentIdentity,
};

function historyItem(key: string): HistoryDataItem {
    return {
        id: key,
        historyId: 'h1',
        date: 'mercredi 2 décembre 2026',
        time: '11:53',
        documentTitle: `Lecture ${key}`,
        documentIdentity: identities[key],
        createdAt,
        updatedAt: createdAt,
    };
}

function day(milliseconds: number, storedLabel: string): HistoryData {
    return { id: 'h1', date: storedLabel, milliseconds, createdAt, updatedAt: createdAt };
}

function stubHistory(history: HistoryData): void {
    vi.stubGlobal('api', {
        app: {
            getHistory: vi.fn(async () => [history]),
            getHistoryItems: vi.fn(async () => Object.keys(identities).map(historyItem)),
        },
    });
}

beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 2, 12) });
});

afterAll(() => {
    vi.useRealTimers();
});

beforeEach(async () => {
    await i18n.changeLanguage('fr');
    useAppStore.setState({ contentLanguage: 'fr' });
    stubHistory(day(DECEMBER_2_2026, 'mercredi 2 décembre 2026'));
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('History timeline icons', () => {
    it('puts the icon of every document type in the same round dot', async () => {
        const { container } = render(<History />);
        await screen.findByText('Lecture book');

        const icons = [...container.querySelectorAll('.ant-timeline-item-icon')];
        expect(icons).toHaveLength(Object.keys(identities).length);
        for (const icon of icons) {
            const dot = icon.querySelector(':scope .history-item__dot');
            expect(dot).not.toBeNull();
            expect(dot?.querySelectorAll('.anticon')).toHaveLength(1);
        }
        const iconNames = icons.map((icon) =>
            icon.querySelector('.anticon')?.getAttribute('aria-label'),
        );
        expect(iconNames).toEqual(['history', 'book', 'read', 'file-text', 'file-unknown']);
    });
});

describe('History day label', () => {
    it('writes a French day without capitals inside words', async () => {
        render(<History />);

        expect(await screen.findByText("Aujourd'hui")).toBeTruthy();
        expect(screen.getByText('Mercredi 2 décembre 2026')).toBeTruthy();
    });

    it.each([
        ['en', 'Today', 'Wednesday, December 2, 2026'],
        ['es', 'Hoy', 'Miércoles, 2 de diciembre de 2026'],
        ['pt', 'Hoje', 'Quarta-feira, 2 de dezembro de 2026'],
    ])('writes the day in the %s interface language', async (language, today, label) => {
        await i18n.changeLanguage(language);
        render(<History />);

        expect(await screen.findByText(today)).toBeTruthy();
        expect(screen.getByText(label)).toBeTruthy();
    });

    it('writes a Swahili day with its own capitals', async () => {
        await i18n.changeLanguage('sw');
        render(<History />);

        expect(await screen.findByText('Leo')).toBeTruthy();
        expect(screen.getByText(/^Jumatano.*Desemba.*2026$/)).toBeTruthy();
    });

    it('names an earlier day by its date alone, with accented month names intact', async () => {
        stubHistory(day(new Date(2026, 1, 4).getTime(), 'mercredi 4 février 2026'));
        render(<History />);

        expect(await screen.findByText('Mercredi 4 février 2026')).toBeTruthy();
        expect(screen.queryByText("Aujourd'hui")).toBeNull();
    });

    it('fixes days recorded under another locale, using the day itself', async () => {
        stubHistory(day(new Date(2026, 7, 15).getTime(), 'sábado, 15 de agosto de 2026'));
        render(<History />);

        expect(await screen.findByText('Samedi 15 août 2026')).toBeTruthy();
    });
});
