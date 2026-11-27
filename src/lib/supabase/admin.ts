import 'server-only';
import { createClient } from '@supabase/supabase-js';

/**
 * Cliente con la clave SECRETA: saltea RLS. Solo para tareas de administración
 * (crear usuarios, cambiar contraseñas) y siempre después de verificar permisos.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error('Falta SUPABASE_SECRET_KEY en el servidor.');
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
