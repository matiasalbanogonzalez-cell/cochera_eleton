// Fechas como texto 'YYYY-MM-DD' en hora local: comparables con < y sin problemas de zona horaria.

export function iso(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function hoy(): string {
  return iso(new Date());
}

export function sumarDias(fecha: string, n: number): string {
  const d = new Date(`${fecha}T12:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
}

export function noches(checkin: string, checkout: string): number {
  if (!checkin || !checkout) return 0;
  const ms = new Date(`${checkout}T12:00:00`).getTime() - new Date(`${checkin}T12:00:00`).getTime();
  return Math.max(0, Math.round(ms / 86_400_000));
}

/** 'YYYY-MM-DD' → 'DD/MM' */
export function fmtCorta(fecha?: string | null): string {
  return fecha ? `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}` : '—';
}

/** 'YYYY-MM-DD' → 'DD/MM/YYYY' */
export function fmtLarga(fecha?: string | null): string {
  return fecha ? `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}` : '';
}

export function fmtFechaHora(t?: string | null): string {
  if (!t) return '';
  try {
    return new Date(t).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return '';
  }
}

export function esFechaValida(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T12:00:00`).getTime());
}
