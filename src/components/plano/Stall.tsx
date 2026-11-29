'use client';

import { useState, useTransition } from 'react';
import { cambiarEstado } from '@/app/actions/reservas';
import { fmtCorta, sumarDias } from '@/lib/dominio/fechas';
import { esBloqueo, esSuite, habTexto, money, saldo, tieneNotas } from '@/lib/dominio/reservas';
import type { Reserva } from '@/lib/types';
import { useApp } from '../AppProvider';

interface Props {
  lugar: string;
  reserva?: Reserva;
  /** Ingreso de hoy en esta cochera mientras el auto anterior todavía no salió. */
  siguiente?: Reserva;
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
export function Stall({ lugar, reserva: r, siguiente, bloqueadaFija }: Props) {
  const { dia, abrirReserva, estadoSalidaDe, can, setNota, datos } = useApp();
  const [saliendo, iniciar] = useTransition();
  const [confirmar, setConfirmar] = useState(false);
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
  const sal = estadoSalidaDe(r);
  if (sal) {
    // Ya debía salir y nadie le dio salida: sigue en la cochera, resaltado, con el botón a mano.
    // Es un div (no un botón) porque adentro lleva el botón "Dar salida".
    const leyenda =
      sal === 'sale_hoy' ? `Sale hoy · hasta ${datos.config.hora_salida}` : sal === 'demorado' ? `Demorado · era ${datos.config.hora_salida}` : `Vencido · era ${fmtCorta(r.checkout)}`;
    const darSalida = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!confirmar) {
        setConfirmar(true);
        setTimeout(() => setConfirmar(false), 4000);
        return;
      }
      iniciar(async () => {
        const res = await cambiarEstado({ id: r.id, accion: 'salida' });
        if (!res.ok) setNota(res.error);
        setConfirmar(false);
      });
    };
    return (
      <div
        role="button"
        tabIndex={0}
        className={`stall occ sal-${sal}`}
        onClick={abrir}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), abrir())}
        aria-label={`Cochera ${lugar}: ${r.patente || 'sin patente'}, ${habTexto(r)}. ${leyenda}`}
      >
        {dot}
        <span className="hbx">{r.hab ? <><small>Hab</small>{r.hab}</> : <><small>No</small>aloj.</>}</span>
        {r.patente && <span className="plate">{r.patente}</span>}
        <span className="salt">{leyenda}</span>
        {siguiente ? (
          <span className="sm">Después entra {habTexto(siguiente)}</span>
        ) : (
          r.tipo !== 'sin_cargo' && s > 0 && <span className="debt">Debe {money(s)}</span>
        )}
        {can('salida') && (
          <button type="button" className={`salbtn${confirmar ? ' conf' : ''}`} onClick={darSalida} disabled={saliendo}>
            {saliendo ? 'Guardando…' : confirmar ? '¿Confirmar?' : 'Dar salida'}
          </button>
        )}
        <Num lugar={lugar} />
      </div>
    );
  }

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
