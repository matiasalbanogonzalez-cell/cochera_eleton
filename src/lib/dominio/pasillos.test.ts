import { describe, expect, it } from 'vitest';
import { acomodar, altoNecesario, desdePx, lugarLibre, siguienteCodigo } from './pasillos';

const m = { ancho: 600, w: 120, h: 80, gap: 8 };

describe('códigos de pasillo', () => {
  it('usa el primer número libre en esas fechas', () => {
    const r = (cochera: string, checkin = '2026-12-01', checkout = '2026-12-03', estado: 'activa' | 'cancelada' = 'activa') => ({ cochera, checkin, checkout, estado });
    expect(siguienteCodigo('1', [], '2026-12-01', '2026-12-02')).toBe('P1-1');
    expect(siguienteCodigo('1', [r('P1-1'), r('P1-3')], '2026-12-01', '2026-12-02')).toBe('P1-2');
    expect(siguienteCodigo('central', [r('PC-1', '2026-11-20', '2026-11-25')], '2026-12-01', '2026-12-02')).toBe('PC-1');
    expect(siguienteCodigo('1', [r('P1-1', '2026-12-01', '2026-12-03', 'cancelada')], '2026-12-01', '2026-12-02')).toBe('P1-1');
    expect(siguienteCodigo('2', [r('P1-1')], '2026-12-01', '2026-12-02')).toBe('P2-1');
  });
});

describe('posición en el pasillo', () => {
  it('convierte el toque en un punto centrado y dentro del pasillo', () => {
    expect(desdePx(60, 40, m)).toEqual({ x: 0, y: 0 });
    expect(desdePx(600, 40, m).x).toBe(1);
    expect(desdePx(-50, -50, m)).toEqual({ x: 0, y: 0 });
  });
  it('si el lugar está ocupado busca el libre más cercano sin encimarse', () => {
    const p = lugarLibre({ x: 0, y: 0 }, [{ x: 0, y: 0 }], m);
    expect(p).not.toEqual({ x: 0, y: 0 });
    // queda a la derecha en la misma fila, no abajo
    expect(p.y).toBe(0);
    expect(p.x * (m.ancho - m.w)).toBeGreaterThanOrEqual(m.w + m.gap);
  });
  it('acomoda autos que se enciman en una pantalla angosta', () => {
    const angosto = { ...m, ancho: 200 };
    const puestos = acomodar(
      [
        { id: 'a', pos_x: 0, pos_y: 0 },
        { id: 'b', pos_x: 1, pos_y: 0 },
      ],
      angosto,
    );
    const [a, b] = puestos;
    expect(Math.abs(a.left - b.left) >= angosto.w + angosto.gap || Math.abs(a.top - b.top) >= angosto.h + angosto.gap).toBe(true);
    expect(altoNecesario(puestos.map((p) => p.punto), angosto, 100)).toBeGreaterThan(100);
  });
});
