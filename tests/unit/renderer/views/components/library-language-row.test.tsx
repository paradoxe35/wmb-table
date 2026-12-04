// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import LanguageRow, {
    type LanguageItem,
} from '@renderer/views/components/modals/library-language-row';

const french: LanguageItem = {
    code: 'fr',
    language: 'Français',
    enLanguage: 'French',
    installed: true,
    updateAvailable: false,
    sermonsCount: 1206,
    sizeOnDisk: 210_200_000,
    filesize: 0,
};

function renderRow(
    lang: Partial<LanguageItem> = {},
    props: { isActive?: boolean; isDownloading?: boolean } = {},
) {
    const handlers = { onSelect: vi.fn(), onInstall: vi.fn(), onDelete: vi.fn() };
    const view = render(
        <LanguageRow
            lang={{ ...french, ...lang }}
            isActive={props.isActive ?? false}
            isDownloading={props.isDownloading ?? false}
            downloadPercent={40}
            {...handlers}
        />,
    );
    return { ...view, ...handlers };
}

const row = () => document.querySelector('.library-language-row') as HTMLElement;
const name = () => document.querySelector('.library-language-row__name')?.textContent;
const details = () => document.querySelector('.library-language-row__details')?.textContent;
const activeMarker = () => document.querySelector('.library-language-row__active');

beforeEach(async () => {
    await i18n.changeLanguage('en');
});

afterEach(cleanup);

describe('library language row', () => {
    it('keeps the title line to the name alone, with the update on the details line', () => {
        renderRow({ updateAvailable: true });
        expect(name()).toBe('Français (French)');
        expect(details()).toMatch(/^1206 sermons — .+ · Update available$/);
        expect(activeMarker()).toBeNull();
        expect(row().querySelector('.ant-tag')).toBeNull();
        expect(row().querySelector('.anticon-check-circle')).toBeNull();
    });

    it('marks the active language once, with quiet text and no tag', () => {
        renderRow({ updateAvailable: true }, { isActive: true });
        expect(activeMarker()?.textContent).toBe('Active');
        expect(row().querySelectorAll('.ant-tag')).toHaveLength(0);
    });

    it('shows only the count and size when there is no update', () => {
        renderRow();
        expect(details()).not.toContain('Update available');
        expect(row().querySelector('.anticon-delete')).not.toBeNull();
    });

    it('names the language once when its native and English names match', () => {
        renderRow({ language: 'English', enLanguage: 'English' });
        expect(name()).toBe('English');
    });

    it('updates an installed language from its button without selecting the row', () => {
        const { onInstall, onSelect, getByRole } = renderRow({ updateAvailable: true });
        fireEvent.click(getByRole('button', { name: /Update/ }));
        expect(onInstall).toHaveBeenCalledOnce();
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('selects an installed, non-active language when the row is clicked', () => {
        const { onSelect } = renderRow();
        fireEvent.click(row());
        expect(onSelect).toHaveBeenCalledOnce();
    });

    it('does not select the active language again', () => {
        const { onSelect } = renderRow({}, { isActive: true });
        fireEvent.click(row());
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('deletes an installed language only after the red Delete is confirmed', async () => {
        const { onDelete, onSelect, getByRole } = renderRow();
        const deleteButton = getByRole('button', { name: /Delete/ });
        expect(deleteButton.classList.contains('ant-btn-dangerous')).toBe(true);
        expect(deleteButton.classList.contains('ant-btn-variant-text')).toBe(true);

        fireEvent.click(deleteButton);
        expect(onDelete).not.toHaveBeenCalled();
        const confirm = await waitFor(() => {
            const button = document.querySelector<HTMLButtonElement>(
                '.ant-popconfirm .ant-btn-dangerous',
            );
            expect(button).not.toBeNull();
            return button as HTMLButtonElement;
        });
        expect(screen.getByText('Delete this language?')).toBeTruthy();
        fireEvent.click(confirm);

        expect(onDelete).toHaveBeenCalledOnce();
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('offers a download with the pack size for a language not installed', () => {
        const { onInstall, getByRole } = renderRow({
            installed: false,
            sizeOnDisk: 0,
            filesize: 42_600_000,
        });
        expect(details()).toMatch(/^1206 sermons — .+MB$/);
        fireEvent.click(getByRole('button', { name: /Download/ }));
        expect(onInstall).toHaveBeenCalledOnce();
    });

    it('shows the progress instead of a button while downloading', () => {
        renderRow({ updateAvailable: true }, { isDownloading: true });
        expect(row().querySelector('.ant-progress')).not.toBeNull();
        expect(row().querySelector('button')).toBeNull();
    });

    it('reads the status in the French UI', async () => {
        await i18n.changeLanguage('fr');
        renderRow({ updateAvailable: true }, { isActive: true });
        expect(activeMarker()?.textContent).toBe('Actif');
        expect(details()).toContain(' · Mise à jour disponible');
    });
});
