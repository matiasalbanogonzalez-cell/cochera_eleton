'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { accionLegible, detalleLegible, reservaRelacionada } from '@/lib/dominio/auditoria';
import { fmtFechaHora } from '@/lib/dominio/fechas';
import type { Auditoria } from '@/lib/types';
import { useApp } from './AppProvider';

interface Props {
  cambios: Auditoria[];
  area: string;
  q: string;
  limite: number;
  paso: number;
}

/** Los filtros van en la URL: el servidor hace la búsqueda en la tabla de auditoría. */
export function RegistroCambios({ cambios, area, q, limite, paso }: Props) {
  const { datos, abrirReserva } = useApp();
  const router = useRouter();
  const path = usePathname();
  const [texto, setTexto] = useState(q);
  const [pendiente, iniciar] = useTransition();

  const ir = (p: { area?: string; q?: string; n?: number }) => {
    const sp = new URLSearchParams();
    const a = p.area ?? area, t = p.q ?? texto;
    if (a) sp.set('area', a);
    if (t.trim()) sp.set('q', t.trim());
    if (p.n) sp.set('n', String(p.n));
    iniciar(() => router.replace(`${path}${sp.size ? '?' + sp : ''}`, { scroll: false }));
  };

  useEffect(() => {
    if (texto === q) return;
    const t = setTimeout(() => ir({ q: texto }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  const abrir = (e: Auditoria) => {
    const r = datos.reservas.find((x) => x.id === reservaRelacionada(e));
    if (r) abrirReserva(r);
  };

  return (
    <section className={pendiente ? 'cargando' : ''}>
      <div className="bar">
        <input type="search" placeholder="Buscar por habitación, patente, persona o detalle" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar en el registro" />
        <select className="chip" value={area} onChange={(e) => ir({ area: e.target.value })} aria-label="Filtrar por área">
          <option value="">Todas las áreas</option>
          {datos.areas.map((a) => <option key={a.nombre}>{a.nombre}</option>)}
        </select>
      </div>
      <div className="scroll">
        <table className="stack">
          <thead>
            <tr><th>Fecha y hora</th><th>Persona</th><th>Área</th><th>Acción</th><th>Hab / patente</th><th>Qué cambió</th></tr>
          </thead>
          <tbody>
            {cambios.map((e) => (
              <tr key={e.id} onClick={() => abrir(e)}>
                <td data-l="Fecha" style={{ whiteSpace: 'nowrap' }}>{fmtFechaHora(e.fecha)}</td>
                <td data-l="Persona">{e.usuario_nombre || '—'}</td>
                <td data-l="Área">{e.area || '—'}</td>
                <td data-l="Acción"><b>{accionLegible(e)}</b></td>
                <td data-l="Hab / patente">{e.hab ? `Hab ${e.hab}` : ''} {e.patente ?? ''}</td>
                <td data-l="Qué cambió">
                  {detalleLegible(e).length ? detalleLegible(e).map((d, i) => <div key={i}>{d}</div>) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cambios.length >= limite && (
        <button className="btn" style={{ marginTop: 10 }} onClick={() => ir({ n: limite + paso })}>Ver más</button>
      )}
      <p className="empty">{cambios.length ? `${cambios.length} cambios (los más recientes primero)` : 'No hay cambios con este filtro.'}</p>
    </section>
  );
}
