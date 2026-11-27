'use server';

import { refresh } from 'next/cache';
import { autorizar, errorDeValidacion, fallo, mensajeError } from '@/lib/acciones';
import { moverInput } from '@/lib/esquemas';
import type { Resultado } from '@/lib/types';

/** Mover un auto dentro de un pasillo (o a otro pasillo). Cualquier usuario con área. */
export async function moverEnPasillo(input: unknown): Promise<Resultado> {
  const a = await autorizar();
  if (!a.ok) return a;
  const p = moverInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);
  const { error } = await a.supabase.rpc('mover_en_pasillo', { p_id: p.data.id, p_pasillo: p.data.pasillo, p_x: p.data.x, p_y: p.data.y });
  if (error) return fallo(mensajeError(error));
  refresh();
  return { ok: true };
}
