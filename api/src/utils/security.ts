import crypto from 'node:crypto';
import { PublicUser, SessionPayload, User } from '../types/models';
import { loadLocalEnv } from './env';

loadLocalEnv();

const INSECURE_PLACEHOLDERS = new Set([
  'changeme',
  'change-me',
  'secret',
  'my-secret',
  'password',
  'default',
  'example',
  'placeholder',
  'tu_secreto',
  'tu-secreto',
  '123456',
  '12345678',
]);

function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.AZURE_FUNCTIONS_ENVIRONMENT === 'Production'
  );
}

function isWeakOrPlaceholderSecret(secret: string): boolean {
  const normalized = secret.trim().toLowerCase();
  return normalized.length < 16 || INSECURE_PLACEHOLDERS.has(normalized);
}

export function resolveRuntimeSecret(
  envVar: 'SESSION_SIGNING_SECRET' | 'PASSWORD_HASH_SALT',
  randomBytesLength: number
): string {
  const configured = process.env[envVar]?.trim();
  if (configured) {
    if (isWeakOrPlaceholderSecret(configured)) {
      if (process.env.STRICT_SECRETS === 'true') {
        throw new Error(
          `La variable de entorno secreta ${envVar} es débil o usa un valor de marcador de posición.`
        );
      }
      if (isProductionRuntime()) {
        console.warn(
          `[CyAS Security] La variable ${envVar} es demasiado corta o insegura para producción; se recomienda una clave aleatoria de al menos 32 caracteres.`
        );
      }
    }
    return configured;
  }

  if (process.env.STRICT_SECRETS === 'true') {
    throw new Error(`Variable de entorno secreta requerida no configurada: ${envVar}`);
  }

  if (isProductionRuntime()) {
    console.warn(
      `[CyAS Security] ${envVar} no está configurada; se generó una clave efímera CSPRNG. Configure ${envVar} en Azure App Service -> Environment variables (App Settings).`
    );
  }

  return crypto.randomBytes(randomBytesLength).toString('hex');
}

const SESSION_SECRET = resolveRuntimeSecret('SESSION_SIGNING_SECRET', 32);
const PASSWORD_SALT = resolveRuntimeSecret('PASSWORD_HASH_SALT', 16);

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

export interface MfaChallengePayload {
  userId: string;
  purpose: 'MFA_LOGIN' | 'MFA_ENROLL';
  iat: number;
  exp: number;
}

const MFA_CHALLENGE_KEY = crypto
  .createHmac('sha256', SESSION_SECRET)
  .update('cyas-mfa-challenge-v1')
  .digest();

/**
 * Emite un token temporal de reto MFA (separado criptográficamente de los tokens de sesión)
 * para evitar reenviar la contraseña durante el segundo paso de verificación TOTP.
 */
export function signMfaChallengeToken(
  userId: string,
  purpose: 'MFA_LOGIN' | 'MFA_ENROLL',
  ttlSeconds = 300
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: MfaChallengePayload = {
    userId,
    purpose,
    iat: now,
    exp: now + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', MFA_CHALLENGE_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyMfaChallengeToken(
  token: string | undefined | null
): MfaChallengePayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', MFA_CHALLENGE_KEY)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as MfaChallengePayload;
    const now = Math.floor(Date.now() / 1000);
    if (
      !parsed.userId ||
      (parsed.purpose !== 'MFA_LOGIN' && parsed.purpose !== 'MFA_ENROLL') ||
      !parsed.exp ||
      parsed.exp < now
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function toPublicUser(user: User): PublicUser {
  const {
    passwordHash: _ignoredHash,
    mfaSecret: _ignoredSecret,
    pendingMfaSecret: _ignoredPending,
    lastTotpStep: _ignoredStep,
    ...rest
  } = user;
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
