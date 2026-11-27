'use client';

import { useState, useTransition } from 'react';
import { agregarNota, borrarNota, corregirNota } from '@/app/actions/notas';
import { fmtFechaHora } from '@/lib/dominio/fechas';
import type { Nota, Reserva } from '@/lib/types';
import { useAhora } from '@/lib/useAhora';
import { useApp } from '../AppProvider';

const MINUTOS_EDICION = 10;
const editable = (n: Nota, userId: string, ahora: number) => n.usuario === userId && ahora - new Date(n.creado).getTime() < MINUTOS_EDICION * 60_000;

/** Notas del auto: varias, con quién y cuándo. Se agregan con un botón. */
export function Notas({ reserva }: { reserva: Reserva }) {
  const { sesion, can } = useApp();
  const ahora = useAhora();
  const [texto, setTexto] = useState('');
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null);
  const [error, setError] = useState('');
  const [pendiente, iniciar] = useTransition();

  const correr = (fn: () => Promise<{ ok: boolean; error?: string }>, despues?: () => void) =>
    iniciar(async () => {
      setError('');
      const r = await fn();
      if (r.ok) despues?.();
      else setError(r.error ?? 'No se pudo guardar la nota.');
    });

  const agregar = () => texto.trim() && correr(() => agregarNota({ reservaId: reserva.id, texto }), () => setTexto(''));

  return (
    <div className={`sec${pendiente ? ' cargando' : ''}`}>
      <h4>
        {reserva.notas.length > 0 && <i className="dot dnota" />}
        Notas{reserva.notas.length ? ` (${reserva.notas.length})` : ''}
      </h4>
      {reserva.obs?.trim() && (
        <div className="nt">
          <small>Observaciones anteriores</small>
          {reserva.obs}
        </div>
      )}
      {reserva.notas.map((n) => {
        const propia = editable(n, sesion.userId, ahora);
        if (editando?.id === n.id)
          return (
            <div className="nt" key={n.id}>
              <textarea className="fe" rows={2} maxLength={1000} value={editando.texto} onChange={(e) => setEditando({ id: n.id, texto: e.target.value })} autoFocus />
              <div className="nt-acc">
                <button type="button" className="mini" onClick={() => correr(() => corregirNota(editando), () => setEditando(null))}>Guardar</button>
                <button type="button" className="mini" onClick={() => setEditando(null)}>Cancelar</button>
              </div>
            </div>
          );
        return (
          <div className="nt" key={n.id}>
            <small>
              {n.usuario_nombre || '—'} · {n.area || '—'} · {fmtFechaHora(n.creado)}
              {n.editado && ' · corregida'}
            </small>
            {n.texto}
            {(propia || can('administrar')) && (
              <div className="nt-acc">
                {propia && <button type="button" className="mini" onClick={() => setEditando({ id: n.id, texto: n.texto })}>Corregir</button>}
                <button type="button" className="mini" onClick={() => correr(() => borrarNota(n.id))}>Borrar</button>
              </div>
            )}
          </div>
        );
      })}
      <div className="addn">
        <textarea
          className="fe"
          rows={2}
          maxLength={1000}
          placeholder="Escribí una nota…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && agregar()}
          aria-label="Nueva nota"
        />
        <button type="button" className="btn y" onClick={agregar} disabled={!texto.trim() || pendiente}>Agregar nota</button>
      </div>
      {error && <p className="err">{error}</p>}
    </div>
  );
}
