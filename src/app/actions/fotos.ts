'use server';

import { refresh } from 'next/cache';
import { autorizar, fallo, mensajeError } from '@/lib/acciones';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Foto, Resultado } from '@/lib/types';

const UUID = /^[0-9a-f-]{36}$/i;
const MAX_BYTES = 3 * 1024 * 1024;
const TIPOS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' };

/**
 * Fotos de un auto (hasta 5). Sirven de prueba ante un reclamo, por eso:
 *  - fecha, hora y autor los pone la base;
 *  - quien la subió la puede borrar en los primeros 5 minutos; después, solo Administración.
 * Las imágenes son privadas: se ven con links temporales.
 */
export async function subirFoto(formData: FormData): Promise<Resultado> {
  const a = await autorizar();
  if (!a.ok) return a;
  const reservaId = String(formData.get('reservaId') ?? '');
  const archivo = formData.get('archivo');
  if (!UUID.test(reservaId)) return fallo('Reserva inválida.');
  if (!(archivo instanceof File) || !archivo.size) return fallo('Elegí una foto.');
  const ext = TIPOS[archivo.type];
  if (!ext) return fallo('El archivo tiene que ser una foto (JPG, PNG o WebP).');
  if (archivo.size > MAX_BYTES) return fallo('La foto es demasiado grande.');

  const { count } = await a.supabase.from('fotos').select('id', { count: 'exact', head: true }).eq('reserva_id', reservaId);
  if ((count ?? 0) >= 5) return fallo('Ya hay 5 fotos para este auto.');

  const ruta = `${reservaId}/${crypto.randomUUID()}.${ext}`;
  const subida = await a.supabase.storage.from('fotos').upload(ruta, archivo, { contentType: archivo.type, upsert: false });
  if (subida.error) return fallo(`No se pudo subir la foto: ${subida.error.message}`);

  const { error } = await a.supabase.from('fotos').insert({ reserva_id: reservaId, ruta });
  if (error) {
    try {
      await createAdminClient().storage.from('fotos').remove([ruta]);
    } catch {}
    return fallo(mensajeError(error));
  }
  refresh();
  return { ok: true };
}

export async function listarFotos(reservaId: string): Promise<Resultado<Foto[]>> {
  const a = await autorizar();
  if (!a.ok) return a;
  if (!UUID.test(reservaId)) return fallo('Reserva inválida.');
  const { data, error } = await a.supabase
    .from('fotos')
    .select('id, reserva_id, ruta, usuario, usuario_nombre, area, creado')
    .eq('reserva_id', reservaId)
    .order('creado');
  if (error) return fallo(mensajeError(error));
  if (!data?.length) return { ok: true, data: [] };
  const firmadas = await a.supabase.storage.from('fotos').createSignedUrls(
    data.map((f) => f.ruta as string),
    60 * 10,
  );
  if (firmadas.error) return fallo('No se pudieron cargar las fotos.');
  const urls = new Map(firmadas.data.map((x) => [x.path, x.signedUrl]));
  return {
    ok: true,
    data: data.map(({ ruta, ...f }) => ({ ...(f as Omit<Foto, 'url'>), url: urls.get(ruta as string) ?? '' })),
  };
}

export async function borrarFoto(id: string): Promise<Resultado> {
  const a = await autorizar();
  if (!a.ok) return a;
  if (!UUID.test(id)) return fallo('Foto inválida.');
  const { data, error } = await a.supabase.from('fotos').delete().eq('id', id).select('ruta');
  if (error) return fallo(mensajeError(error));
  if (!data?.length) return fallo('Solo podés borrar tus fotos durante los primeros 5 minutos. Después, solo Administración.');
  try {
    await createAdminClient().storage.from('fotos').remove(data.map((f) => f.ruta as string));
  } catch {
    // Sin la clave secreta el archivo queda guardado, pero ya no aparece en el sistema.
  }
  refresh();
  return { ok: true };
}
