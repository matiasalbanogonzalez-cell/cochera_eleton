'use server';

import { refresh } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { autorizar, errorDeValidacion, fallo, mensajeError } from '@/lib/acciones';
import { cambiarEstadoInput, guardarReservaInput, importarInput, type GuardarReservaInput } from '@/lib/esquemas';
import { datosDesbloqueo, datosSalida } from '@/lib/dominio/reservas';
import { hoyServidor } from '@/lib/zona';
import { getHistorialReserva } from '@/lib/dal';
import { siguienteCodigo, pasilloInfo } from '@/lib/dominio/pasillos';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type { Permiso, Resultado } from '@/lib/types';

/**
 * Alta o edición de una reserva, con sus pagos.
 * Cada parte exige su permiso: crear / editar / cobrar / eliminar (quitar pagos).
 */
export async function guardarReserva(input: GuardarReservaInput): Promise<Resultado<{ id: string }>> {
  const p = guardarReservaInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);
  const { id, campos, pagosNuevos, pagosQuitados, notaInicial } = p.data;

  // Un auto en un pasillo (con cargo a tarifa normal, o sin cargo) lo puede cargar cualquier usuario con área.
  const altaEnPasillo = !id && campos?.pasillo && (campos.tipo === 'sin_cargo' || campos.tarifa === (await tarifaVigente()));
  const necesarios: Permiso[] = [];
  if (!id && !altaEnPasillo) necesarios.push('crear');
  else if (id && campos) necesarios.push('editar');
  if (pagosNuevos.length) necesarios.push('cobrar');
  if (pagosQuitados.length) necesarios.push('eliminar');

  const a = await autorizar();
  if (!a.ok) return a;
  const { supabase, sesion } = a;
  if (necesarios.some((x) => !sesion.permisos.includes(x)))
    return fallo(`Tu área (${sesion.perfil?.area ?? 'sin área'}) no tiene permiso para esto.`);

  let reservaId = id;
  if (!reservaId) {
    if (!campos) return fallo('Faltan los datos del ingreso.');
    const r = campos.pasillo ? await altaPasillo(supabase, campos) : await supabase.from('reservas').insert({ ...campos, pasillo: null, pos_x: null, pos_y: null, estado: 'activa' }).select('id').single();
    if (r.error || !r.data) return fallo(mensajeError(r.error));
    reservaId = r.data.id as string;
    if (notaInicial) await supabase.from('notas').insert({ reserva_id: reservaId, texto: notaInicial });
  } else if (campos) {
    // El lugar dentro de un pasillo se cambia arrastrando (moverEnPasillo); acá no se toca.
    const { pasillo, pos_x, pos_y, ...resto } = campos;
    void pos_x;
    void pos_y;
    const cambios = pasillo ? { ...resto, cochera: undefined } : resto;
    const { error } = await supabase.from('reservas').update(cambios).eq('id', reservaId);
    if (error) return fallo(mensajeError(error));
  }

  if (pagosQuitados.length) {
    const { error } = await supabase.from('pagos').delete().in('id', pagosQuitados).eq('reserva_id', reservaId);
    if (error) return fallo(mensajeError(error));
  }
  if (pagosNuevos.length) {
    // Usuario, área y fecha los fija la base (trigger): no se pueden falsificar.
    const { error } = await supabase.from('pagos').insert(pagosNuevos.map((x) => ({ ...x, reserva_id: reservaId })));
    if (error) return fallo(mensajeError(error));
  }

  refresh();
  return { ok: true, data: { id: reservaId! } };
}

async function tarifaVigente() {
  const supabase = await createClient();
  const { data } = await supabase.from('config').select('tarifa').eq('id', 1).maybeSingle();
  return Number(data?.tarifa ?? 25000);
}

type Campos = NonNullable<ReturnType<typeof guardarReservaInput.parse>['campos']>;

/** Alta en un pasillo: el código (P1-1, PC-2…) se asigna solo, con el primer número libre. */
async function altaPasillo(supabase: SupabaseClient, campos: Campos) {
  const { prefijo } = pasilloInfo(campos.pasillo!);
  let ultimoError: { code?: string; message?: string } | null = null;
  for (let intento = 0; intento < 3; intento++) {
    const { data: usados } = await supabase
      .from('reservas')
      .select('cochera, checkin, checkout, estado')
      .like('cochera', `${prefijo}-%`)
      .neq('estado', 'cancelada')
      .lt('checkin', campos.checkout)
      .gt('checkout', campos.checkin);
    const cochera = siguienteCodigo(campos.pasillo!, usados ?? [], campos.checkin, campos.checkout);
    const r = await supabase.from('reservas').insert({ ...campos, cochera, estado: 'activa' }).select('id').single();
    // Si otro dispositivo tomó el mismo número en el mismo instante, se prueba con el siguiente.
    if (r.error?.code === '23P01') {
      ultimoError = r.error;
      continue;
    }
    return r;
  }
  return { data: null, error: ultimoError };
}

const PERMISO_POR_ACCION: Record<string, Permiso[]> = {
  salida: ['salida'],
  cancelar: ['cancelar'],
  reabrir: ['cancelar'],
  sin_auto: ['cancelar'],
  desbloquear: ['salida', 'cancelar'],
};

/** Salida, cancelación, reapertura, desbloqueo y "suite sin auto". */
export async function cambiarEstado(input: { id: string; accion: string }): Promise<Resultado> {
  const p = cambiarEstadoInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);
  const { id, accion } = p.data;

  const a = await autorizar(...PERMISO_POR_ACCION[accion]);
  if (!a.ok) return a;
  const { supabase } = a;

  const { data: r, error: e1 } = await supabase.from('reservas').select('checkin, checkout, checkout_previsto, estado').eq('id', id).maybeSingle();
  if (e1) return fallo(mensajeError(e1));
  if (!r) return fallo('La reserva ya no existe.');

  const hoy = hoyServidor();
  let patch: Record<string, unknown>;
  switch (accion) {
    case 'salida':
      if (r.estado !== 'activa') return fallo('La reserva no está activa.');
      patch = datosSalida(r, hoy);
      break;
    case 'desbloquear':
      patch = datosDesbloqueo(r, hoy);
      break;
    case 'reabrir':
      patch = { estado: 'activa', salida: null, ...(r.checkout_previsto ? { checkout: r.checkout_previsto, checkout_previsto: null } : {}) };
      break;
    default: // cancelar / sin_auto
      patch = { estado: 'cancelada' };
  }

  const { error } = await supabase.from('reservas').update(patch).eq('id', id);
  if (error) return fallo(mensajeError(error));
  refresh();
  return { ok: true };
}

export async function eliminarReserva(id: string): Promise<Resultado> {
  const a = await autorizar('eliminar');
  if (!a.ok) return a;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fallo('Reserva inválida.');
  const { data: fotos } = await a.supabase.from('fotos').select('ruta').eq('reserva_id', id);
  const { error } = await a.supabase.from('reservas').delete().eq('id', id);
  if (error) return fallo(mensajeError(error));
  if (fotos?.length) {
    try {
      await createAdminClient().storage.from('fotos').remove(fotos.map((f) => f.ruta as string));
    } catch {
      // Sin clave secreta los archivos quedan; la limpieza diaria los borra igual.
    }
  }
  refresh();
  return { ok: true };
}

/** Importación desde Excel (solo Administración). Las filas que chocan con otra reserva se omiten. */
export async function importarReservas(filas: unknown): Promise<Resultado<{ importadas: number; omitidas: number }>> {
  const a = await autorizar('administrar');
  if (!a.ok) return a;
  const p = importarInput.safeParse(filas);
  if (!p.success) return errorDeValidacion(p.error);

  const hoy = hoyServidor();
  let importadas = 0;
  let omitidas = 0;
  for (const f of p.data) {
    if (f.checkout <= f.checkin) {
      omitidas++;
      continue;
    }
    const { abonado, ...campos } = f;
    const fila = { ...campos, tipo: 'normal', estado: f.checkout < hoy ? 'finalizada' : 'activa' };
    let { data, error } = await a.supabase.from('reservas').insert(fila).select('id').single();
    // Si la cochera ya está ocupada en esas fechas, se importa igual pero sin cochera asignada.
    if (error?.code === '23P01' && fila.cochera) ({ data, error } = await a.supabase.from('reservas').insert({ ...fila, cochera: null }).select('id').single());
    if (error || !data) {
      omitidas++;
      continue;
    }
    if (abonado > 0) await a.supabase.from('pagos').insert({ reserva_id: data.id, monto: abonado, medio: 'Importado' });
    importadas++;
  }
  refresh();
  return { ok: true, data: { importadas, omitidas } };
}

/** Últimos cambios de una reserva (para la ficha). */
export async function historialReserva(id: string) {
  const a = await autorizar();
  if (!a.ok || !/^[0-9a-f-]{36}$/i.test(id)) return [];
  return getHistorialReserva(id);
}
