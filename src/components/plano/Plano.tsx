'use client';

import { useMemo, useState, useTransition } from 'react';
import { cambiarEstado } from '@/app/actions/reservas';
import { autosEnPasillo, nombrePasillo } from '@/lib/dominio/pasillos';
import { bloqueadasFijas, cocheras, distribucionReal } from '@/lib/dominio/plano';
import { esBloqueo, esSuite, esVigente, habTexto, money, ocupacion, saldo } from '@/lib/dominio/reservas';
import type { PasilloId, Reserva } from '@/lib/types';
import { useApp } from '../AppProvider';
import { BotonPlanilla } from './BotonPlanilla';
import { Stall } from './Stall';
import { ZonaPasillo } from './ZonaPasillo';

function Item({ r, extra }: { r: Reserva; extra?: React.ReactNode }) {
  const { abrirReserva } = useApp();
  const s = saldo(r);
  const lugar = r.pasillo ? ` · ${nombrePasillo(r.pasillo)} (${r.cochera})` : r.cochera ? ` · Cochera ${r.cochera}` : '';
  return (
    <div className="li">
      <div className="grow">
        <b>{habTexto(r)}</b>
        {r.patente && ` · ${r.patente}`}
        <small>
          {r.nombre}
          {lugar}
          {s > 0 && ` · Debe ${money(s)}`}
        </small>
      </div>
      {extra}
      <button className="mini" onClick={() => abrirReserva(r)}>Ver</button>
    </div>
  );
}

function Lista({ titulo, lista, vacio, extra }: { titulo: string; lista: Reserva[]; vacio: string; extra?: (r: Reserva) => React.ReactNode }) {
  return (
    <div className="card">
      <h3>{titulo} ({lista.length})</h3>
      {lista.length ? lista.map((r) => <Item key={r.id} r={r} extra={extra?.(r)} />) : <p className="empty">{vacio}</p>}
    </div>
  );
}

/** Plano con la distribución real de la cochera: columna izquierda, pasillo central y bloques con sus pasillos. */
export function Plano() {
  const { datos, dia, can, setNota } = useApp();
  const { config, reservas } = datos;
  const [, iniciar] = useTransition();
  const [saliendo, setSaliendo] = useState<string | null>(null);

  const ocupadas = useMemo(() => ocupacion(reservas, dia), [reservas, dia]);
  const porLugar = useMemo(() => {
    const m = new Map<string, Reserva>();
    ocupadas.forEach((r) => !r.pasillo && r.cochera && !m.has(r.cochera) && m.set(r.cochera, r));
    return m;
  }, [ocupadas]);
  const enPasillo = useMemo(() => {
    const m = new Map<PasilloId, Reserva[]>();
    autosEnPasillo(reservas, dia).forEach((r) => m.set(r.pasillo!, [...(m.get(r.pasillo!) ?? []), r]));
    return m;
  }, [reservas, dia]);

  const d = distribucionReal(config);
  const fijas = bloqueadasFijas(config);
  const todas = new Set(cocheras(config));
  const stall = (l: string) => <Stall key={l} lugar={l} reserva={porLugar.get(l)} bloqueadaFija={fijas.has(l)} />;
  const pasilloDerecha: PasilloId[] = ['1', '2', '3'];

  const entran = reservas.filter((r) => esVigente(r) && !esBloqueo(r) && r.checkin === dia);
  const salen = reservas.filter((r) => esVigente(r) && !esBloqueo(r) && !esSuite(r) && r.checkout === dia);
  const sinCochera = ocupadas.filter((r) => !esBloqueo(r) && !r.pasillo && (!r.cochera || !todas.has(r.cochera)));

  const darSalida = (r: Reserva) => {
    setSaliendo(r.id);
    iniciar(async () => {
      const res = await cambiarEstado({ id: r.id, accion: 'salida' });
      if (!res.ok) setNota(res.error);
      setSaliendo(null);
    });
  };

  return (
    <section>
      <div className="tools">
        <div className="legend">
          <span><i className="dot f" />Libre</span>
          <span><i className="dot o" />Ocupada</span>
          <span><i className="dot b" />Bloqueada</span>
          <span><i className="dot r" />Reservada suite</span>
          <span><i className="dot pz" />Pasillo</span>
          <span><i className="dot dnota" />Tiene notas</span>
        </div>
      </div>

      <div className="real">
        <div className="col">
          {d.izquierda.map(stall)}
          <ZonaPasillo id="4" autos={enPasillo.get('4') ?? []} className="p4" />
        </div>
        <ZonaPasillo id="central" autos={enPasillo.get('central') ?? []} entradas />
        <div className="col">
          {d.bloques.map((bloque, i) => (
            <div key={i}>
              <div className="blk">{bloque.flatMap((fila) => fila.map((l, j) => (l ? stall(l) : <span key={`h${i}-${j}`} />)))}</div>
              {pasilloDerecha[i] && <ZonaPasillo id={pasilloDerecha[i]} autos={enPasillo.get(pasilloDerecha[i]) ?? []} />}
            </div>
          ))}
        </div>
      </div>

      {d.aparte.length > 0 && (
        <div className="aparte">
          {d.aparte.map(stall)}
          <span>Sin ubicación fija en el plano</span>
        </div>
      )}

      <div className="side">
        <Lista titulo="Entran este día" lista={entran} vacio="Sin ingresos cargados." />
        <Lista
          titulo="Salen este día"
          lista={salen}
          vacio="Sin salidas."
          extra={(r) =>
            r.estado === 'activa' ? (
              can('salida') && (
                <button className="mini" disabled={saliendo === r.id} onClick={() => darSalida(r)}>
                  {saliendo === r.id ? 'Guardando…' : 'Dar salida'}
                </button>
              )
            ) : (
              <span className="pill fin">Salió</span>
            )
          }
        />
        {sinCochera.length > 0 && <Lista titulo="Sin cochera asignada" lista={sinCochera} vacio="" />}
      </div>
      <BotonPlanilla />
    </section>
  );
}
