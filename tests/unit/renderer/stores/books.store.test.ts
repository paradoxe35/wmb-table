import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeToBookPackEvents, useBooksStore } from '@renderer/stores/books.store';

type Listener<T> = (payload: T) => void;

let installPack: ReturnType<typeof vi.fn>;
let listeners: Record<string, Listener<never>>;

function emit(channel: string, payload: unknown) {
    (listeners[channel] as Listener<unknown>)(payload);
}

beforeEach(() => {
    listeners = {};
    installPack = vi.fn(async () => undefined);
    const on = (channel: string) => (cb: Listener<never>) => {
        listeners[channel] = cb;
        return () => delete listeners[channel];
    };
    vi.stubGlobal('window', {
        api: {
            books: { installPack },
            on: {
                bookPackDownloadProgress: on('progress'),
                bookPackInstalled: on('installed'),
                bookPackInstallFailed: on('failed'),
            },
        },
    });
    useBooksStore.setState({ packStatus: {}, installedRevision: 0 });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('useBooksStore.installPack', () => {
    it('shows the download, then clears it and asks views to reload once installed', async () => {
        let finish: () => void = () => undefined;
        installPack.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

        const done = useBooksStore.getState().installPack('fr');
        expect(useBooksStore.getState().packStatus.fr).toEqual({
            state: 'downloading',
            percentage: 0,
        });

        finish();
        await done;
        expect(useBooksStore.getState().packStatus.fr).toBeUndefined();
        expect(useBooksStore.getState().installedRevision).toBe(1);
    });

    it('does not start a second download of the same pack (double click)', async () => {
        installPack.mockReturnValue(new Promise(() => undefined));
        void useBooksStore.getState().installPack('fr');
        void useBooksStore.getState().installPack('fr');
        expect(installPack).toHaveBeenCalledTimes(1);
    });

    it('keeps the failure so the user can retry, and retrying starts again', async () => {
        installPack.mockRejectedValueOnce(
            new Error("Error invoking remote method 'books:installPack': offline"),
        );
        await useBooksStore.getState().installPack('af');
        expect(useBooksStore.getState().packStatus.af).toEqual({
            state: 'failed',
            error: 'offline',
        });
        expect(useBooksStore.getState().installedRevision).toBe(0);

        await useBooksStore.getState().installPack('af');
        expect(installPack).toHaveBeenCalledTimes(2);
        expect(useBooksStore.getState().packStatus.af).toBeUndefined();
    });

    it('keeps the failure message pushed by main over the IPC rejection', async () => {
        const unsubscribe = subscribeToBookPackEvents();
        installPack.mockImplementationOnce(async () => {
            emit('failed', { languageCode: 'af', error: 'getaddrinfo EAI_AGAIN github.com' });
            throw new Error('wrapped');
        });
        await useBooksStore.getState().installPack('af');
        expect(useBooksStore.getState().packStatus.af).toEqual({
            state: 'failed',
            error: 'getaddrinfo EAI_AGAIN github.com',
        });
        unsubscribe();
    });
});

describe('subscribeToBookPackEvents', () => {
    it('follows progress, installation and failure pushed by main', () => {
        const unsubscribe = subscribeToBookPackEvents();

        emit('progress', { languageCode: 'en', percentage: 42 });
        expect(useBooksStore.getState().packStatus.en).toEqual({
            state: 'downloading',
            percentage: 42,
        });

        emit('installed', { languageCode: 'en' });
        expect(useBooksStore.getState().packStatus.en).toBeUndefined();
        expect(useBooksStore.getState().installedRevision).toBe(1);

        emit('installed', { languageCode: 'en' });
        expect(useBooksStore.getState().installedRevision).toBe(1);

        emit('failed', { languageCode: 'de', error: 'HTTP 404' });
        emit('progress', { languageCode: 'de', percentage: 10 });
        expect(useBooksStore.getState().packStatus.de).toEqual({
            state: 'failed',
            error: 'HTTP 404',
        });

        unsubscribe();
        expect(Object.keys(listeners)).toEqual([]);
    });
});
