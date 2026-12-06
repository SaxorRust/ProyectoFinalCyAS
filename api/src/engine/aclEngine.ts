import { AclRule } from '../types/models';
import { getStore } from '../store/memoryStore';

export interface NetworkSimulationRequest {
  origenVlan: number;
  destinoVlan: number;
  puerto?: string;
  protocolo?: 'TCP' | 'UDP' | 'ICMP' | 'ANY';
}

export interface NetworkSimulationResult {
  permitido: boolean;
  accion: 'PERMITIR' | 'DENEGAR';
  reglaId: string;
  motivo: string;
  origenVlan: number;
  destinoVlan: number;
  puerto: string;
  protocolo: string;
}

function matchesPort(rulePort: string, reqPort: string, accion: AclRule['accion']): boolean {
  if (rulePort === 'ANY') return true;
  if (reqPort === 'ANY') return accion === 'DENEGAR';
  const ports = rulePort.split(',').map((p) => p.trim());
  return ports.includes(reqPort.trim());
}

function matchesProtocol(
  ruleProto: AclRule['protocolo'],
  reqProto: string,
  accion: AclRule['accion']
): boolean {
  if (ruleProto === 'ANY') return true;
  if (reqProto === 'ANY') return accion === 'DENEGAR';
  return ruleProto === reqProto;
}

/**
 * Evalúa una comunicación simulada entre segmentos VLAN contra las reglas ACL
 * ordenadas por prioridad, aplicando denegación por defecto (Deny-by-Default).
 */
export function evaluateAclCommunication(
  req: NetworkSimulationRequest,
  customRules?: AclRule[]
): NetworkSimulationResult {
  const store = getStore();
  const rules = (customRules ?? store.aclRules)
    .filter((r) => r.activa)
    .slice()
    .sort((a, b) => a.prioridad - b.prioridad);

  const reqPort = req.puerto ? String(req.puerto).trim() : 'ANY';
  const reqProto = req.protocolo ?? 'TCP';

  // Validar que las VLANs existan
  const validVlans = new Set(store.vlans.map((v) => v.vlanId));
  if (!validVlans.has(req.origenVlan) || !validVlans.has(req.destinoVlan)) {
    return {
      permitido: false,
      accion: 'DENEGAR',
      reglaId: 'ACL-INVALID-VLAN',
      motivo: `Segmento VLAN inválido (origen=${req.origenVlan}, destino=${req.destinoVlan}). Denegado por defecto.`,
      origenVlan: req.origenVlan,
      destinoVlan: req.destinoVlan,
      puerto: reqPort,
      protocolo: reqProto,
    };
  }

  for (const rule of rules) {
    const srcMatch = rule.origenVlan === 'ANY' || rule.origenVlan === req.origenVlan;
    const dstMatch = rule.destinoVlan === 'ANY' || rule.destinoVlan === req.destinoVlan;
    const portMatch = matchesPort(rule.puerto, reqPort, rule.accion);
    const protoMatch = matchesProtocol(rule.protocolo, reqProto, rule.accion);

    if (srcMatch && dstMatch && portMatch && protoMatch) {
      return {
        permitido: rule.accion === 'PERMITIR',
        accion: rule.accion,
        reglaId: rule.id,
        motivo: rule.descripcion,
        origenVlan: req.origenVlan,
        destinoVlan: req.destinoVlan,
        puerto: reqPort,
        protocolo: reqProto,
      };
    }
  }

  return {
    permitido: false,
    accion: 'DENEGAR',
    reglaId: 'ACL-DEFAULT-DENY',
    motivo: 'Ninguna regla ACL permitió esta comunicación. Denegado por defecto.',
    origenVlan: req.origenVlan,
    destinoVlan: req.destinoVlan,
    puerto: reqPort,
    protocolo: reqProto,
  };
}
