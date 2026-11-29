'use client';

import { useMemo, useState, useTransition } from 'react';
import { cambiarEstado } from '@/app/actions/reservas';
import { autosEnPasillo, nombrePasillo } from '@/lib/dominio/pasillos';
import { bloqueadasFijas, cocheras, distribucionReal } from '@/lib/dominio/plano';
import { fmtCorta } from '@/lib/dominio/fechas';
import { esBloqueo, esSuite, esVigente, habTexto, money, ocupacion, pendientesDeSalida, presentes, saldo } from '@/lib/dominio/reservas';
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
  const { datos, dia, hoy, can, setNota, estadoSalidaDe } = useApp();
  const { config, reservas } = datos;
  const [, iniciar] = useTransition();
  const [saliendo, setSaliendo] = useState<string | null>(null);

  const ocupadas = useMemo(() => ocupacion(reservas, dia), [reservas, dia]);
  // Hoy también se dibujan los autos que ya debían salir y siguen en la cochera (van primero).
  const enLaCochera = useMemo(() => presentes(reservas, dia, hoy), [reservas, dia, hoy]);
  const porLugar = useMemo(() => {
    const m = new Map<string, Reserva>();
    enLaCochera.forEach((r) => !r.pasillo && r.cochera && !m.has(r.cochera) && m.set(r.cochera, r));
    return m;
  }, [enLaCochera]);
  // Si a una cochera con un auto sin salida le toca otro ingreso hoy, se avisa en la tarjeta.
  const siguientePorLugar = useMemo(() => {
    const m = new Map<string, Reserva>();
    ocupadas.forEach((r) => {
      const actual = !r.pasillo && r.cochera ? porLugar.get(r.cochera) : undefined;
      if (actual && actual.id !== r.id && !m.has(r.cochera!)) m.set(r.cochera!, r);
    });
    return m;
  }, [ocupadas, porLugar]);
  const enPasillo = useMemo(() => {
    const m = new Map<PasilloId, Reserva[]>();
    autosEnPasillo(reservas, dia, hoy).forEach((r) => m.set(r.pasillo!, [...(m.get(r.pasillo!) ?? []), r]));
    return m;
  }, [reservas, dia, hoy]);

  const d = distribucionReal(config);
  const fijas = bloqueadasFijas(config);
  const todas = new Set(cocheras(config));
  const stall = (l: string) => <Stall key={l} lugar={l} reserva={porLugar.get(l)} siguiente={siguientePorLugar.get(l)} bloqueadaFija={fijas.has(l)} />;
  const pasilloDerecha: PasilloId[] = ['1', '2', '3'];

  const entran = reservas.filter((r) => esVigente(r) && !esBloqueo(r) && r.checkin === dia);
  const salenHoy = reservas.filter((r) => esVigente(r) && !esBloqueo(r) && !esSuite(r) && r.checkout === dia);
  // Hoy se suman los que debían salir otro día y nadie les dio salida (primero, más antiguos arriba).
  const vencidos = dia === hoy ? pendientesDeSalida(reservas, hoy).filter((r) => r.checkout < hoy).sort((a, b) => a.checkout.localeCompare(b.checkout)) : [];
  const salen = [...vencidos, ...salenHoy];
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
          <span><i className="dot dsal" />Debe salir hoy</span>
          <span><i className="dot dven" />Demorado / vencido</span>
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
              <>
                {estadoSalidaDe(r) === 'vencido' && <span className="pill venc">Debía salir {fmtCorta(r.checkout)}</span>}
                {estadoSalidaDe(r) === 'demorado' && <span className="pill dem">Demorado</span>}
                {can('salida') && (
                  <button className="mini" disabled={saliendo === r.id} onClick={() => darSalida(r)}>
                    {saliendo === r.id ? 'Guardando…' : 'Dar salida'}
                  </button>
                )}
              </>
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
