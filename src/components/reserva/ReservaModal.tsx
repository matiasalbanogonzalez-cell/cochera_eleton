'use client';

import { useEffect } from 'react';
import { useApp } from '../AppProvider';
import { FormReserva } from './FormReserva';

export function ReservaModal() {
  const { form, reservaAbierta, cerrarReserva } = useApp();

  useEffect(() => {
    if (!form) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && cerrarReserva();
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', esc);
      document.body.style.overflow = '';
    };
  }, [form, cerrarReserva]);

  if (!form) return null;
  return (
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && cerrarReserva()}>
      <div className="modal" role="dialog" aria-modal="true">
        {form.id && !reservaAbierta ? (
          <p className="vacio">Cargando…</p>
        ) : (
          <FormReserva
            key={form.id ?? `nuevo-${form.preset?.cochera ?? form.preset?.pasillo ?? ''}`}
            reserva={reservaAbierta}
            preset={form.preset}
            recienCreada={form.recienCreada}
          />
        )}
      </div>
    </div>
  );
}
