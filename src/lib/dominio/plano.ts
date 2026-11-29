import type { Config, Reserva } from '@/lib/types';
import { esBloqueo, esSuite, esVigente, pendientesDeSalida, presentes } from './reservas';
import { autosEnPasillo } from './pasillos';

export const PLANO_DEFECTO = 'S/N,1,2,3\n35\n34,6,5,4\n33,7,8,9\n32\n31,16,17,18\n30,21,20,19\n29\n28\n27\n26';

/** Texto del plano → filas de celdas ('' = hueco). Primer valor de cada fila = columna izquierda. */
export function parsearPlano(texto?: string | null): string[][] {
  return String(texto || PLANO_DEFECTO)
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => l.split(',').map((x) => (x.trim() === '.' ? '' : x.trim())));
}

export const cocheras = (cfg: Pick<Config, 'plano'>) => parsearPlano(cfg.plano).flat().filter(Boolean);

export const listaCsv = (s?: string | null) =>
  String(s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export const bloqueadasFijas = (cfg: Pick<Config, 'reservadas'>) => new Set(listaCsv(cfg.reservadas));
export const suites = (cfg: Pick<Config, 'suites'>) => listaCsv(cfg.suites ?? '168, 175');

/** Lugares que se pueden elegir en la ficha (las cocheras; los pasillos se asignan solos). */
export const todosLosLugares = (cfg: Config) => cocheras(cfg);

/**
 * Distribución real de la cochera, tomada del mismo texto del plano de la planilla:
 *  - izquierda: la columna larga (primer valor de cada fila con número).
 *  - bloques: filas seguidas con casilleros a la derecha forman un bloque; entre bloques hay un pasillo.
 *  - aparte: cocheras de la columna izquierda sin número (ej. S/N), que no tienen lugar fijo en el dibujo.
 */
export interface Distribucion {
  izquierda: string[];
  bloques: string[][][];
  aparte: string[];
}

export function distribucionReal(cfg: Pick<Config, 'plano'>): Distribucion {
  const filas = parsearPlano(cfg.plano);
  const izquierda: string[] = [];
  const aparte: string[] = [];
  const bloques: string[][][] = [];
  let actual: string[][] | null = null;
  for (const fila of filas) {
    const [izq, ...der] = fila;
    if (izq) (/^\d/.test(izq) ? izquierda : aparte).push(izq);
    const derecha = der.filter(Boolean);
    if (derecha.length) {
      if (!actual) bloques.push((actual = []));
      actual.push(der);
    } else actual = null;
  }
  return { izquierda, bloques, aparte };
}

export interface Resumen {
  total: number;
  libres: number;
  ocupadas: number;
  reservadasSuite: number;
  bloqueadas: number;
  enPasillos: number;
  entran: number;
  salen: number;
  /** Autos que ya debían salir y nadie les dio salida (solo hoy). */
  pendientes: number;
  saldoPendiente: number;
}

/** Cifras del día para las tarjetas de arriba y la planilla. */
export function resumenDelDia(cfg: Config, reservas: Reserva[], dia: string, saldoDe: (r: Reserva) => number, hoy?: string): Resumen {
  const sp = cocheras(cfg);
  const occ = presentes(reservas, dia, hoy).filter((r) => !r.pasillo);
  const ocupadosIds = new Set(occ.map((r) => r.cochera));
  const fijas = bloqueadasFijas(cfg);
  return {
    total: sp.length,
    libres: sp.filter((c) => !ocupadosIds.has(c) && !fijas.has(c)).length,
    ocupadas: occ.filter((r) => !esBloqueo(r) && !esSuite(r)).length,
    reservadasSuite: occ.filter(esSuite).length,
    bloqueadas: sp.filter((c) => fijas.has(c) && !ocupadosIds.has(c)).length + occ.filter(esBloqueo).length,
    enPasillos: autosEnPasillo(reservas, dia, hoy).length,
    entran: reservas.filter((r) => esVigente(r) && !esBloqueo(r) && r.checkin === dia).length,
    salen: reservas.filter((r) => esVigente(r) && !esBloqueo(r) && !esSuite(r) && r.checkout === dia).length,
    pendientes: hoy && dia === hoy ? pendientesDeSalida(reservas, hoy).length : 0,
    saldoPendiente: reservas.filter((r) => r.estado === 'activa').reduce((s, r) => s + Math.max(0, saldoDe(r)), 0),
  };
}
