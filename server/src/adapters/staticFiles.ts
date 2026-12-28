import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

export async function createStaticHandler(directory: string) {
  const root = await realpath(directory);
  const index = await stat(resolve(root, 'index.html'));
  if (!index.isFile()) throw new Error('Missing built index.html');

  return async (url: string, method: string, res: ServerResponse): Promise<boolean> => {
    if (method !== 'GET' && method !== 'HEAD') return false;
    const path = url === '/' ? '/index.html' : url;
    if (!/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(path)) return false;
    if (/^\/(?:api|ops|socket\.io)(?:\/|$)/.test(path)) return false;
    if (extname(path) === '.html' && path !== '/index.html') return false;
    const type = types[extname(path)];
    if (!type) return false;
    let file: string;
    let size: number;
    try {
      file = await realpath(resolve(root, '.' + path));
      const fromRoot = relative(root, file);
      if (!fromRoot || fromRoot === '..' || fromRoot.startsWith('..' + sep) || isAbsolute(fromRoot)) {
        return false;
      }
      const entry = await stat(file);
      if (!entry.isFile()) return false;
      size = entry.size;
    } catch {
      return false;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    });
    if (method === 'HEAD') res.end();
    else await pipeline(createReadStream(file), res);
    return true;
  };
}
