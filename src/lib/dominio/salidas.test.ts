import { describe, expect, it } from 'vitest';
import type { Reserva } from '@/lib/types';
import { estadoSalida, pendientesDeSalida, presentes } from './reservas';
import { autosEnPasillo } from './pasillos';

const base: Reserva = {
  id: 'a', hab: '214', nombre: 'Juan', patente: 'AB123CD', vehiculo: '', cochera: '7',
  checkin: '2026-11-28', checkout: '2026-11-29', tarifa: 25000, estado: 'activa', tipo: 'normal',
  checkout_previsto: null, salida: null, obs: '', creado_por: null, creado: '', pasillo: null, pos_x: null, pos_y: null, pagos: [], notas: [], fotos: 0,
};
const r = (p: Partial<Reserva>): Reserva => ({ ...base, ...p });

describe('autos sin dar salida', () => {
  it('el día del checkout sigue en la cochera hasta que alguien le da salida', () => {
    expect(presentes([base], '2026-11-29', '2026-11-29').map((x) => x.id)).toEqual(['a']);
    expect(presentes([r({ estado: 'finalizada' })], '2026-11-29', '2026-11-29')).toEqual([]);
  });
  it('solo se agregan mirando el día de hoy (otro día: noches pagas)', () => {
    expect(presentes([base], '2026-11-30', '2026-11-29')).toEqual([]);
    expect(presentes([base], '2026-11-29')).toEqual([]);
  });
  it('días después sigue figurando como vencido', () => {
    expect(pendientesDeSalida([base], '2026-12-02')).toHaveLength(1);
    expect(estadoSalida(base, '2026-12-02', '09:00', '13:00')).toBe('vencido');
  });
  it('sale hoy antes de la hora límite, demorado después', () => {
    expect(estadoSalida(base, '2026-11-29', '12:59', '13:00')).toBe('sale_hoy');
    expect(estadoSalida(base, '2026-11-29', '13:00', '13:00')).toBe('demorado');
  });
  it('no aplica a bloqueos, suites, canceladas ni estadías en curso', () => {
    expect(estadoSalida(r({ tipo: 'bloqueo' }), '2026-11-29', '14:00', '13:00')).toBeNull();
    expect(estadoSalida(r({ tipo: 'suite' }), '2026-11-29', '14:00', '13:00')).toBeNull();
    expect(estadoSalida(r({ estado: 'cancelada' }), '2026-11-29', '14:00', '13:00')).toBeNull();
    expect(estadoSalida(base, '2026-11-28', '14:00', '13:00')).toBeNull();
  });
  it('sin cargo también se resalta', () => {
    expect(estadoSalida(r({ tipo: 'sin_cargo' }), '2026-11-29', '14:00', '13:00')).toBe('demorado');
  });
  it('el que no salió va primero aunque otro entre hoy a la misma cochera', () => {
    const nuevo = r({ id: 'b', checkin: '2026-11-29', checkout: '2026-11-30' });
    expect(presentes([nuevo, base], '2026-11-29', '2026-11-29').map((x) => x.id)).toEqual(['a', 'b']);
  });
  it('autos de pasillo sin salida siguen en el pasillo', () => {
    const p = r({ pasillo: '1', cochera: 'P1-1' });
    expect(autosEnPasillo([p], '2026-11-29', '2026-11-29')).toHaveLength(1);
    expect(autosEnPasillo([p], '2026-11-29')).toHaveLength(0);
  });
});
