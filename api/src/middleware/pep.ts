import { AccessContext, AuthorizationDecision, Operation, SessionPayload, User } from '../types/models';
import { evaluateAccessRequest } from '../engine/pdpEngine';
import { getStore } from '../store/memoryStore';
import { verifySessionToken } from '../utils/security';

export interface PepAuthResult {
  session: SessionPayload | null;
  user: User | null;
}

/**
 * Extrae y valida la identidad desde:
 * 1) Header Authorization: Bearer <token firmado HMAC-SHA256>
 * 2) Header x-ms-client-principal (Microsoft Entra ID integrado en Azure Static Web Apps)
 */
export function resolveIdentityFromHeaders(headers: Record<string, string | undefined>): PepAuthResult {
  const store = getStore();

  // 1. Token Bearer firmado por el servidor
  const authHeader = headers['authorization'] || headers['Authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const payload = verifySessionToken(token);
    if (payload) {
      const user = store.users.find((u) => u.id === payload.userId) ?? null;
      return { session: payload, user };
    }
  }

  // 2. Principal inyectado por Azure App Service Easy Auth / Static Web Apps (Entra ID)
  // Solo se confía en esta cabecera cuando Easy Auth está realmente habilitado en el host;
  // de lo contrario un cliente externo podría falsificarla (mitigación de spoofing A03).
  const easyAuthEnabled =
    process.env.WEBSITE_AUTH_ENABLED === 'True' ||
    process.env.ALLOW_EASY_AUTH_HEADER === 'true';
  const swaPrincipal = easyAuthEnabled
    ? headers['x-ms-client-principal'] || headers['X-MS-CLIENT-PRINCIPAL']
    : undefined;
  if (swaPrincipal) {
    try {
      const decoded = JSON.parse(Buffer.from(swaPrincipal, 'base64').toString('utf8')) as {
        userId?: string;
        userDetails?: string;
      };
      const userDetails =
        typeof decoded.userDetails === 'string' ? decoded.userDetails.trim() : '';
      if (userDetails.length > 0) {
        const matched =
          store.users.find((u) => u.correo.toLowerCase() === userDetails.toLowerCase()) ??
          store.users.find((u) => u.rol === 'ESTUDIANTE');
        if (matched) {
          const now = Math.floor(Date.now() / 1000);
          return {
            user: matched,
            session: {
              userId: matched.id,
              rol: matched.rol,
              correo: userDetails,
              nombre: matched.nombre,
              mfaVerificado: true,
              proveedor: 'MICROSOFT_ENTRA_ID',
              iat: now,
              exp: now + 3600,
            },
          };
        }
      }
    } catch {
      // Ignorar principal malformado y continuar como no autenticado
    }
  }

  return { session: null, user: null };
}

/**
 * PEP (Policy Enforcement Point): intercepta cada operación protegida del servidor,
 * consulta al PDP y devuelve la decisión de autorización.
 */
export function enforcePolicy(params: {
  headers: Record<string, string | undefined>;
  recursoId: string;
  operacion: Operation;
  contexto?: AccessContext;
  recordAudit?: boolean;
}): {
  allowed: boolean;
  statusCode: number;
  auth: PepAuthResult;
  decision: AuthorizationDecision;
} {
  const auth = resolveIdentityFromHeaders(params.headers);
  const decision = evaluateAccessRequest(
    {
      identidadId: auth.user?.id ?? null,
      recursoId: params.recursoId,
      operacion: params.operacion,
      timestamp: new Date().toISOString(),
      contexto: params.contexto,
    },
    { recordAudit: params.recordAudit !== false }
  );

  if (decision.decision === 'PERMITIDO') {
    return { allowed: true, statusCode: 200, auth, decision };
  }

  const statusCode = !auth.user ? 401 : 403;
  return { allowed: false, statusCode, auth, decision };
}
