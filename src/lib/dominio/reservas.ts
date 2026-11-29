import type { Reserva, Tipo } from '@/lib/types';
import { fmtCorta, fmtLarga, noches, sumarDias } from './fechas';

type Calculable = Pick<Reserva, 'checkin' | 'checkout' | 'tarifa'> & { pagos?: { monto: number }[]; estado?: Reserva['estado'] };

export const money = (n: number) => `$ ${Math.round(+n || 0).toLocaleString('es-AR')}`;
export const normPatente = (p?: string | null) => String(p ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const normTexto = (s?: string | null) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

export const total = (r: Calculable) => noches(r.checkin, r.checkout) * (+r.tarifa || 0);
export const abonado = (r: Calculable) => (r.pagos ?? []).reduce((a, p) => a + (+p.monto || 0), 0);
export const saldo = (r: Calculable) => (r.estado === 'cancelada' ? 0 : total(r) - abonado(r));

export const esVigente = (r: Pick<Reserva, 'estado'>) => r.estado !== 'cancelada';
export const esBloqueo = (r?: Pick<Reserva, 'tipo'> | null) => r?.tipo === 'bloqueo';
export const esSuite = (r?: Pick<Reserva, 'tipo'> | null) => r?.tipo === 'suite';
export const esAuto = (r: Pick<Reserva, 'tipo'>) => !esBloqueo(r) && !esSuite(r);
export const habTexto = (r: Pick<Reserva, 'hab'>) => (r.hab ? `Hab ${r.hab}` : 'No alojado');
export const tieneNotas = (r: Pick<Reserva, 'notas' | 'obs'>) => (r.notas?.length ?? 0) > 0 || !!r.obs?.trim();

/** Reservas que ocupan un lugar la noche del día dado (checkin ≤ día < checkout). */
export function ocupacion(reservas: Reserva[], dia: string): Reserva[] {
  return reservas.filter((r) => esVigente(r) && r.checkin <= dia && dia < r.checkout);
}

/**
 * Autos que ya cumplieron su estadía pero nadie les dio salida: físicamente siguen en la cochera
 * (el checkout del hotel es entre las 10 y las 13 hs). Siguen apareciendo hasta que alguien les da salida.
 */
export function pendientesDeSalida(reservas: Reserva[], hoy: string): Reserva[] {
  return reservas.filter((r) => r.estado === 'activa' && esAuto(r) && r.checkout <= hoy);
}

export type EstadoSalida = 'sale_hoy' | 'demorado' | 'vencido';

/** sale_hoy: hoy es el checkout y todavía no pasó la hora límite · demorado: ya pasó · vencido: el checkout fue otro día. */
export function estadoSalida(r: Pick<Reserva, 'estado' | 'tipo' | 'checkout'>, hoy: string, hora: string, limite: string): EstadoSalida | null {
  if (r.estado !== 'activa' || !esAuto(r) || r.checkout > hoy) return null;
  if (r.checkout < hoy) return 'vencido';
  return hora >= limite ? 'demorado' : 'sale_hoy';
}

/**
 * Lo que está en la cochera el día dado: las noches ocupadas y, si el día es hoy,
 * también los autos que todavía no salieron (van primero: son los que están físicamente).
 */
export function presentes(reservas: Reserva[], dia: string, hoy?: string): Reserva[] {
  const occ = ocupacion(reservas, dia);
  if (!hoy || dia !== hoy) return occ;
  const ids = new Set(occ.map((r) => r.id));
  return [...pendientesDeSalida(reservas, hoy).filter((r) => !ids.has(r.id)), ...occ];
}

/** Reservas que ya usan esa cochera en noches que se superponen con [a, b). */
export function conflictos(reservas: Reserva[], cochera: string | null, a: string, b: string, excluirId?: string | null) {
  if (!cochera) return [];
  return reservas.filter((x) => x.id !== excluirId && esVigente(x) && x.cochera === cochera && x.checkin < b && a < x.checkout);
}

export interface DatosForm {
  tipo: Tipo;
  nombre: string;
  hab: string;
  patente: string;
  checkin: string;
  checkout: string;
  cochera: string | null;
  /** Autos en pasillo: no ocupan cupo de cocheras y su lugar se asigna solo. */
  pasillo?: string | null;
}

export const HAB_VALIDA = /^[0-9][0-9 /-]*$/;

/**
 * Valida un ingreso contra el resto de las reservas. Devuelve el mensaje de error o ''.
 * La base vuelve a controlar lo crítico (superposición de cocheras, permisos).
 */
export function validarReserva(f: DatosForm, reservas: Reserva[], lugares: string[], id?: string | null): string {
  const bloqueo = f.tipo === 'bloqueo';
  const suite = f.tipo === 'suite';
  if ((bloqueo || suite) && !f.cochera) return suite ? 'Elegí qué cochera reservar para la suite.' : 'Elegí qué cochera bloquear.';
  if (!f.nombre.trim()) return 'Completá el nombre y apellido.';
  if (f.hab && !HAB_VALIDA.test(f.hab)) return 'En habitación va solo el número (ej: 39 o 33/34). Dejalo vacío si no está alojado.';
  if (!f.checkin || !f.checkout || f.checkout <= f.checkin)
    return bloqueo ? 'La fecha "hasta" no puede ser anterior a "desde".' : 'El check out tiene que ser posterior al check in.';

  const c = f.pasillo ? [] : conflictos(reservas, f.cochera, f.checkin, f.checkout, id);
  if (c.length) {
    const x = c[0];
    if (esSuite(x)) return `La cochera ${f.cochera} está reservada para la suite Hab ${x.hab} (${fmtCorta(x.checkin)} al ${fmtCorta(x.checkout)}).`;
    if (esBloqueo(x)) {
      const motivo = x.nombre && x.nombre !== 'Bloqueada' ? ` (${x.nombre})` : '';
      return `La cochera ${f.cochera} está bloqueada${motivo} del ${fmtCorta(x.checkin)} al ${fmtCorta(sumarDias(x.checkout, -1))}.`;
    }
    return `La cochera ${f.cochera} ya está ocupada por ${habTexto(x)} (${fmtCorta(x.checkin)} al ${fmtCorta(x.checkout)}).`;
  }

  const capacidad = lugares.length;
  if (!f.pasillo)
    for (let d = f.checkin; d < f.checkout; d = sumarDias(d, 1)) {
      if (ocupacion(reservas, d).filter((x) => x.id !== id && !x.pasillo).length >= capacidad)
        return `No hay cupo en las cocheras la noche del ${fmtLarga(d)}. Podés ubicar el auto en un pasillo.`;
    }

  if (!bloqueo && normPatente(f.patente)) {
    const dup = reservas.find(
      (x) => x.id !== id && esVigente(x) && normPatente(x.patente) === normPatente(f.patente) && x.checkin < f.checkout && f.checkin < x.checkout,
    );
    if (dup) return `La patente ${f.patente} ya tiene una reserva en esas fechas (${habTexto(dup)}).`;
  }
  return '';
}

/** Cambios al dar salida: si se va antes, la noche de hoy pasa a ser el nuevo checkout. */
export function datosSalida(r: Pick<Reserva, 'checkin' | 'checkout'>, dia: string) {
  const patch: { estado: 'finalizada'; salida: string; checkout?: string; checkout_previsto?: string } = {
    estado: 'finalizada',
    salida: new Date().toISOString(),
  };
  if (dia > r.checkin && dia < r.checkout) {
    patch.checkout_previsto = r.checkout;
    patch.checkout = dia;
  }
  return patch;
}

/** Desbloquear: si todavía no empezó se cancela; si está en curso termina hoy. */
export function datosDesbloqueo(r: Pick<Reserva, 'checkin' | 'checkout'>, dia: string) {
  if (dia <= r.checkin) return { estado: 'cancelada' as const };
  if (dia < r.checkout) return { estado: 'finalizada' as const, checkout: dia, checkout_previsto: r.checkout };
  return { estado: 'finalizada' as const };
}

/** Nombres de clientes habituales (último uso primero), para autocompletar. */
export function habituales(reservas: Reserva[]): string[] {
  const vistos = new Map<string, string>();
  [...reservas]
    .filter((r) => esAuto(r) && r.nombre)
    .sort((a, b) => b.checkin.localeCompare(a.checkin))
    .forEach((r) => {
      const k = normTexto(r.nombre);
      if (!vistos.has(k)) vistos.set(k, r.nombre);
    });
  return [...vistos.values()].slice(0, 300);
}

/** Último ingreso de una persona por nombre, para completar patente/vehículo/tipo. */
export function ultimoIngreso(reservas: Reserva[], nombre: string): Reserva | undefined {
  const n = normTexto(nombre);
  if (!n) return undefined;
  return reservas.filter((r) => esAuto(r) && normTexto(r.nombre) === n).sort((a, b) => b.checkin.localeCompare(a.checkin))[0];
}
