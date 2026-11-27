import { describe, expect, it } from 'vitest';
import type { Reserva } from '@/lib/types';
import { abonado, conflictos, datosDesbloqueo, datosSalida, habituales, ocupacion, saldo, total, ultimoIngreso, validarReserva } from './reservas';

const base: Reserva = {
  id: 'a', hab: '39', nombre: 'Ana Pérez', patente: 'AB123CD', vehiculo: 'Gol', cochera: '35',
  checkin: '2026-12-01', checkout: '2026-12-04', tarifa: 25000, estado: 'activa', tipo: 'normal',
  checkout_previsto: null, salida: null, obs: '', creado_por: null, creado: '', pasillo: null, pos_x: null, pos_y: null, pagos: [], notas: [], fotos: 0,
};
const r = (p: Partial<Reserva>): Reserva => ({ ...base, ...p });
const lugares = ['1', '2', '35'];
const form = (p: Partial<Parameters<typeof validarReserva>[0]> = {}) => ({
  tipo: 'normal' as const, nombre: 'Juan', hab: '12', patente: 'XX999YY', checkin: '2026-12-02', checkout: '2026-12-03', cochera: '1', ...p,
});

describe('importes', () => {
  it('calcula total, abonado y saldo', () => {
    const x = r({ pagos: [{ id: 'p', reserva_id: 'a', monto: 30000, medio: 'Efectivo', area: '', usuario: null, fecha: '' }] });
    expect(total(x)).toBe(75000);
    expect(abonado(x)).toBe(30000);
    expect(saldo(x)).toBe(45000);
  });
  it('una reserva cancelada no tiene saldo', () => {
    expect(saldo(r({ estado: 'cancelada' }))).toBe(0);
  });
  it('sin cargo: tarifa 0 → saldo 0', () => {
    expect(saldo(r({ tipo: 'sin_cargo', tarifa: 0 }))).toBe(0);
  });
});

describe('ocupación por noche', () => {
  const lista = [r({}), r({ id: 'b', estado: 'cancelada', cochera: '1' })];
  it('ocupa desde el check in hasta la noche anterior al check out', () => {
    expect(ocupacion(lista, '2026-12-01').map((x) => x.id)).toEqual(['a']);
    expect(ocupacion(lista, '2026-12-03').map((x) => x.id)).toEqual(['a']);
    expect(ocupacion(lista, '2026-12-04')).toHaveLength(0);
  });
  it('no cuenta las canceladas', () => {
    expect(ocupacion(lista, '2026-12-02').some((x) => x.id === 'b')).toBe(false);
  });
});

describe('conflictos de cochera', () => {
  it('detecta superposición y permite entrar el día de salida', () => {
    expect(conflictos([base], '35', '2026-12-03', '2026-12-05')).toHaveLength(1);
    expect(conflictos([base], '35', '2026-12-04', '2026-12-05')).toHaveLength(0);
  });
  it('ignora la propia reserva al editar', () => {
    expect(conflictos([base], '35', '2026-12-01', '2026-12-04', 'a')).toHaveLength(0);
  });
});

describe('validación', () => {
  it('solo el nombre es obligatorio', () => {
    expect(validarReserva(form({ hab: '', patente: '' }), [], lugares)).toBe('');
    expect(validarReserva(form({ nombre: '  ' }), [], lugares)).toMatch(/nombre/);
  });
  it('habitación: solo números', () => {
    expect(validarReserva(form({ hab: 'Go' }), [], lugares)).toMatch(/solo el número/);
    expect(validarReserva(form({ hab: '33/34' }), [], lugares)).toBe('');
  });
  it('fechas', () => {
    expect(validarReserva(form({ checkout: '2026-12-02' }), [], lugares)).toMatch(/posterior/);
  });
  it('cochera ocupada, bloqueada o reservada para suite', () => {
    expect(validarReserva(form({ cochera: '35' }), [base], lugares)).toMatch(/ocupada por Hab 39/);
    expect(validarReserva(form({ cochera: '35' }), [r({ tipo: 'bloqueo', nombre: 'En reparación' })], lugares)).toMatch(/bloqueada \(En reparación\)/);
    expect(validarReserva(form({ cochera: '35' }), [r({ tipo: 'suite', hab: '168' })], lugares)).toMatch(/suite Hab 168/);
  });
  it('sin cupo', () => {
    const llenas = lugares.map((c, i) => r({ id: `x${i}`, cochera: c, patente: `P${i}` }));
    expect(validarReserva(form({ cochera: null, patente: '' }), llenas, lugares)).toMatch(/No hay cupo/);
    // en un pasillo sí entra, y los autos en pasillo no ocupan cupo de cocheras
    expect(validarReserva(form({ cochera: null, patente: '', pasillo: '1' }), llenas, lugares)).toBe('');
    expect(validarReserva(form({ cochera: null, patente: '' }), [...llenas.slice(1), r({ id: 'p', cochera: 'P1-1', pasillo: '1', patente: 'X' })], lugares)).toBe('');
  });
  it('patente duplicada en las mismas fechas', () => {
    expect(validarReserva(form({ patente: 'ab-123 cd', cochera: '2' }), [base], lugares)).toMatch(/ya tiene una reserva/);
  });
  it('bloqueo y suite exigen cochera', () => {
    expect(validarReserva(form({ tipo: 'bloqueo', cochera: null }), [], lugares)).toMatch(/bloquear/);
    expect(validarReserva(form({ tipo: 'suite', cochera: null }), [], lugares)).toMatch(/suite/);
  });
});

describe('salida y desbloqueo', () => {
  it('salida anticipada acorta el check out', () => {
    expect(datosSalida(base, '2026-12-02')).toMatchObject({ estado: 'finalizada', checkout: '2026-12-02', checkout_previsto: '2026-12-04' });
    expect(datosSalida(base, '2026-12-04').checkout).toBeUndefined();
  });
  it('desbloquear antes de empezar cancela; en curso finaliza hoy', () => {
    expect(datosDesbloqueo(base, '2026-12-01')).toEqual({ estado: 'cancelada' });
    expect(datosDesbloqueo(base, '2026-12-02')).toMatchObject({ estado: 'finalizada', checkout: '2026-12-02' });
  });
});

describe('habituales', () => {
  const lista = [
    r({ id: '1', nombre: 'José López', patente: 'OLD111', checkin: '2026-01-01', checkout: '2026-01-02', tipo: 'sin_cargo' }),
    r({ id: '2', nombre: 'Jose Lopez', patente: 'NEW222', checkin: '2026-06-01', checkout: '2026-06-02', tipo: 'sin_cargo' }),
    r({ id: '3', nombre: 'En reparación', tipo: 'bloqueo' }),
  ];
  it('lista nombres sin repetir y sin bloqueos', () => {
    expect(habituales(lista)).toEqual(['Jose Lopez', 'Ana Pérez'].filter((n) => lista.some((x) => x.nombre === n)));
  });
  it('trae el último ingreso ignorando tildes y mayúsculas', () => {
    expect(ultimoIngreso(lista, 'JOSÉ LÓPEZ')?.patente).toBe('NEW222');
  });
});
