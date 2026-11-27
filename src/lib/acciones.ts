import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ZodError } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getSesion } from '@/lib/dal';
import type { Permiso, Resultado, Sesion } from '@/lib/types';

/** Traduce errores de Postgres/Supabase a mensajes para el usuario. */
export function mensajeError(e: { code?: string; message?: string } | null | undefined): string {
  if (!e) return 'Error desconocido.';
  const m = e.message ?? '';
  if (e.code === '23P01') return 'Esa cochera ya está ocupada en esas fechas por otra reserva.';
  if (e.code === '42501' && /row-level security/.test(m)) return 'Tu área no tiene permiso para hacer esto.';
  if (/5 fotos/.test(m)) return 'Ya hay 5 fotos para este auto.';
  if (e.code === '42501') return /Tu área/.test(m) ? m : 'Tu área no tiene permiso para hacer esto.';
  if (e.code === '23514' && /hab_solo_numero/.test(m)) return 'En habitación va solo el número (ej: 39 o 33/34).';
  if (e.code === '23514' && /nombre/.test(m)) return 'Falta el nombre y apellido.';
  if (e.code === '23514') return 'Hay datos inválidos (revisá fechas, montos y campos obligatorios).';
  if (/JWT|session/i.test(m)) return 'La sesión venció. Volvé a ingresar.';
  if (/fetch|network/i.test(m)) return 'Sin conexión con el servidor.';
  return m || 'No se pudo guardar.';
}

export const fallo = (error: string): Resultado<never> => ({ ok: false, error });
export const errorDeValidacion = (e: ZodError) => fallo(e.issues[0]?.message ?? 'Datos inválidos.');

type Autorizado = { ok: true; supabase: SupabaseClient; sesion: Sesion };

/**
 * Toda server action empieza acá: exige sesión y el permiso pedido.
 * (Las server actions se pueden llamar con un POST directo, así que no alcanza con ocultar botones.)
 */
export async function autorizar(...permisos: Permiso[]): Promise<Autorizado | { ok: false; error: string }> {
  const sesion = await getSesion();
  if (!sesion) return { ok: false, error: 'La sesión venció. Volvé a ingresar.' };
  if (!sesion.perfil?.activo || !sesion.perfil.area) return { ok: false, error: 'Tu usuario no tiene un área asignada. Pedile a Administración que te asigne una.' };
  const falta = permisos.length && !permisos.some((p) => sesion.permisos.includes(p));
  if (falta) return { ok: false, error: `Tu área (${sesion.perfil?.area ?? 'sin área'}) no tiene permiso para esto.` };
  return { ok: true, supabase: await createClient(), sesion };
}
