import http from 'node:http';
import { URL } from 'node:url';
import { handleApiRequest } from './router';
import { loadLocalEnv } from './utils/env';

loadLocalEnv();

const PORT = Number(process.env.PORT) || 7071;
const MAX_BODY_BYTES = 1024 * 1024;
const ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
    : ['http://localhost:5173', 'http://127.0.0.1:5173'])
);

const SECURITY_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
};

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-MS-CLIENT-PRINCIPAL');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const query: Record<string, string> = {};
  parsedUrl.searchParams.forEach((value, key) => {
    query[key] = value;
  });

  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.headers)) {
    headers[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : v;
  }

  let body: Record<string, unknown> | null = null;
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        res.writeHead(413, SECURITY_HEADERS);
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
        res.writeHead(400, SECURITY_HEADERS);
        res.end(JSON.stringify({ error: 'JSON malformado.' }));
        return;
      }
    }
  }

  const response = await handleApiRequest({
    method: req.method || 'GET',
    path: parsedUrl.pathname,
    query,
    headers,
    body,
  });

  res.writeHead(response.status, SECURITY_HEADERS);
  res.end(JSON.stringify(response.body));
});

server.listen(PORT, () => {
  console.log(`[CyAS API Dev Server] Escuchando en http://localhost:${PORT}/api`);
});
