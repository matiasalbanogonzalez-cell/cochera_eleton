import { z } from 'zod';
import { MEDIOS, PASILLO_IDS, PERMISOS } from '@/lib/types';
import { esFechaValida } from '@/lib/dominio/fechas';
import { HAB_VALIDA } from '@/lib/dominio/reservas';

const fecha = z.string().refine(esFechaValida, 'Fecha inválida.');
const texto = (max: number) => z.string().trim().max(max, `Máximo ${max} caracteres.`);

export const camposReserva = z
  .object({
    tipo: z.enum(['normal', 'sin_cargo', 'bloqueo', 'suite']),
    nombre: texto(120).min(1, 'Completá el nombre y apellido.'),
    hab: texto(12).refine((v) => v === '' || HAB_VALIDA.test(v), 'En habitación va solo el número (ej: 39 o 33/34).'),
    patente: texto(20).transform((v) => v.toUpperCase()),
    vehiculo: texto(80),
    cochera: texto(10).nullable().transform((v) => v || null),
    checkin: fecha,
    checkout: fecha,
    tarifa: z.number().min(0).max(10_000_000),
    obs: texto(500),
    pasillo: z.enum(PASILLO_IDS).nullable().default(null),
    pos_x: z.number().min(0).max(1).nullable().default(null),
    pos_y: z.number().min(0).max(200).nullable().default(null),
  })
  .refine((r) => r.checkout > r.checkin, { message: 'El check out tiene que ser posterior al check in.', path: ['checkout'] })
  .refine((r) => !['bloqueo', 'suite'].includes(r.tipo) || r.cochera, { message: 'Elegí una cochera.', path: ['cochera'] })
  .refine((r) => !r.pasillo || r.tipo === 'normal' || r.tipo === 'sin_cargo', { message: 'En un pasillo solo van autos.', path: ['tipo'] })
  .transform((r) => (r.tipo === 'normal' ? r : { ...r, tarifa: 0 }));

export const guardarReservaInput = z.object({
  id: z.uuid().optional(),
  campos: camposReserva.optional(),
  pagosNuevos: z
    .array(z.object({ monto: z.number().positive('El monto tiene que ser mayor a 0.').max(100_000_000), medio: z.enum(MEDIOS) }))
    .max(20)
    .default([]),
  pagosQuitados: z.array(z.uuid()).max(50).default([]),
  /** Nota opcional al cargar un ingreso nuevo. */
  notaInicial: texto(1000).optional(),
});
export type GuardarReservaInput = z.input<typeof guardarReservaInput>;

export const cambiarEstadoInput = z.object({
  id: z.uuid(),
  accion: z.enum(['salida', 'cancelar', 'reabrir', 'desbloquear', 'sin_auto']),
});

export const ajustesInput = z.object({
  tarifa: z.number().min(0).max(10_000_000),
  plano: texto(4000).min(1, 'El plano no puede quedar vacío.'),
  reservadas: texto(500),
  suites: texto(200),
  hora_salida: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora de salida inválida.'),
});

export const moverInput = z.object({
  id: z.uuid(),
  pasillo: z.enum(PASILLO_IDS),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(200),
});

export const notaInput = z.object({
  reservaId: z.uuid(),
  texto: texto(1000).min(1, 'Escribí la nota.'),
});
export const corregirNotaInput = z.object({ id: z.uuid(), texto: texto(1000).min(1, 'La nota no puede quedar vacía.') });

export const rolesYPersonalInput = z.object({
  areas: z.array(z.object({ nombre: texto(60), permisos: z.array(z.enum(PERMISOS)) })).max(30),
  perfiles: z.array(z.object({ id: z.uuid(), nombre: texto(120), area: z.string().nullable(), activo: z.boolean() })).max(500),
});

const clave = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(72);

export const crearUsuarioInput = z.object({
  nombre: texto(120).min(1, 'Falta el nombre.'),
  email: z.email('El email no es válido.').transform((v) => v.trim().toLowerCase()),
  password: clave,
  area: z.string().nullable(),
});

export const cambiarClaveInput = z.object({ id: z.uuid(), password: clave });

export const filaImportada = z.object({
  hab: z.string(),
  nombre: z.string().min(1),
  patente: z.string(),
  vehiculo: z.string(),
  cochera: z.string().nullable(),
  checkin: fecha,
  checkout: fecha,
  tarifa: z.number().min(0),
  obs: z.string(),
  abonado: z.number().min(0),
});
export const importarInput = z.array(filaImportada).max(5000);
