'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { moverEnPasillo } from '@/app/actions/pasillo';
import { acomodar, altoNecesario, desdePx, lugarLibre, pasilloInfo, posicionPx, type Medidas, type Punto } from '@/lib/dominio/pasillos';
import { fmtCorta } from '@/lib/dominio/fechas';
import { tieneNotas } from '@/lib/dominio/reservas';
import type { PasilloId, Reserva } from '@/lib/types';
import { useApp } from '../AppProvider';

const MANTENER_MS = 350; // en celular/tablet: mantener apretado para arrastrar
const UMBRAL_PX = 6;

/** Tamaño de un lugar según la pantalla. */
function useMedidas(vertical: boolean, ancho: number): Medidas {
  const [chico, setChico] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 600px)');
    const f = () => setChico(mq.matches);
    f();
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  const base = chico ? { w: 104, h: 84 } : { w: 128, h: 80 };
  if (vertical) return { ancho, w: Math.max(40, ancho), h: chico ? 100 : 92, gap: 6 };
  return { ancho, w: Math.min(base.w, Math.max(60, ancho)), h: base.h, gap: 6 };
}

interface Arrastre {
  id: string;
  dx: number;
  dy: number;
  activo: boolean;
}

/**
 * Un pasillo de la cochera. Inactivo por defecto (línea de puntos).
 * Se toca un punto → aparece "+ Agregar auto" ahí → se abre la ficha.
 * Los autos se pueden arrastrar (en celular, manteniendo apretado) y no se enciman.
 */
export function ZonaPasillo({ id, autos, className = '', entradas = false }: { id: PasilloId; autos: Reserva[]; className?: string; entradas?: boolean }) {
  const { abrirReserva, form, setNota, estadoSalidaDe, datos } = useApp();
  const info = pasilloInfo(id);
  const interior = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  const [nuevo, setNuevo] = useState<Punto | null>(null);
  // Posiciones provisorias mientras el servidor confirma un movimiento.
  // Se descartan solas cuando llegan datos nuevos (cambia la "firma" de los autos).
  const firma = autos.map((a) => `${a.id}:${a.pos_x}:${a.pos_y}`).join('|');
  const [mov, setMov] = useState<{ firma: string; puntos: Record<string, Punto> }>({ firma, puntos: {} });
  const movidos = useMemo(() => (mov.firma === firma ? mov.puntos : {}), [mov, firma]);
  const setMovido = (id: string, p: Punto | null) =>
    setMov((x) => {
      const base = x.firma === firma ? { ...x.puntos } : {};
      if (p) base[id] = p;
      else delete base[id];
      return { firma, puntos: base };
    });
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const evitarClick = useRef(false);
  const m = useMedidas(info.vertical, ancho);

  useLayoutEffect(() => {
    const el = interior.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAncho(el.clientWidth));
    ro.observe(el);
    setAncho(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Al cerrar la ficha, el rectángulo de "Agregar auto" desaparece.
  const [formAntes, setFormAntes] = useState(form);
  if (form !== formAntes) {
    setFormAntes(form);
    if (!form && nuevo) setNuevo(null);
  }

  const puestos = useMemo(() => {
    if (!ancho) return [];
    const conMov = autos.map((a) => (movidos[a.id] ? { ...a, pos_x: movidos[a.id].x, pos_y: movidos[a.id].y } : a));
    return acomodar(conMov, m);
  }, [autos, movidos, m, ancho]);

  const puntos = puestos.map((p) => p.punto);
  const alto = altoNecesario(nuevo ? [...puntos, nuevo] : puntos, m, 0);

  const local = (clientX: number, clientY: number) => {
    const r = interior.current!.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  };

  // Toque en el pasillo: se usa pointerdown/pointerup (no "click") porque en iPhone
  // Safari no manda clicks a zonas que no son botones.
  const toque = useRef<{ x: number; y: number } | null>(null);
  const bajar = (e: React.PointerEvent) => {
    toque.current = (e.target as HTMLElement).closest('.ps') ? null : { x: e.clientX, y: e.clientY };
  };
  const subir = (e: React.PointerEvent) => {
    const t = toque.current;
    toque.current = null;
    if (!t || evitarClick.current || (e.target as HTMLElement).closest('.ps') || !interior.current) return;
    if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) return; // fue un desplazamiento de pantalla
    const { x, y } = local(e.clientX, e.clientY);
    creadoEn.current = Date.now();
    setNuevo(lugarLibre(desdePx(x, y, m), puntos, m));
    // Solo un "+ Agregar auto" a la vez en todo el plano.
    window.dispatchEvent(new CustomEvent('pasillo-nuevo', { detail: id }));
  };

  // El mismo toque que crea el rectángulo no tiene que abrirlo: se ignora el click de los primeros instantes.
  const creadoEn = useRef(0);
  useEffect(() => {
    const otro = (ev: Event) => (ev as CustomEvent<string>).detail !== id && setNuevo(null);
    window.addEventListener('pasillo-nuevo', otro);
    return () => window.removeEventListener('pasillo-nuevo', otro);
  }, [id]);

  const agregar = () => {
    if (!nuevo) return;
    abrirReserva(null, { pasillo: id, pos_x: Math.round(nuevo.x * 1000) / 1000, pos_y: nuevo.y });
  };

  /* ---------- arrastrar ---------- */
  const empezar = (e: React.PointerEvent, a: Reserva) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const tactil = e.pointerType !== 'mouse';
    let activo = false;
    let temporizador: ReturnType<typeof setTimeout> | null = null;

    const activar = () => {
      activo = true;
      el.setPointerCapture?.(e.pointerId);
      setArrastre({ id: a.id, dx: 0, dy: 0, activo: true });
      if (navigator.vibrate) navigator.vibrate(15);
    };
    if (tactil) temporizador = setTimeout(activar, MANTENER_MS);

    // En celular, mientras se arrastra no se desplaza la pantalla.
    const bloquearScroll = (ev: TouchEvent) => activo && ev.preventDefault();
    el.addEventListener('touchmove', bloquearScroll, { passive: false });

    const mover = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!activo) {
        if (Math.hypot(dx, dy) < UMBRAL_PX) return;
        if (tactil) return terminar(); // se movió antes de mantener: es un desplazamiento de pantalla
        activar();
      }
      setArrastre({ id: a.id, dx, dy, activo: true });
    };
    const terminar = (ev?: PointerEvent) => {
      if (temporizador) clearTimeout(temporizador);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', cancelar);
      el.removeEventListener('touchmove', bloquearScroll);
      if (!activo || !ev) {
        setArrastre(null);
        return;
      }
      evitarClick.current = true;
      setTimeout(() => (evitarClick.current = false), 50);
      const actual = puestos.find((p) => p.id === a.id);
      setArrastre(null);
      if (!actual) return;
      const izq = actual.left + (ev.clientX - x0) + m.w / 2;
      const arr = actual.top + (ev.clientY - y0) + m.h / 2;
      const otros = puestos.filter((p) => p.id !== a.id).map((p) => p.punto);
      const destino = lugarLibre(desdePx(izq, arr, m), otros, m);
      setMovido(a.id, destino);
      moverEnPasillo({ id: a.id, pasillo: id, x: Math.round(destino.x * 1000) / 1000, y: destino.y }).then((r) => {
        if (!r.ok) {
          setNota(r.error);
          setMovido(a.id, null);
        }
      });
    };
    const soltar = (ev: PointerEvent) => terminar(ev);
    const cancelar = () => terminar();
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', cancelar);
  };

  const abrir = (a: Reserva) => {
    if (evitarClick.current) return;
    abrirReserva(a);
  };

  const pos = nuevo ? posicionPx(nuevo, m) : null;

  return (
    <div
      className={`zona${info.vertical ? ' vert' : ''} ${className}`}
      onPointerDown={bajar}
      onPointerUp={subir}
      onPointerCancel={() => (toque.current = null)}
      role="group"
      aria-label={`${info.nombre}: tocá para agregar un auto`}
      style={info.vertical ? undefined : { minHeight: `max(calc(var(--H) * ${className.includes('p4') ? 0.95 : 5 / 3}), ${alto + 8}px)` }}
    >
      {entradas && (
        <>
          <span className="ent arr-a"><b>↓</b>Entrada Virgilio</span>
          <span className="ent arr-b">Entrada playa<b>↑</b></span>
        </>
      )}
      <span className="zona-t">{info.nombre}</span>
      {!autos.length && !nuevo && <span className="zona-h">Tocá en el pasillo para agregar un auto</span>}
      <div ref={interior} className="zona-in" style={info.vertical ? { minHeight: alto } : undefined}>
        {puestos.map((a) => {
          const d = arrastre?.id === a.id ? arrastre : null;
          const sal = estadoSalidaDe(a);
          return (
            <button
              key={a.id}
              type="button"
              className={`ps${d ? ' drag' : ''}${sal ? ` sal-${sal}` : ''}`}
              style={{ left: a.left, top: a.top, width: m.w, height: m.h, transform: d ? `translate(${d.dx}px, ${d.dy}px)` : undefined }}
              onPointerDown={(e) => empezar(e, a)}
              onClick={() => abrir(a)}
              onContextMenu={(e) => e.preventDefault()}
              aria-label={`${a.cochera ?? ''} ${a.patente} ${a.hab ? 'habitación ' + a.hab : 'no alojado'} ${a.nombre}`}
            >
              {tieneNotas(a) && <i className="nota-dot" title="Tiene notas" />}
              <span className="ptop">
                <span className="ppat">
                  <i />
                  {a.patente || 's/patente'}
                </span>
                <span className="phab">{a.hab ? <><small>Hab</small>{a.hab}</> : <small>No aloj.</small>}</span>
              </span>
              {sal ? (
                <span className="pnom psal">{sal === 'sale_hoy' ? `Sale hoy · ${datos.config.hora_salida}` : sal === 'demorado' ? 'Demorado' : `Vencido ${fmtCorta(a.checkout)}`}</span>
              ) : (
                <span className="pnom">{a.nombre}</span>
              )}
              <span className="pcod">{a.cochera}</span>
            </button>
          );
        })}
        {nuevo && pos && (
          <button
            type="button"
            className="ps tmp"
            style={{ left: pos.left, top: pos.top, width: m.w, height: m.h }}
            onClick={(e) => {
              e.stopPropagation();
              if (Date.now() - creadoEn.current < 400) return;
              agregar();
            }}
          >
            <b>+</b>Agregar auto
          </button>
        )}
      </div>
    </div>
  );
}
