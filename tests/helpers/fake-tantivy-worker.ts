import { EventEmitter } from 'node:events';
import { closeAllIndexes } from '@main/services/tantivy-worker/shared';
import { workerMethods } from '@main/services/tantivy.worker';

/**
 * Stands in for `worker_threads.Worker`: runs the real worker methods in this thread, so the
 * service's queueing and residency logic is tested against real Tantivy reads.
 */
export class FakeTantivyWorker extends EventEmitter {
    static instances = 0;
    private terminated = false;

    constructor() {
        super();
        FakeTantivyWorker.instances++;
    }

    postMessage(message: { id: number; method: string; args: unknown[] }): void {
        queueMicrotask(() => {
            if (this.terminated) return;
            try {
                const fn = workerMethods[message.method];
                if (!fn) throw new Error(`Unknown worker method: ${message.method}`);
                const result = fn(...(message.args as never[]));
                this.emit('message', { id: message.id, result });
            } catch (error) {
                this.emit('message', {
                    id: message.id,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        });
    }

    /** A real worker's memory goes away with it and it runs nothing more: the in-thread cache is cleared and queued calls are dropped. */
    async terminate(): Promise<number> {
        this.terminated = true;
        closeAllIndexes();
        return 0;
    }
}
