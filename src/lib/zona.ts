/** Zona horaria del hotel. El "hoy" del servidor se calcula acá, no con el reloj del navegador. */
export const ZONA_HORARIA = process.env.NEXT_PUBLIC_ZONA_HORARIA || 'America/Argentina/Cordoba';

export function hoyServidor(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_HORARIA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
