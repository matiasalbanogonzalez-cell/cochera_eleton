import { describe, expect, it } from 'vitest';
import type { Auditoria } from '@/lib/types';
import { accionLegible, detalleLegible, reservaRelacionada } from './auditoria';

const e = (p: Partial<Auditoria>): Auditoria => ({
  id: 1, fecha: '', usuario: null, usuario_nombre: 'M', area: 'Recepción', tabla: 'reservas', accion: 'UPDATE',
  registro_id: 'r1', hab: '39', patente: 'AB1', antes: {}, despues: {}, cambios: null, ...p,
});

describe('registro de cambios', () => {
  it('nombra las acciones', () => {
    expect(accionLegible(e({ accion: 'INSERT' }))).toBe('Alta');
    expect(accionLegible(e({ cambios: { estado: { antes: 'activa', despues: 'finalizada' } } }))).toBe('Salida');
    expect(accionLegible(e({ antes: { tipo: 'suite' }, despues: { tipo: 'sin_cargo' }, cambios: { tipo: { antes: 'suite', despues: 'sin_cargo' } } }))).toBe('Llegó (suite)');
    expect(accionLegible(e({ despues: { tipo: 'bloqueo' }, accion: 'INSERT' }))).toBe('Bloqueo');
    expect(accionLegible(e({ tabla: 'pagos', accion: 'INSERT' }))).toBe('Pago');
    expect(accionLegible(e({ tabla: 'usuarios', accion: 'Usuario creado' }))).toBe('Usuario creado');
  });
  it('describe los cambios campo por campo', () => {
    expect(detalleLegible(e({ cambios: { hab: { antes: '38', despues: '39' }, actualizado: { antes: 1, despues: 2 } } }))).toEqual(['Habitación: 38 → 39']);
    expect(detalleLegible(e({ tabla: 'pagos', accion: 'INSERT', despues: { monto: 10000, medio: 'QR' } }))[0]).toMatch(/10\.000 · QR/);
  });
  it('relaciona pagos con su reserva', () => {
    expect(reservaRelacionada(e({ tabla: 'pagos', despues: { reserva_id: 'r9' } }))).toBe('r9');
  });
});
