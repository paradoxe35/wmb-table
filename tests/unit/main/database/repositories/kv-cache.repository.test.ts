import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../test-helpers';
import * as kvRepo from '@main/database/repositories/kv-cache.repository';
import { SimpleCache } from '@main/lib/simple-cache';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('kv-cache.repository', () => {
    beforeEach(() => {
        createTestDb();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('stops returning an expired value but keeps it for the stale fallback', () => {
        kvRepo.set('bible-index', ['lsg'], DAY_MS);
        vi.advanceTimersByTime(DAY_MS + 1);

        expect(kvRepo.get('bible-index')).toBeNull();
        expect(kvRepo.getStale('bible-index')).toEqual(['lsg']);
    });

    it('lets a cache fall back to its expired value when the fetch fails offline', async () => {
        const cache = new SimpleCache<string[]>('bible-index', DAY_MS);
        cache.set(['lsg']);
        vi.advanceTimersByTime(DAY_MS + 1);

        const value = await cache.getOrFetch(() => Promise.reject(new TypeError('fetch failed')));

        expect(value).toEqual(['lsg']);
    });

    it('replaces the expired value once a fetch succeeds', async () => {
        const cache = new SimpleCache<string[]>('bible-index', DAY_MS);
        cache.set(['lsg']);
        vi.advanceTimersByTime(DAY_MS + 1);

        expect(await cache.getOrFetch(async () => ['lsg', 'darby'])).toEqual(['lsg', 'darby']);
        expect(cache.get()).toEqual(['lsg', 'darby']);
    });
});
