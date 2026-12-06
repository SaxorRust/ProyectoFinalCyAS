import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { URL } from 'node:url';
import { handleApiRequest } from './router';
import { loadLocalEnv } from './utils/env';

loadLocalEnv();

const MAX_BODY_BYTES = 1024 * 1024;

const COMMON_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-DNS-Prefetch-Control': 'off',
};

const API_SECURITY_HEADERS: Record<string, string> = {
  ...COMMON_SECURITY_HEADERS,
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

const STATIC_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

const MIME_TYPES = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.woff', 'font/woff'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

interface StaticAsset {
  content: Buffer;
  contentType: string;
  isAsset: boolean;
}

function isExistingDirectory(candidate: string): boolean {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Ruta interna resuelta para localizar el bundle SPA al arranque
    return fs.existsSync(candidate) && fs.statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}

export function resolveStaticDir(override?: string): string | null {
  const candidates = [
    override,
    process.env.STATIC_DIR,
    path.resolve(__dirname, '../../public'),
    path.resolve(__dirname, '../../../app/dist'),
    path.resolve(__dirname, '../../app/dist'),
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const resolved = path.resolve(candidate);
    if (isExistingDirectory(resolved)) {
      return resolved;
    }
  }
  return null;
}

function loadStaticAssets(staticDir: string | null): Map<string, StaticAsset> {
  const assets = new Map<string, StaticAsset>();
  if (!staticDir) return assets;

  const rootDir = path.resolve(staticDir);

  const walk = (dir: string): void => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- Contención verificada contra rootDir al arranque; nunca se lee disco por petición
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.resolve(dir, entry.name);
      if (!fullPath.startsWith(`${rootDir}${path.sep}`)) continue;
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
        const urlPath = `/${rel}`;
        const ext = path.extname(fullPath).toLowerCase();
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Contención verificada contra rootDir al arranque; contenido precargado en memoria
        const content = fs.readFileSync(fullPath);
        assets.set(urlPath, {
          content,
          contentType: MIME_TYPES.get(ext) ?? 'application/octet-stream',
          isAsset: urlPath.startsWith('/assets/'),
        });
      }
    }
  };

  walk(rootDir);
  return assets;
}

export function createAppServer(options?: { staticDir?: string }): http.Server {
  const resolvedStaticDir = resolveStaticDir(options?.staticDir);
  const staticAssets = loadStaticAssets(resolvedStaticDir);

  return http.createServer(async (req, res) => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      const parsedUrl = new URL(req.url || '/', 'http://localhost');
      const pathname = parsedUrl.pathname;

      if (pathname === '/api' || pathname.startsWith('/api/')) {
        const query: Record<string, string> = {};
        parsedUrl.searchParams.forEach((value, key) => {
          query[key] = value;
        });

        const headers: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(req.headers)) {
          headers[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : v;
        }

        let body: Record<string, unknown> | null = null;
        if (method !== 'GET' && method !== 'HEAD') {
          const chunks: Buffer[] = [];
          let totalBytes = 0;
          for await (const chunk of req) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            totalBytes += buf.length;
            if (totalBytes > MAX_BODY_BYTES) {
              res.writeHead(413, API_SECURITY_HEADERS);
              res.end(
                JSON.stringify({
                  error: 'El cuerpo de la solicitud excede el límite permitido (1 MB).',
                })
              );
              return;
            }
            chunks.push(buf);
          }

          const raw = Buffer.concat(chunks).toString('utf8');
          if (raw) {
            try {
              body = JSON.parse(raw) as Record<string, unknown>;
            } catch {
              res.writeHead(400, API_SECURITY_HEADERS);
              res.end(JSON.stringify({ error: 'JSON malformado.' }));
              return;
            }
          }
        }

        const result = await handleApiRequest({
          method,
          path: pathname,
          query,
          headers,
          body,
        });

        res.writeHead(result.status, API_SECURITY_HEADERS);
        res.end(method === 'HEAD' ? undefined : JSON.stringify(result.body));
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, {
          ...COMMON_SECURITY_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end('Method Not Allowed');
        return;
      }

      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(pathname);
      } catch {
        res.writeHead(400, {
          ...COMMON_SECURITY_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end('Bad Request');
        return;
      }

      const normalizedPath = decodedPath === '/' ? '/index.html' : decodedPath;
      let asset = staticAssets.get(normalizedPath);

      if (!asset && !path.posix.extname(normalizedPath)) {
        asset = staticAssets.get('/index.html');
      }

      if (!asset) {
        res.writeHead(404, {
          ...COMMON_SECURITY_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(method === 'HEAD' ? undefined : 'Not Found');
        return;
      }

      res.writeHead(200, {
        ...COMMON_SECURITY_HEADERS,
        'Content-Security-Policy': STATIC_CSP,
        'Content-Type': asset.contentType,
        'Cache-Control': asset.isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      });
      res.end(method === 'HEAD' ? undefined : asset.content);
    } catch {
      res.writeHead(500, API_SECURITY_HEADERS);
      res.end(JSON.stringify({ error: 'Error interno del servidor.' }));
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 8080;
  const server = createAppServer();

  server.listen(port, '0.0.0.0', () => {
    const addr = server.address() as AddressInfo | null;
    console.log(`[CyAS Platform] Servidor unificado escuchando en puerto ${addr?.port ?? port}`);
  });

  const shutdown = (): void => {
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
