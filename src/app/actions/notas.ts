'use server';

import { refresh } from 'next/cache';
import { autorizar, errorDeValidacion, fallo, mensajeError } from '@/lib/acciones';
import { corregirNotaInput, notaInput } from '@/lib/esquemas';
import type { Resultado } from '@/lib/types';

/**
 * Notas de un auto. Quién y cuándo los pone la base.
 * Cada uno corrige o borra las suyas en los primeros 10 minutos; Administración borra cualquiera.
 */
export async function agregarNota(input: unknown): Promise<Resultado> {
  const a = await autorizar();
  if (!a.ok) return a;
  const p = notaInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);
  const { error } = await a.supabase.from('notas').insert({ reserva_id: p.data.reservaId, texto: p.data.texto });
  if (error) return fallo(mensajeError(error));
  refresh();
  return { ok: true };
}

export async function corregirNota(input: unknown): Promise<Resultado> {
  const a = await autorizar();
  if (!a.ok) return a;
  const p = corregirNotaInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);
  const { data, error } = await a.supabase.from('notas').update({ texto: p.data.texto }).eq('id', p.data.id).select('id');
  if (error) return fallo(mensajeError(error));
  if (!data?.length) return fallo('Solo podés corregir tus notas durante los primeros 10 minutos.');
  refresh();
  return { ok: true };
}

export async function borrarNota(id: string): Promise<Resultado> {
  const a = await autorizar();
  if (!a.ok) return a;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fallo('Nota inválida.');
  const { data, error } = await a.supabase.from('notas').delete().eq('id', id).select('id');
  if (error) return fallo(mensajeError(error));
  if (!data?.length) return fallo('Solo podés borrar tus notas durante los primeros 10 minutos.');
  refresh();
  return { ok: true };
}
