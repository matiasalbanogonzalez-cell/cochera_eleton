import { describe, expect, it } from 'vitest';
import type { Config, Reserva } from '@/lib/types';
import { cocheras, distribucionReal, parsearPlano, PLANO_DEFECTO, resumenDelDia, suites } from './plano';
import { saldo } from './reservas';

const cfg: Config = { tarifa: 25000, plano: 'S/N,1,2,3\n35\n34,.,5,4', reservadas: '26, 27', suites: '168, 175', hora_salida: '13:00' };
const r = (p: Partial<Reserva>): Reserva => ({
  id: 'x', hab: '', nombre: 'X', patente: '', vehiculo: '', cochera: '1', checkin: '2026-12-01', checkout: '2026-12-03',
  tarifa: 25000, estado: 'activa', tipo: 'normal', checkout_previsto: null, salida: null, obs: '', creado_por: null, creado: '', pasillo: null, pos_x: null, pos_y: null, pagos: [], notas: [], fotos: 0, ...p,
});

describe('plano', () => {
  it('respeta huecos y columna izquierda', () => {
    expect(parsearPlano(cfg.plano)).toEqual([['S/N', '1', '2', '3'], ['35'], ['34', '', '5', '4']]);
    expect(cocheras(cfg)).toEqual(['S/N', '1', '2', '3', '35', '34', '5', '4']);
  });
  it('suites por defecto', () => {
    expect(suites(cfg)).toEqual(['168', '175']);
  });
});

describe('distribución real', () => {
  it('arma la columna izquierda, los bloques y deja aparte la S/N', () => {
    const d = distribucionReal({ plano: PLANO_DEFECTO });
    expect(d.izquierda).toEqual(['35', '34', '33', '32', '31', '30', '29', '28', '27', '26']);
    expect(d.aparte).toEqual(['S/N']);
    expect(d.bloques).toEqual([
      [['1', '2', '3']],
      [['6', '5', '4'], ['7', '8', '9']],
      [['16', '17', '18'], ['21', '20', '19']],
    ]);
  });
});

describe('resumen del día', () => {
  it('separa ocupadas, suites, bloqueos y pasillo', () => {
    const lista = [
      r({ id: 'a', cochera: '1' }),
      r({ id: 'b', cochera: '2', tipo: 'suite', hab: '168', tarifa: 0 }),
      r({ id: 'c', cochera: '3', tipo: 'bloqueo', tarifa: 0 }),
      r({ id: 'd', cochera: 'P1-1', pasillo: '1' }),
    ];
    const s = resumenDelDia(cfg, lista, '2026-12-01', saldo);
    expect(s).toMatchObject({ total: 8, libres: 5, ocupadas: 1, reservadasSuite: 1, bloqueadas: 1, enPasillos: 1, entran: 3 });
    expect(s.saldoPendiente).toBe(100000);
  });
});
