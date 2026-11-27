'use client';

import { fmtCorta, sumarDias } from '@/lib/dominio/fechas';
import { esBloqueo, esSuite, money, saldo, tieneNotas } from '@/lib/dominio/reservas';
import type { Reserva } from '@/lib/types';
import { useApp } from '../AppProvider';

interface Props {
  lugar: string;
  reserva?: Reserva;
  bloqueadaFija?: boolean;
}

function Num({ lugar }: { lugar: string }) {
  return (
    <span className="num">
      <small>{lugar.startsWith('P') ? 'Lugar' : 'Cochera'}</small>
      {lugar}
    </span>
  );
}

/** Un lugar del plano: libre, ocupado, bloqueado, reservado para suite o del pasillo. */
export function Stall({ lugar, reserva: r, bloqueadaFija }: Props) {
  const { dia, abrirReserva } = useApp();
  const style = undefined;
  const dot = r && tieneNotas(r) ? <i className="nota-dot" title="Tiene notas" /> : null;
  const nueva = () => abrirReserva(null, { cochera: lugar });
  const abrir = () => r && abrirReserva(r);

  if (!r) {
    return (
      <button className={`stall ${bloqueadaFija ? 'resv' : 'free'}`} style={style} onClick={nueva} aria-label={`Cochera ${lugar} ${bloqueadaFija ? 'bloqueada' : 'libre'}`}>
        <span className="hbx" />
        <span className="st-l">{bloqueadaFija ? 'Bloqueada' : 'Libre'}</span>
        <Num lugar={lugar} />
      </button>
    );
  }

  if (esSuite(r))
    return (
      <button className="stall rsv" style={style} onClick={abrir}>
        {dot}
        <span className="hbx"><small>Hab</small>{r.hab}</span>
        <span className="st-l">Reservada · suite</span>
        {r.nombre && !/^Suite /.test(r.nombre) && <span className="nm">{r.nombre}</span>}
        <span className="out">{r.checkin > dia ? `Llega ${fmtCorta(r.checkin)}` : 'Esperando el auto'}</span>
        <span className="out">Sale {fmtCorta(r.checkout)}</span>
        <Num lugar={lugar} />
      </button>
    );

  if (esBloqueo(r))
    return (
      <button className="stall resv" style={style} onClick={abrir}>
        {dot}
        <span className="hbx" />
        <span className="st-l">Bloqueada</span>
        {r.nombre && r.nombre !== 'Bloqueada' && <span className="nm">{r.nombre}</span>}
        <span className="out">Hasta {fmtCorta(sumarDias(r.checkout, -1))}</span>
        <Num lugar={lugar} />
      </button>
    );

  const s = saldo(r);
  const saleManiana = r.checkout === sumarDias(dia, 1);
  return (
    <button className="stall occ" style={style} onClick={abrir}>
      {dot}
      <span className="hbx">{r.hab ? <><small>Hab</small>{r.hab}</> : <><small>No</small>aloj.</>}</span>
      {r.patente && <span className="plate">{r.patente}</span>}
      {r.nombre && <span className="nm">{r.nombre}</span>}
      {r.vehiculo && <span className="sm veh">{r.vehiculo}</span>}
      <span className={`out${saleManiana ? ' today' : ''}`}>Sale {fmtCorta(r.checkout)}</span>
      {r.tipo === 'sin_cargo' ? <span className="sc">Sin cargo</span> : s > 0 && <span className="debt">Debe {money(s)}</span>}
      <Num lugar={lugar} />
    </button>
  );
}
