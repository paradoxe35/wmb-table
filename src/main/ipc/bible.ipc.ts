import { BrowserWindow } from 'electron';
import { BibleChannels, PushChannels } from '@shared/ipc.types';
import { registerHandler, sendToRenderer } from './ipc-bridge';
import * as bibleRepo from '@main/database/repositories/bible.repository';
import * as bibleService from '@main/services/bible.service';
import * as configRepo from '@main/database/repositories/config.repository';
import { refreshBibleDrizzle, switchBibleLanguage } from '@main/database/index';
import type { BibleVersionInfo } from '@shared/types';

function toBibleVersionInfo(v: bibleService.BibleVersion): BibleVersionInfo {
    return {
        langCode: v.langCode,
        abbreviation: v.abbreviation,
        name: v.name,
        available: bibleService.isBibleAvailable(v),
    };
}

export function registerBibleHandlers(): void {
    registerHandler(BibleChannels.getIndexes, async (_event, bibleVersionAbbreviation) => {
        return bibleRepo.getIndexes(bibleVersionAbbreviation);
    });

    registerHandler(BibleChannels.getBooks, async (_event, request) => {
        return bibleRepo.getBooks(request);
    });

    registerHandler(BibleChannels.search, async (_event, query, pageNumber, testament, mode) => {
        return bibleRepo.search(query, pageNumber, testament, mode);
    });

    registerHandler(BibleChannels.getVersions, async () => {
        const langCode = configRepo.getContentLanguage();
        if (!langCode) return [];
        return bibleService.getBibleVersionsForResolvedLanguage(langCode).map(toBibleVersionInfo);
    });

    registerHandler(BibleChannels.getAllVersions, async () => {
        return bibleService.getAllBibleVersions().map(toBibleVersionInfo);
    });

    registerHandler(BibleChannels.getActiveVersion, async () => {
        const version = bibleService.getActiveVersion();
        if (!version) return null;
        return toBibleVersionInfo(version);
    });

    registerHandler(BibleChannels.switchVersion, async (_event, abbreviation) => {
        const version = bibleService.switchBibleVersion(abbreviation);
        refreshBibleDrizzle();
        configRepo.setActiveBibleVersionAbbreviation(version?.abbreviation ?? null);
    });

    registerHandler(BibleChannels.refreshIndex, async () => {
        const versions = await bibleService.refreshRemoteIndex();
        const langCode = configRepo.getContentLanguage();
        if (langCode && !bibleService.getActiveVersion()) {
            switchBibleLanguage(langCode);
        }
        return versions.map(toBibleVersionInfo);
    });

    registerHandler(BibleChannels.claimFirstDownload, async () => {
        const langCode = configRepo.getContentLanguage();
        if (!langCode) return null;
        const version = bibleService.getFirstBibleToDownload(
            langCode,
            configRepo.getActiveBibleVersionAbbreviation(),
        );
        if (!version) return null;
        configRepo.setActiveBibleVersionAbbreviation(version.abbreviation);
        return version.abbreviation;
    });

    registerHandler(BibleChannels.downloadVersion, async (event, abbreviation) => {
        const win = BrowserWindow.fromWebContents(event.sender);

        try {
            await bibleService.downloadBibleVersion(abbreviation, (percentage) => {
                if (win && !win.isDestroyed()) {
                    sendToRenderer(win, PushChannels.bibleDownloadProgress, {
                        abbreviation,
                        percentage,
                    });
                }
            });

            const versionToActivate = bibleService.getBibleVersionToAutoActivateAfterDownload(
                configRepo.getContentLanguage(),
                abbreviation,
            );
            if (versionToActivate) {
                const activeVersion = bibleService.switchBibleVersion(
                    versionToActivate.abbreviation,
                );
                refreshBibleDrizzle();
                configRepo.setActiveBibleVersionAbbreviation(activeVersion?.abbreviation ?? null);
            }

            if (win && !win.isDestroyed()) {
                sendToRenderer(win, PushChannels.bibleDownloaded, { abbreviation });
            }
        } catch (error) {
            if (win && !win.isDestroyed()) {
                sendToRenderer(win, PushChannels.bibleDownloadFailed, {
                    abbreviation,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
            throw error;
        }
    });
}
