'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { fmtLarga, noches } from '@/lib/dominio/fechas';
import { abonado, esBloqueo, esSuite, esVigente, money, normPatente, normTexto, saldo, total } from '@/lib/dominio/reservas';
import type { Reserva } from '@/lib/types';
import { useApp } from './AppProvider';

type Filtro = 'hoy' | 'prox' | 'saldo' | 'fin' | 'todas';
const FILTROS: [Filtro, string][] = [
  ['hoy', 'En cochera'],
  ['prox', 'Próximas'],
  ['saldo', 'Con saldo'],
  ['fin', 'Finalizadas'],
  ['todas', 'Todas'],
];
const ESTADO: Record<string, [string, string]> = {
  activa: ['Activa', ''],
  finalizada: ['Finalizada', 'fin'],
  cancelada: ['Cancelada', 'can'],
};

export function ListaReservas({ todas, ventana }: { todas: Reserva[] | null; ventana: number }) {
  const { datos, dia, abrirReserva } = useApp();
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('hoy');
  const base = todas ?? datos.reservas;

  const lista = useMemo(() => {
    const n = normTexto(q);
    const np = normPatente(q);
    return base
      .filter((r) => {
        if (q && !(normTexto(r.hab).includes(n) || (np && normPatente(r.patente).includes(np)) || normTexto(r.nombre).includes(n))) return false;
        if (filtro === 'hoy') return esVigente(r) && r.checkin <= dia && dia < r.checkout;
        if (filtro === 'prox') return r.estado === 'activa' && r.checkin > dia;
        if (filtro === 'saldo') return saldo(r) > 0;
        if (filtro === 'fin') return r.estado === 'finalizada';
        return true;
      })
      .sort((a, b) => b.checkin.localeCompare(a.checkin));
  }, [base, q, filtro, dia]);

  // Si una reserva del historial completo también está en los datos en vivo, se abre la versión en vivo.
  const abrir = (r: Reserva) => abrirReserva(datos.reservas.find((x) => x.id === r.id) ?? r);

  return (
    <section>
      <div className="bar">
        <input type="search" placeholder="Buscar por habitación, patente o nombre" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" />
        {FILTROS.map(([k, l]) => (
          <button key={k} className="chip" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
            {l}
          </button>
        ))}
        {!todas && (
          <Link className="chip" href="/reservas?historial=1" prefetch={false}>
            Cargar historial completo
          </Link>
        )}
      </div>
      <div className="scroll">
        <table className="stack">
          <thead>
            <tr>
              <th>Hab</th><th>Nombre y apellido</th><th>Patente</th><th>Cochera</th><th>Check in</th><th>Check out</th>
              <th className="n">Noches</th><th className="n">Total</th><th className="n">Abonó</th><th className="n">Saldo</th><th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((r) => {
              const s = saldo(r);
              const [et, ec] = ESTADO[r.estado] ?? ESTADO.activa;
              return (
                <tr key={r.id} onClick={() => abrir(r)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && abrir(r)}>
                  <td data-l="Hab"><b>{esBloqueo(r) ? '—' : r.hab || 'No alojado'}</b></td>
                  <td data-l="Nombre">
                    {esBloqueo(r) ? <><b>Bloqueo</b> · {r.nombre}</> : esSuite(r) ? <><b>Reserva suite</b> · {r.nombre}</> : r.nombre}
                    {r.tipo === 'sin_cargo' && <> <span className="sc">Sin cargo</span></>}
                  </td>
                  <td data-l="Patente">{r.patente}</td>
                  <td data-l="Cochera">{r.cochera || '—'}</td>
                  <td data-l="Check in">{fmtLarga(r.checkin)}</td>
                  <td data-l="Check out">{fmtLarga(r.checkout)}</td>
                  <td data-l="Noches" className="n">{noches(r.checkin, r.checkout)}</td>
                  <td data-l="Total" className="n">{money(total(r))}</td>
                  <td data-l="Abonó" className="n">{money(abonado(r))}</td>
                  <td data-l="Saldo" className={`n ${s > 0 ? 'tdebt' : ''}`}>{money(s)}</td>
                  <td data-l="Estado"><span className={`pill ${ec}`}>{et}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="empty">
        {lista.length ? `${lista.length} registro${lista.length > 1 ? 's' : ''}` : 'No hay registros con este filtro.'}
        {!todas && ` Se muestran las reservas activas y las de los últimos ${ventana} días.`}
      </p>
    </section>
  );
}
