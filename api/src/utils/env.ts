import fs from 'node:fs';
import path from 'node:path';

const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const normalized = trimmed.startsWith('export ')
      ? trimmed.slice('export '.length).trim()
      : trimmed;
    const eqIndex = normalized.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = normalized.slice(0, eqIndex).trim();
    if (!ENV_KEY_PATTERN.test(key)) {
      continue;
    }

    let value = normalized.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else {
      const inlineCommentIdx = value.indexOf(' #');
      if (inlineCommentIdx !== -1) {
        value = value.slice(0, inlineCommentIdx).trim();
      }
    }

    result[key] = value;
  }

  return result;
}

export interface LoadLocalEnvOptions {
  envPath?: string;
  force?: boolean;
}

/**
 * Carga variables de entorno desde un archivo .env local solo en desarrollo.
 * Nunca sobrescribe variables ya definidas en process.env (Azure App Settings, CI o shell)
 * ni imprime valores secretos en consola.
 */
export function loadLocalEnv(options?: LoadLocalEnvOptions): string[] {
  const isProd =
    process.env.NODE_ENV === 'production' ||
    process.env.AZURE_FUNCTIONS_ENVIRONMENT === 'Production';
  const isTest = process.env.VITEST === 'true';

  if (!options?.force && (isProd || isTest)) {
    return [];
  }

  const rawCandidates = options?.envPath
    ? [options.envPath]
    : [
        path.resolve(process.cwd(), '.env'),
        path.resolve(__dirname, '../../.env'),
      ];

  const seen = new Set<string>();
  const loadedKeys: string[] = [];

  for (const candidate of rawCandidates) {
    const resolved = path.resolve(candidate);
    if (seen.has(resolved)) continue;
    seen.add(resolved);

    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Ruta acotada a archivos .env locales de configuración al arranque
      if (!fs.existsSync(resolved)) continue;
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Validación de archivo regular antes de leer configuración local
      const stat = fs.lstatSync(resolved);
      if (!stat.isFile() || stat.isSymbolicLink()) continue;

      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Lectura controlada de .env local en arranque de desarrollo
      const content = fs.readFileSync(resolved, 'utf8');
      const parsed = parseEnvContent(content);

      for (const [key, value] of Object.entries(parsed)) {
        if (!Object.hasOwn(process.env, key) || process.env[key] === undefined) {
          process.env[key] = value;
          loadedKeys.push(key);
        }
      }
      break;
    } catch {
      // Si el .env local no es legible, continuar con variables de entorno del sistema.
    }
  }

  return loadedKeys;
}
