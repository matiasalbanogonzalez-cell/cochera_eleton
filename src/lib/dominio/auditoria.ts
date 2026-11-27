import type { Auditoria } from '@/lib/types';
import { TIPO_LABEL, type Tipo } from '@/lib/types';
import { fmtLarga, sumarDias } from './fechas';
import { money } from './reservas';

const CAMPOS: Record<string, string> = {
  nombre: 'Nombre',
  hab: 'Habitación',
  patente: 'Patente',
  vehiculo: 'Vehículo',
  cochera: 'Cochera',
  checkin: 'Check in',
  checkout: 'Check out',
  tarifa: 'Valor noche',
  obs: 'Observaciones',
  estado: 'Estado',
  tipo: 'Tipo',
  area: 'Área',
  activo: 'Activo',
  permisos: 'Permisos',
  plano: 'Plano',
  reservadas: 'Bloqueadas',
  suites: 'Suites presidenciales',
  cantidad: 'Lugares del pasillo',
};

function mostrar(campo: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (campo === 'tipo') return TIPO_LABEL[v as Tipo] ?? String(v);
  if (campo === 'checkin' || campo === 'checkout') return fmtLarga(String(v));
  if (campo === 'tarifa') return money(Number(v));
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  return String(v);
}

const tipoDe = (e: Auditoria) => (e.despues?.tipo ?? e.antes?.tipo) as string | undefined;

/** Nombre legible de la acción registrada. */
export function accionLegible(e: Auditoria): string {
  const c = e.cambios ?? {};
  if (e.tabla === 'usuarios') return e.accion;
  if (e.tabla === 'pasillo') return 'Pasillo';
  if (e.tabla === 'reservas') {
    const t = tipoDe(e);
    const antesSuite = e.antes?.tipo === 'suite';
    if (t === 'suite' || antesSuite) {
      if (e.accion === 'INSERT') return 'Reserva suite';
      if (e.accion === 'DELETE') return 'Reserva suite eliminada';
      if (c.tipo) return 'Llegó (suite)';
      if (c.estado?.despues === 'cancelada') return 'Suite sin auto';
      return 'Reserva suite modificada';
    }
    if (t === 'bloqueo') {
      if (e.accion === 'INSERT') return 'Bloqueo';
      if (e.accion === 'DELETE') return 'Bloqueo eliminado';
      return c.estado ? 'Desbloqueo' : 'Bloqueo modificado';
    }
    if (e.accion === 'INSERT') return 'Alta';
    if (e.accion === 'DELETE') return 'Eliminación';
    if (c.estado) {
      const d = c.estado.despues;
      return d === 'finalizada' ? 'Salida' : d === 'cancelada' ? 'Cancelación' : 'Reapertura';
    }
    return 'Modificación';
  }
  if (e.tabla === 'pagos') return e.accion === 'INSERT' ? 'Pago' : e.accion === 'DELETE' ? 'Pago quitado' : 'Pago modificado';
  if (e.tabla === 'perfiles') return e.accion === 'INSERT' ? 'Usuario nuevo' : 'Personal';
  if (e.tabla === 'areas') return 'Permisos';
  if (e.tabla === 'config') return 'Ajustes';
  return `${e.tabla} ${e.accion}`;
}

/** Líneas de detalle: qué cambió. */
export function detalleLegible(e: Auditoria): string[] {
  const o = e.antes ?? {};
  const n = e.despues ?? {};
  const c = e.cambios ?? {};
  if (e.tabla === 'usuarios') return Array.isArray(n.detalle) ? (n.detalle as string[]) : [];
  if (e.tabla === 'pagos') {
    const p = (e.accion === 'DELETE' ? o : n) as { monto?: number; medio?: string };
    return [`${money(Number(p.monto))} · ${p.medio ?? ''}`];
  }
  if (e.tabla === 'reservas' && e.accion !== 'UPDATE') {
    const r = (e.accion === 'DELETE' ? o : n) as Record<string, string>;
    const hasta = r.tipo === 'bloqueo' ? sumarDias(r.checkout, -1) : r.checkout;
    return [`${r.nombre ?? ''}${r.tipo === 'sin_cargo' ? ' (sin cargo)' : ''}`, `Cochera ${r.cochera || '—'} · ${fmtLarga(r.checkin)} al ${fmtLarga(hasta)}`];
  }
  if (e.tabla === 'perfiles' && e.accion === 'INSERT') return [`${n.nombre ?? ''} (${n.email ?? ''})`];
  const prefijo = e.tabla === 'perfiles' || e.tabla === 'areas' ? `${String(n.nombre ?? o.nombre ?? '')}: ` : '';
  return Object.keys(c)
    .filter((k) => CAMPOS[k])
    .map((k) => (k === 'plano' ? `${prefijo}Plano de cocheras modificado` : `${prefijo}${CAMPOS[k]}: ${mostrar(k, c[k].antes)} → ${mostrar(k, c[k].despues)}`));
}

/** Id de la reserva relacionada (para abrirla desde el registro). */
export function reservaRelacionada(e: Auditoria): string {
  if (e.tabla === 'reservas') return e.registro_id ?? '';
  if (e.tabla === 'pagos') return String((e.despues ?? e.antes ?? {}).reserva_id ?? '');
  return '';
}
