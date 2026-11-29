// Tipos del dominio. Reflejan las tablas de supabase/migrations.

export const PERMISOS = [
  'pasillo',
  'crear',
  'editar',
  'cobrar',
  'salida',
  'cancelar',
  'eliminar',
  'exportar',
  'administrar',
] as const;
export type Permiso = (typeof PERMISOS)[number];
/** Permisos que se muestran en la tabla de roles ("pasillo" quedó sin uso: cualquiera agrega autos al pasillo). */
export const PERMISOS_VISIBLES = PERMISOS.filter((p) => p !== 'pasillo');

export const PERMISO_LABEL: Record<Permiso, string> = {
  pasillo: 'Pasillo (sin uso)',
  crear: 'Cargar ingresos',
  editar: 'Modificar datos',
  cobrar: 'Registrar pagos',
  salida: 'Dar salida',
  cancelar: 'Cancelar o reabrir',
  eliminar: 'Eliminar y quitar pagos',
  exportar: 'Descargar Excel',
  administrar: 'Ajustes y personal',
};

export type Estado = 'activa' | 'finalizada' | 'cancelada';
export type Tipo = 'normal' | 'sin_cargo' | 'bloqueo' | 'suite';

export const TIPO_LABEL: Record<Tipo, string> = {
  normal: 'Con cargo',
  sin_cargo: 'Sin cargo',
  bloqueo: 'Bloqueo',
  suite: 'Reserva suite',
};

export const MEDIOS = ['FP', 'Efectivo', 'Tarjeta', 'Débito', 'QR', 'Transferencia', 'Cargo a la habitación'] as const;

export interface Pago {
  id: string;
  reserva_id: string;
  monto: number;
  medio: string;
  area: string;
  usuario: string | null;
  fecha: string;
}

export interface Reserva {
  id: string;
  hab: string;
  nombre: string;
  patente: string;
  vehiculo: string;
  cochera: string | null;
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD (exclusivo: noche anterior es la última)
  tarifa: number;
  estado: Estado;
  tipo: Tipo;
  checkout_previsto: string | null;
  salida: string | null;
  obs: string;
  creado_por: string | null;
  creado: string;
  /** Si el auto está en un pasillo: cuál y en qué posición (null = cochera). */
  pasillo: PasilloId | null;
  pos_x: number | null;
  pos_y: number | null;
  pagos: Pago[];
  notas: Nota[];
  /** Cantidad de fotos (las imágenes se piden solo al tocar "Ver fotos"). */
  fotos: number;
}

export const PASILLO_IDS = ['central', '1', '2', '3', '4'] as const;
export type PasilloId = (typeof PASILLO_IDS)[number];

export interface Nota {
  id: string;
  reserva_id: string;
  texto: string;
  usuario: string | null;
  usuario_nombre: string;
  area: string;
  creado: string;
  editado: string | null;
}

export interface Foto {
  id: string;
  reserva_id: string;
  usuario: string | null;
  usuario_nombre: string;
  area: string;
  creado: string;
  /** Link temporal para verla (vence a los pocos minutos). */
  url: string;
}

export interface Area {
  nombre: string;
  permisos: Permiso[];
}

export interface Perfil {
  id: string;
  nombre: string;
  email: string;
  area: string | null;
  activo: boolean;
}

export interface Config {
  tarifa: number;
  plano: string;
  reservadas: string;
  suites: string;
  /** Hora límite de salida del día del checkout (HH:MM). Después, el auto figura como demorado. */
  hora_salida: string;
}

export interface Auditoria {
  id: number;
  fecha: string;
  usuario: string | null;
  usuario_nombre: string;
  area: string;
  tabla: string;
  accion: string;
  registro_id: string | null;
  hab: string | null;
  patente: string | null;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  cambios: Record<string, { antes: unknown; despues: unknown }> | null;
}

export interface Datos {
  reservas: Reserva[];
  config: Config;
  areas: Area[];
  perfiles: Perfil[];
}

export interface Sesion {
  userId: string;
  email: string;
  perfil: Perfil | null;
  permisos: Permiso[];
}

/** Resultado estándar de las server actions. */
export type Resultado<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
