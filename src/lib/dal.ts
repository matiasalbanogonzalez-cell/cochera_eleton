import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { permisosDe } from '@/lib/dominio/permisos';
import { PLANO_DEFECTO } from '@/lib/dominio/plano';
import { sumarDias } from '@/lib/dominio/fechas';
import { hoyServidor } from '@/lib/zona';
import type { Area, Auditoria, Config, Datos, Nota, Pago, Perfil, Reserva, Sesion } from '@/lib/types';

/** Días hacia atrás que se cargan por defecto (el historial completo es a pedido). */
export const VENTANA_DIAS = 120;

const num = (v: unknown) => Number(v ?? 0);

/** Supabase devuelve como máximo 1000 filas por consulta: se pide de a páginas. */
const PAGINA = 1000;
async function paginado<T>(pedir: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>, maximo: number): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; desde < maximo; desde += PAGINA) {
    const { data, error } = await pedir(desde, Math.min(desde + PAGINA, maximo) - 1);
    if (error) throw error;
    filas.push(...(data ?? []));
    if (!data || data.length < PAGINA) break;
  }
  return filas;
}

function aReserva(row: Record<string, unknown>): Reserva {
  const pagos = ((row.pagos as Record<string, unknown>[]) ?? [])
    .map((p) => ({ ...(p as unknown as Pago), monto: num(p.monto) }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const notas = ((row.notas as Nota[]) ?? []).slice().sort((a, b) => b.creado.localeCompare(a.creado));
  const fotos = Array.isArray(row.fotos) ? num((row.fotos as { count?: number }[])[0]?.count) : 0;
  return {
    ...(row as unknown as Reserva),
    tarifa: num(row.tarifa),
    pasillo: (row.pasillo as Reserva['pasillo']) ?? null,
    pos_x: row.pos_x == null ? null : num(row.pos_x),
    pos_y: row.pos_y == null ? null : num(row.pos_y),
    pagos,
    notas,
    fotos,
  };
}

/** Sesión del usuario actual (una sola consulta por request). */
export const getSesion = cache(async (): Promise<Sesion | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const [perfilRes, areasRes] = await Promise.all([
    supabase.from('perfiles').select('id, nombre, email, area, activo').eq('id', claims.sub).maybeSingle(),
    supabase.from('areas').select('nombre, permisos'),
  ]);
  if (perfilRes.error) console.error('[sesion] No se pudo leer el perfil', claims.sub, perfilRes.error);
  else if (!perfilRes.data) console.error('[sesion] No hay fila en perfiles para el usuario', claims.sub, claims.email);
  const perfil = (perfilRes.data as Perfil | null) ?? null;
  return {
    userId: claims.sub,
    email: String(claims.email ?? perfil?.email ?? ''),
    perfil,
    permisos: permisosDe(perfil, (areasRes.data as Area[]) ?? []),
  };
});

export async function requireSesion(): Promise<Sesion> {
  const s = await getSesion();
  if (!s) redirect('/login');
  return s;
}

/** Todo lo que necesita la app para dibujar el plano y las listas. */
export async function getDatos(historialCompleto = false): Promise<Datos> {
  const supabase = await createClient();
  const desdeVentana = sumarDias(hoyServidor(), -VENTANA_DIAS);
  const consulta = paginado<Record<string, unknown>>((a, b) => {
    let c = supabase.from('reservas').select('*, pagos(*), notas(*), fotos(count)').order('checkin', { ascending: false }).order('id').range(a, b);
    if (!historialCompleto) c = c.or(`estado.eq.activa,checkout.gte.${desdeVentana}`);
    return c;
  }, 50_000);

  const [res, cfg, areas, perfiles] = await Promise.all([
    consulta,
    supabase.from('config').select('*').eq('id', 1).maybeSingle(),
    supabase.from('areas').select('nombre, permisos').order('nombre'),
    supabase.from('perfiles').select('id, nombre, email, area, activo').order('nombre'),
  ]);
  const c = cfg.data as Config | null;
  return {
    reservas: res.map(aReserva),
    config: {
      tarifa: num(c?.tarifa ?? 25000),
      plano: c?.plano || PLANO_DEFECTO,
      reservadas: c?.reservadas ?? '',
      suites: c?.suites ?? '168, 175',
      hora_salida: /^\d{2}:\d{2}$/.test(c?.hora_salida ?? '') ? c!.hora_salida : '13:00',
    },
    areas: (areas.data as Area[]) ?? [],
    perfiles: (perfiles.data as Perfil[]) ?? [],
  };
}

export interface FiltroAuditoria {
  area?: string;
  q?: string;
  limite?: number;
}

/** Registro de cambios (lo escribe la base; acá solo se lee). */
export async function getAuditoria({ area, q, limite = 200 }: FiltroAuditoria): Promise<Auditoria[]> {
  const supabase = await createClient();
  const t = (q ?? '').replace(/[,()%*\\]/g, ' ').trim();
  return paginado<Auditoria>((a, b) => {
    let c = supabase.from('auditoria').select('*').order('fecha', { ascending: false }).order('id').range(a, b);
    if (area) c = c.eq('area', area);
    if (t) c = c.or(`hab.ilike.*${t}*,patente.ilike.*${t}*,usuario_nombre.ilike.*${t}*`);
    return c;
  }, Math.min(limite, 20_000));
}

/** Historial de una reserva puntual. */
export async function getHistorialReserva(id: string): Promise<Auditoria[]> {
  const supabase = await createClient();
  const { data } = await supabase.from('auditoria').select('*').eq('registro_id', id).order('fecha', { ascending: false }).limit(10);
  return (data as Auditoria[]) ?? [];
}
