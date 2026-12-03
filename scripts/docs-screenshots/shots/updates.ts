import { PushChannels } from '@shared/ipc.types';
import type { UpdaterNotification } from '@shared/types';
import { padClip, type DocsApp } from '../docs-app';
import { openSettingsTab, settingsClip } from './settings';
import type { Shot, ShotContext } from './types';

const NOTICE = `document.querySelector('.ant-notification-notice')`;
const UPDATE_TAB_ALERT = `document.querySelector('.settings-page .ant-alert, .settings-page .ant-progress')`;

/** package.json keeps a placeholder version; releases set the real one when they are tagged. */
const RELEASED_VERSION = '2.2.0';

const DOWNLOAD_SIZE = 98_400_000;
const DOWNLOADED_SHARE = 0.42;

function nextMinorVersion(version: string): string {
    const [major, minor] = version.split('.').map(Number);
    return `${major}.${minor + 1}.0`;
}

/**
 * The unpackaged app never starts the updater, so no update can be found or downloaded. The
 * main process is asked to send the renderer the notification a real update would bring.
 */
async function simulateUpdate(
    app: DocsApp,
    state: Pick<UpdaterNotification, 'type' | 'progress'>,
): Promise<void> {
    const notification: UpdaterNotification = {
        ...state,
        currentVersion: RELEASED_VERSION,
        updateInfo:
            state.type === 'noUpdate'
                ? undefined
                : {
                      version: nextMinorVersion(RELEASED_VERSION),
                      releaseDate: new Date().toISOString(),
                  },
        updaterEnabled: true,
        canAutoUpdate: true,
        requiresElevatedInstall: false,
    };
    await app.evaluateInMainProcess(
        `process.mainModule.require('electron').BrowserWindow.getAllWindows().forEach((window) =>
            window.webContents.send(${JSON.stringify(PushChannels.notifyForNewUpdate)}, ${JSON.stringify(notification)}))`,
    );
}

async function closeNotices(app: DocsApp): Promise<void> {
    await app.evaluate(
        `document.querySelectorAll('.ant-notification-notice-close').forEach((button) => button.click())`,
    );
    await app.waitFor(`!${NOTICE}`, 'the notification to close');
}

function updateTabShot(name: string, state: Parameters<typeof simulateUpdate>[1]): Shot {
    return {
        name,
        async run(ctx) {
            const { app } = ctx;
            await openSettingsTab(app, 'update');
            await simulateUpdate(app, state);
            await app.settle(600);
            await closeNotices(app);
            await app.waitFor(UPDATE_TAB_ALERT, 'the update state');
            await app.settle(400);
            return settingsClip(app);
        },
        cleanup: forgetSimulatedUpdate,
    };
}

function notificationShot(name: string, state: Parameters<typeof simulateUpdate>[1]): Shot {
    return {
        name,
        async run(ctx) {
            const { app } = ctx;
            await simulateUpdate(app, state);
            await app.centerOf(NOTICE, 'the update notification');
            await app.settle(400);
            return padClip(await app.boxOf(NOTICE, 'the update notification'), 24);
        },
        cleanup: forgetSimulatedUpdate,
    };
}

async function forgetSimulatedUpdate(ctx: ShotContext): Promise<void> {
    await ctx.app.reload();
}

export const updateShots: Shot[] = [
    notificationShot('update-available-notification', { type: 'hasUpdate' }),
    notificationShot('update-ready-notification', { type: 'downloaded' }),
    updateTabShot('settings-update-tab', { type: 'hasUpdate' }),
    updateTabShot('settings-update-downloading', {
        type: 'downloading',
        progress: {
            downloadProgress: {
                total: DOWNLOAD_SIZE,
                transferred: DOWNLOAD_SIZE * DOWNLOADED_SHARE,
                delta: 0,
                percent: DOWNLOADED_SHARE * 100,
                bytesPerSecond: 3_400_000,
            },
        },
    }),
    updateTabShot('settings-update-ready', { type: 'downloaded' }),
    updateTabShot('settings-update-up-to-date', { type: 'noUpdate' }),
];
