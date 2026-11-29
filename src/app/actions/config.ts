'use server';

import { refresh } from 'next/cache';
import { autorizar, errorDeValidacion, fallo, mensajeError } from '@/lib/acciones';
import { ajustesInput, rolesYPersonalInput } from '@/lib/esquemas';
import { getAuditoria, getDatos } from '@/lib/dal';
import type { Auditoria, Reserva, Resultado } from '@/lib/types';

export async function guardarAjustes(input: unknown): Promise<Resultado> {
  const a = await autorizar('administrar');
  if (!a.ok) return a;
  const p = ajustesInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);
  const { error } = await a.supabase.from('config').update(p.data).eq('id', 1);
  if (error && /hora_salida/.test(error.message)) {
    // La base todavía no tiene la columna (falta correr la migración): se guarda lo demás igual.
    const { hora_salida: _omitida, ...resto } = p.data;
    void _omitida;
    const r2 = await a.supabase.from('config').update(resto).eq('id', 1);
    if (r2.error) return fallo(mensajeError(r2.error));
    refresh();
    return fallo('Se guardó todo menos la hora de salida: falta actualizar la base (migración 20261129).');
  }
  if (error) return fallo(mensajeError(error));
  refresh();
  return { ok: true };
}

/** Permisos por área y área/estado de cada persona. Nadie puede cambiarse su propia área. */
export async function guardarRolesYPersonal(input: unknown): Promise<Resultado> {
  const a = await autorizar('administrar');
  if (!a.ok) return a;
  const p = rolesYPersonalInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);
  const { supabase, sesion } = a;

  const [areasAct, perfilesAct] = await Promise.all([
    supabase.from('areas').select('nombre, permisos'),
    supabase.from('perfiles').select('id, nombre, area, activo'),
  ]);
  const areasPrevias = new Map((areasAct.data ?? []).map((x) => [x.nombre as string, (x.permisos as string[]).slice().sort().join()]));
  const perfilesPrevios = new Map((perfilesAct.data ?? []).map((x) => [x.id as string, x]));

  for (const area of p.data.areas) {
    const permisos = area.nombre === 'Administración' ? [...new Set([...area.permisos, 'administrar' as const])] : area.permisos;
    if (areasPrevias.get(area.nombre) === permisos.slice().sort().join()) continue;
    const { error } = await supabase.from('areas').update({ permisos }).eq('nombre', area.nombre);
    if (error) return fallo(mensajeError(error));
  }

  for (const per of p.data.perfiles) {
    const previo = perfilesPrevios.get(per.id);
    if (!previo) continue;
    const cambios: Record<string, unknown> = {};
    if (per.nombre && per.nombre !== previo.nombre) cambios.nombre = per.nombre;
    if (per.id !== sesion.userId) {
      if ((per.area ?? null) !== (previo.area ?? null)) cambios.area = per.area;
      if (per.activo !== previo.activo) cambios.activo = per.activo;
    }
    if (!Object.keys(cambios).length) continue;
    const { data, error } = await supabase.from('perfiles').update(cambios).eq('id', per.id).select('id');
    if (error) return fallo(mensajeError(error));
    if (!data?.length) return fallo(`No se pudo actualizar a ${previo.nombre}.`);
  }
  refresh();
  return { ok: true };
}

/** Todo lo necesario para el Excel: reservas completas y registro de cambios. */
export async function datosParaExcel(): Promise<Resultado<{ reservas: Reserva[]; cambios: Auditoria[] }>> {
  const a = await autorizar('exportar');
  if (!a.ok) return a;
  const [datos, cambios] = await Promise.all([getDatos(true), getAuditoria({ limite: 10000 })]);
  return { ok: true, data: { reservas: datos.reservas, cambios } };
}
