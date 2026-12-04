import crypto from 'node:crypto';
import { PublicUser, SessionPayload, User } from '../types/models';

const SESSION_SECRET =
  process.env.SESSION_SIGNING_SECRET ||
  'buap-fcc-cyas-demo-signing-key-2026-dev-only';

const PASSWORD_SALT =
  process.env.PASSWORD_HASH_SALT || 'buap-fcc-cyas-demo-salt-2026';

/**
 * Genera un hash SHA-256 con sal para credenciales de prueba.
 * Nunca se almacenan ni devuelven contraseñas en texto plano.
 */
export function hashPassword(plain: string): string {
  return crypto
    .createHmac('sha256', PASSWORD_SALT)
    .update(plain)
    .digest('hex');
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const candidate = hashPassword(plain);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Firma un token de sesión compacto (formato payloadBase64Url.firmaBase64Url)
 * usando HMAC-SHA256 en el servidor.
 */
export function signSessionToken(payload: Omit<SessionPayload, 'iat' | 'exp'>, ttlSeconds = 3600 * 4): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.userId || !parsed.exp || parsed.exp < now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function toPublicUser(user: User): PublicUser {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

/**
 * Sanitiza entradas de texto simples para mitigar inyecciones o cadenas malformadas (Amenaza A12).
 */
export function sanitizeText(value: unknown, maxLength = 160): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}
