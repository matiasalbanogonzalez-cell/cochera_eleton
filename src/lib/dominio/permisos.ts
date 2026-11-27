import type { Area, Perfil, Permiso } from '@/lib/types';

/** Permisos efectivos de un perfil: ninguno si está inactivo o sin área. */
export function permisosDe(perfil: Perfil | null, areas: Area[]): Permiso[] {
  if (!perfil?.activo || !perfil.area) return [];
  return areas.find((a) => a.nombre === perfil.area)?.permisos ?? [];
}

export const puede = (permisos: Permiso[], p: Permiso) => permisos.includes(p);
