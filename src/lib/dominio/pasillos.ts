import type { PasilloId, Reserva } from '@/lib/types';
import { presentes } from './reservas';

/**
 * Pasillos de la cochera. En temporada alta el valet estaciona autos ahí.
 * No tienen cantidad fija: cada auto ocupa un lugar que aparece donde se tocó
 * y desaparece cuando el auto sale.
 */
export const PASILLOS: { id: PasilloId; nombre: string; prefijo: string; vertical: boolean }[] = [
  { id: 'central', nombre: 'Pasillo central', prefijo: 'PC', vertical: true },
  { id: '1', nombre: 'Pasillo 1', prefijo: 'P1', vertical: false },
  { id: '2', nombre: 'Pasillo 2', prefijo: 'P2', vertical: false },
  { id: '3', nombre: 'Pasillo 3', prefijo: 'P3', vertical: false },
  { id: '4', nombre: 'Pasillo 4', prefijo: 'P4', vertical: false },
];

export const pasilloInfo = (id: PasilloId) => PASILLOS.find((p) => p.id === id)!;
export const nombrePasillo = (id?: string | null) => PASILLOS.find((p) => p.id === id)?.nombre ?? '';

/** PC-1, P1-2… (los "P1", "P2" sueltos son de la versión anterior). */
export const esCodigoPasillo = (c?: string | null) => /^P(C|\d)-\d+$/.test(c ?? '') || /^P\d+$/.test(c ?? '');

/** Autos en pasillos la noche del día dado (con `hoy`, también los que todavía no salieron). */
export const autosEnPasillo = (reservas: Reserva[], dia: string, hoy?: string) => presentes(reservas, dia, hoy).filter((r) => r.pasillo);

/** Primer código libre del pasillo para esas fechas (P1-1, P1-2…). */
export function siguienteCodigo(id: PasilloId, ocupados: Pick<Reserva, 'cochera' | 'checkin' | 'checkout' | 'estado'>[], checkin: string, checkout: string): string {
  const { prefijo } = pasilloInfo(id);
  const usados = new Set(
    ocupados
      .filter((r) => r.estado !== 'cancelada' && r.checkin < checkout && checkin < r.checkout && r.cochera?.startsWith(prefijo + '-'))
      .map((r) => r.cochera),
  );
  for (let n = 1; ; n++) if (!usados.has(`${prefijo}-${n}`)) return `${prefijo}-${n}`;
}

/* ------------------------------------------------------------------
 * Posición dentro del pasillo
 *  x: 0 (izquierda) a 1 (derecha), relativo al espacio libre del pasillo.
 *  y: en "alturas de lugar" desde arriba (0, 1, 1.5…).
 * Así un auto queda en el mismo lugar del pasillo en la PC, la tablet o el celular.
 * ------------------------------------------------------------------ */
export interface Punto {
  x: number;
  y: number;
}
export interface Medidas {
  /** Ancho útil del pasillo en px. */
  ancho: number;
  /** Tamaño de un lugar en px. */
  w: number;
  h: number;
  /** Separación mínima entre lugares en px. */
  gap: number;
}

const aPx = (p: Punto, m: Medidas) => ({ left: p.x * Math.max(0, m.ancho - m.w), top: p.y * (m.h + m.gap) });
const choca = (a: { left: number; top: number }, b: { left: number; top: number }, m: Medidas) =>
  Math.abs(a.left - b.left) < m.w + m.gap && Math.abs(a.top - b.top) < m.h + m.gap;

/** Px → punto guardable (centrado en donde se tocó). */
export function desdePx(left: number, top: number, m: Medidas): Punto {
  const libre = Math.max(1, m.ancho - m.w);
  return {
    x: Math.min(1, Math.max(0, (left - m.w / 2) / libre)),
    y: Math.max(0, Math.round(((top - m.h / 2) / (m.h + m.gap)) * 4) / 4),
  };
}

/**
 * Busca el lugar libre más cercano al punto pedido, sin encimarse con los demás.
 * Prueba el punto y después alrededor, cada vez más lejos.
 */
export function lugarLibre(pedido: Punto, otros: Punto[], m: Medidas): Punto {
  const ocupados = otros.map((o) => aPx(o, m));
  const libre = (p: Punto) => !ocupados.some((o) => choca(aPx(p, m), o, m));
  if (libre(pedido)) return pedido;
  const pasoX = m.ancho > m.w ? Math.min(0.5, (m.w + m.gap) / 2 / (m.ancho - m.w)) : 0;
  let mejor: Punto | null = null;
  let mejorDist = Infinity;
  for (let dy = 0; dy <= 60; dy += 0.25) {
    for (const sy of dy === 0 ? [1] : [1, -1]) {
      const y = pedido.y + sy * dy;
      if (y < 0) continue;
      const xs = pasoX ? Array.from({ length: Math.floor(1 / pasoX) + 1 }, (_, i) => Math.min(1, i * pasoX)) : [0];
      for (const x of xs) {
        const p = { x, y };
        if (!libre(p)) continue;
        // Se prefiere quedarse en la misma fila: moverse de fila "cuesta" el doble.
        const d = Math.hypot((x - pedido.x) * (m.ancho - m.w), (y - pedido.y) * (m.h + m.gap) * 2);
        if (d < mejorDist) {
          mejor = p;
          mejorDist = d;
        }
      }
    }
    if (mejor && dy * (m.h + m.gap) * 2 > mejorDist) break;
  }
  return mejor ?? { x: 0, y: Math.max(0, ...otros.map((o) => o.y + 1)) };
}

/**
 * Ubica todos los autos de un pasillo para dibujarlos sin encimarse
 * (en pantallas angostas dos autos guardados lado a lado pueden chocar: el segundo se corre).
 */
export function acomodar<T extends { id: string; pos_x: number | null; pos_y: number | null }>(autos: T[], m: Medidas) {
  const puestos: (T & { punto: Punto; left: number; top: number })[] = [];
  const orden = [...autos].sort((a, b) => (a.pos_y ?? 0) - (b.pos_y ?? 0) || (a.pos_x ?? 0) - (b.pos_x ?? 0) || a.id.localeCompare(b.id));
  for (const a of orden) {
    const punto = lugarLibre({ x: a.pos_x ?? 0, y: a.pos_y ?? 0 }, puestos.map((p) => p.punto), m);
    puestos.push({ ...a, punto, ...aPx(punto, m) });
  }
  return puestos;
}

/** Alto en px que necesita el pasillo para que entren todos sus autos. */
export const altoNecesario = (puntos: Punto[], m: Medidas, minimo: number) =>
  Math.max(minimo, ...puntos.map((p) => aPx(p, m).top + m.h + m.gap));

export const posicionPx = aPx;
