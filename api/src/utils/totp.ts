import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const DEFAULT_STEP_SECONDS = 30;
const DEFAULT_DIGITS = 6;

/**
 * Codifica un Buffer en Base32 (RFC 4648 sin relleno) para secretos TOTP compatibles
 * con Google Authenticator, Microsoft Authenticator, Authy, Bitwarden, etc.
 */
export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Decodifica una cadena Base32 (RFC 4648) ignorando espacios y guiones.
 */
export function base32Decode(input: string): Buffer {
  const normalized = input.toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < normalized.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(normalized.charAt(i));
    if (idx === -1) {
      throw new Error('Carácter Base32 inválido en secreto TOTP.');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Genera un secreto TOTP criptográficamente seguro de 160 bits (estándar RFC 6238 HMAC-SHA1).
 */
export function generateTotpSecret(numBytes = 20): string {
  return base32Encode(crypto.randomBytes(numBytes));
}

function generateHotp(secret: Buffer, counter: number, digits = DEFAULT_DIGITS): string {
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const digest = crypto.createHmac('sha1', secret).update(counterBuf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  const modulo = 10 ** digits;
  return String(binary % modulo).padStart(digits, '0');
}

/**
 * Genera un código TOTP RFC 6238 (HMAC-SHA1, 6 dígitos, ventana de 30s).
 */
export function generateTotp(
  secretBase32: string,
  options?: { timestampMs?: number; stepSeconds?: number; digits?: number }
): string {
  const stepSeconds = options?.stepSeconds ?? DEFAULT_STEP_SECONDS;
  const digits = options?.digits ?? DEFAULT_DIGITS;
  const timestampMs = options?.timestampMs ?? Date.now();
  const step = Math.floor(timestampMs / 1000 / stepSeconds);
  const key = base32Decode(secretBase32);
  return generateHotp(key, step, digits);
}

/**
 * Verifica un código TOTP RFC 6238 con tolerancia de deriva de reloj (±1 ventana de 30s),
 * comparación en tiempo constante y protección anti-repetición (anti-replay).
 */
export function verifyTotp(
  secretBase32: string,
  candidateCode: string,
  options?: {
    timestampMs?: number;
    stepSeconds?: number;
    digits?: number;
    window?: number;
    lastUsedStep?: number;
  }
): { valid: boolean; step: number | null; replayed: boolean } {
  const digits = options?.digits ?? DEFAULT_DIGITS;
  const cleaned = candidateCode.replace(/\s+/g, '');
  if (cleaned.length !== digits || !/^\d+$/.test(cleaned)) {
    return { valid: false, step: null, replayed: false };
  }

  const stepSeconds = options?.stepSeconds ?? DEFAULT_STEP_SECONDS;
  const window = options?.window ?? 1;
  const timestampMs = options?.timestampMs ?? Date.now();
  const currentStep = Math.floor(timestampMs / 1000 / stepSeconds);
  const key = base32Decode(secretBase32);
  const candidateBuf = Buffer.from(cleaned, 'utf8');

  for (let delta = -window; delta <= window; delta += 1) {
    const step = currentStep + delta;
    if (step < 0) continue;
    const expected = generateHotp(key, step, digits);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      if (typeof options?.lastUsedStep === 'number' && step <= options.lastUsedStep) {
        return { valid: false, step, replayed: true };
      }
      return { valid: true, step, replayed: false };
    }
  }

  return { valid: false, step: null, replayed: false };
}

/**
 * Construye el URI estándar otpauth:// para aprovisionamiento por código QR.
 */
export function buildOtpAuthUri(params: {
  issuer: string;
  accountName: string;
  secret: string;
  stepSeconds?: number;
  digits?: number;
}): string {
  const issuer = params.issuer.trim();
  const account = params.accountName.trim();
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const query = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(params.digits ?? DEFAULT_DIGITS),
    period: String(params.stepSeconds ?? DEFAULT_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/**
 * Formatea una clave Base32 en grupos de 4 caracteres para captura manual legible.
 */
export function formatManualKey(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}
