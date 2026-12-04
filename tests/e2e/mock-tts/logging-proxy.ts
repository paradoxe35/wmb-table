import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Forwards the app's requests to a real voice server and keeps what each one asked for, so a
 * live run can check the voice and model really sent.
 */

export interface LoggedRequest {
    method: string;
    path: string;
    status: number;
    body?: { model?: string; voice?: unknown; input?: string };
    audioHash?: string;
}

export async function startLoggingProxy(
    target: string,
): Promise<{ server: Server; url: string; log: LoggedRequest[] }> {
    const log: LoggedRequest[] = [];
    const targetUrl = new URL(target);
    const server = createServer(async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = Buffer.concat(chunks);
        const path = (req.url ?? '/').replace(/^\/v1/, '');
        const headers = Object.fromEntries(
            Object.entries(req.headers).filter(
                ([name]) => !['host', 'connection', 'content-length'].includes(name),
            ),
        ) as Record<string, string>;
        const response = await fetch(`${targetUrl.href.replace(/\/$/, '')}${path}`, {
            method: req.method,
            headers,
            body: body.length > 0 ? body : undefined,
        });
        const answer = Buffer.from(await response.arrayBuffer());
        const isSpeech = path.startsWith('/audio/speech');
        log.push({
            method: req.method ?? 'GET',
            path,
            status: response.status,
            ...(isSpeech ? { body: JSON.parse(body.toString()) } : {}),
            ...(isSpeech && response.ok
                ? { audioHash: createHash('sha1').update(answer).digest('hex').slice(0, 12) }
                : {}),
        });
        res.writeHead(response.status, {
            'content-type': response.headers.get('content-type') ?? 'application/octet-stream',
        });
        res.end(answer);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    return { server, url: `http://127.0.0.1:${port}/v1`, log };
}
