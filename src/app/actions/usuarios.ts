'use server';

import { refresh } from 'next/cache';
import { autorizar, errorDeValidacion, fallo } from '@/lib/acciones';
import { cambiarClaveInput, crearUsuarioInput } from '@/lib/esquemas';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Resultado, Sesion } from '@/lib/types';

/**
 * Crear usuarios y cambiar contraseñas. Corre en el servidor con la clave
 * secreta (SUPABASE_SECRET_KEY), que nunca llega al navegador.
 * Solo Administración.
 */

async function auditar(sesion: Sesion, accion: string, detalle: string[], id: string) {
  const admin = createAdminClient();
  await admin.from('auditoria').insert({
    usuario: sesion.userId,
    usuario_nombre: sesion.perfil?.nombre ?? sesion.email,
    area: sesion.perfil?.area ?? '',
    tabla: 'usuarios',
    accion,
    registro_id: id,
    despues: { detalle },
  });
}

export async function crearUsuario(input: unknown): Promise<Resultado<{ id: string }>> {
  const a = await autorizar('administrar');
  if (!a.ok) return a;
  const p = crearUsuarioInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);
  const { nombre, email, password, area } = p.data;

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return fallo(e instanceof Error ? e.message : 'Falta configurar la clave secreta.');
  }

  if (area) {
    const { data } = await admin.from('areas').select('nombre').eq('nombre', area).maybeSingle();
    if (!data) return fallo('Esa área no existe.');
  }

  const { data: creado, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { nombre } });
  if (error || !creado?.user) {
    const m = error?.message ?? 'No se pudo crear el usuario.';
    return fallo(/already|registered|exists/i.test(m) ? 'Ya existe un usuario con ese email.' : m);
  }
  const id = creado.user.id;
  const { error: e2 } = await admin.from('perfiles').upsert({ id, email, nombre, area, activo: true }, { onConflict: 'id' });
  if (e2) return fallo(`Se creó la cuenta pero no se pudo asignar el área: ${e2.message}`);

  await auditar(a.sesion, 'Usuario creado', [`${nombre} (${email})`, `Área: ${area ?? 'sin área'}`], id);
  refresh();
  return { ok: true, data: { id } };
}

export async function cambiarClave(input: unknown): Promise<Resultado> {
  const a = await autorizar('administrar');
  if (!a.ok) return a;
  const p = cambiarClaveInput.safeParse(input);
  if (!p.success) return errorDeValidacion(p.error);

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return fallo(e instanceof Error ? e.message : 'Falta configurar la clave secreta.');
  }
  const { data: perfil } = await admin.from('perfiles').select('nombre, email').eq('id', p.data.id).maybeSingle();
  if (!perfil) return fallo('Ese usuario no existe.');
  const { error } = await admin.auth.admin.updateUserById(p.data.id, { password: p.data.password });
  if (error) return fallo(error.message);
  await auditar(a.sesion, 'Contraseña restablecida', [`${perfil.nombre} (${perfil.email})`], p.data.id);
  return { ok: true };
}
