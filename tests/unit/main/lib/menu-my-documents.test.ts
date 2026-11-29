import { describe, expect, it, vi } from 'vitest';
import en from '@shared/i18n/locales/en';
import es from '@shared/i18n/locales/es';
import fr from '@shared/i18n/locales/fr';
import pt from '@shared/i18n/locales/pt';
import sw from '@shared/i18n/locales/sw';

const buildFromTemplate = vi.fn((template: unknown) => template);
const sendToRenderer = vi.fn();
let locale: Record<string, string> = fr;

vi.mock('electron', () => ({
    Menu: { buildFromTemplate, setApplicationMenu: vi.fn() },
    shell: { openExternal: vi.fn() },
    app: { getVersion: () => '0.0.0', getName: () => 'test', quit: vi.fn() },
    dialog: { showMessageBox: vi.fn() },
}));
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: false } }));
vi.mock('@main/ipc/ipc-bridge', () => ({ sendToRenderer }));
vi.mock('@main/lib/i18n', () => ({ default: { t: (key: string) => locale[key] ?? key } }));

const { default: MenuBuilder } = await import('@main/lib/menu');
const { PushChannels } = await import('@shared/ipc.types');

type MenuItem = { label?: string; accelerator?: string; click?: () => void; submenu?: MenuItem[] };

function fileMenuFirstItem(): MenuItem {
    const window = {
        webContents: { on: vi.fn() },
        isFullScreen: () => false,
    };
    new MenuBuilder(window as unknown as Electron.BrowserWindow).buildMenu();
    const template = buildFromTemplate.mock.lastCall?.[0] as MenuItem[];
    return template[0].submenu![0];
}

describe('the "Mes documents" menu item', () => {
    it.each([
        ['fr', fr, 'Mes documents'],
        ['en', en, 'My documents'],
        ['es', es, 'Mis documentos'],
        ['pt', pt, 'Meus documentos'],
        ['sw', sw, 'Nyaraka zangu'],
    ])('is named for the custom documents in %s', (_language, translations, label) => {
        locale = translations;
        expect(fileMenuFirstItem().label).toBe(label);
    });

    it('still opens the documents window with Ctrl+N', () => {
        locale = fr;
        const item = fileMenuFirstItem();
        expect(item.accelerator).toBe(process.platform === 'darwin' ? 'Command+N' : 'Ctrl+N');
        item.click?.();
        expect(sendToRenderer).toHaveBeenCalledWith(
            expect.anything(),
            PushChannels.openModalDocumentFromMain,
        );
    });

    it('leaves no unused "Documents" key behind', () => {
        for (const translations of [en, es, pt, sw, fr]) {
            expect(translations).not.toHaveProperty('Documents');
        }
    });
});
