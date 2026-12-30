import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const br = promisify(brotliCompress);
const gz = promisify(gzip);

function chooseEncoding(header = '') {
  const weights = new Map(header.toLowerCase().split(',').map(part => {
    const [code, q = '1'] = part.trim().split(/\s*;\s*q=/);
    return [code, Number(q)] as const;
  }));
  const brotli = weights.get('br') ?? 0;
  const gzip = weights.get('gzip') ?? 0;
  if (brotli > 0 && brotli >= gzip) return 'br';
  return gzip > 0 ? 'gzip' : null;
}

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

export async function createStaticHandler(directory: string) {
  const root = await realpath(directory);
  // Coalesce concurrent first visits. Only fingerprinted build files are cached.
  const compressed = new Map<string, Promise<Buffer>>();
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
    const bundle = /^\/assets\/[a-zA-Z0-9_-]+-[a-zA-Z0-9_-]+\.(js|css)$/.test(path);
    const encoding = bundle && chooseEncoding(res.req.headers['accept-encoding']);
    let body: Buffer | undefined;
    if (bundle) {
      res.setHeader('Vary', 'Accept-Encoding');
      if (encoding) {
        const key = file + ':' + encoding;
        let pending = compressed.get(key);
        if (!pending) {
          pending = readFile(file).then(bytes => encoding === 'gzip'
            ? gz(bytes)
            : br(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }));
          compressed.set(key, pending);
        }
        try {
          body = await pending;
          size = body.length;
          res.setHeader('Content-Encoding', encoding);
        } catch {
          compressed.delete(key);
        }
      }
    }
    // CSS and the cast's decode step share the same paintings. Let the browser
    // reuse them through a match, with a short lifetime for unversioned art.
    const art = path === '/salon.mp3' || /^\/salon-[a-z0-9-]+\.webp$/.test(path);
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': bundle ? 'public, max-age=31536000, immutable'
        : art ? 'private, max-age=300' : 'no-cache',
    });
    if (method === 'HEAD') res.end();
    else if (body) res.end(body);
    else await pipeline(createReadStream(file), res);
    return true;
  };
}
