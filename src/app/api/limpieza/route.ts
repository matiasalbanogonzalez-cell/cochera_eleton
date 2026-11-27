import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { sumarDias } from '@/lib/dominio/fechas';
import { hoyServidor } from '@/lib/zona';

/**
 * Limpieza diaria: borra las fotos de autos que salieron hace más de 30 días.
 * La llama Vercel Cron (ver vercel.json) con el encabezado Authorization: Bearer CRON_SECRET.
 */
const DIAS = 30;

export async function GET(req: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  const admin = createAdminClient();
  const limite = sumarDias(hoyServidor(), -DIAS);
  const { data, error } = await admin
    .from('fotos')
    .select('id, ruta, reservas!inner(estado, checkout, salida)')
    .limit(1000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const vencidas = (data ?? []).filter((f) => {
    const r = (Array.isArray(f.reservas) ? f.reservas[0] : f.reservas) as { estado: string; checkout: string; salida: string | null } | null;
    if (!r || r.estado === 'activa') return false;
    const fin = r.salida ? r.salida.slice(0, 10) : r.checkout;
    return fin < limite;
  });
  if (!vencidas.length) return NextResponse.json({ borradas: 0 });

  const archivos = await admin.storage.from('fotos').remove(vencidas.map((f) => f.ruta as string));
  if (archivos.error) return NextResponse.json({ error: archivos.error.message }, { status: 500 });
  const filas = await admin.from('fotos').delete().in('id', vencidas.map((f) => f.id as string));
  if (filas.error) return NextResponse.json({ error: filas.error.message }, { status: 500 });
  return NextResponse.json({ borradas: vencidas.length });
}
