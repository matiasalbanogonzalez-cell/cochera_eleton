'use client';

import { sumarDias } from '@/lib/dominio/fechas';
import { useApp } from './AppProvider';
import { UserMenu } from './UserMenu';

export function Header() {
  const { dia, setDia, hoy, can, abrirReserva } = useApp();
  return (
    <header className="top">
      <div className="brand">
        <div className="logo" aria-hidden="true">P</div>
        <div>
          <small>Hotel Eleton</small>
          <b>Cochera cubierta</b>
        </div>
      </div>
      <div className="daynav">
        <button className="ic" onClick={() => setDia(sumarDias(dia, -1))} aria-label="Día anterior">‹</button>
        <input type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Fecha" />
        <button className="ic" onClick={() => setDia(sumarDias(dia, 1))} aria-label="Día siguiente">›</button>
        <button className="ghost" onClick={() => setDia(hoy)}>Hoy</button>
      </div>
      {can('crear') && (
        <button className="primary" onClick={() => abrirReserva(null)}>+ Nuevo<span className="lg"> ingreso</span></button>
      )}
      <UserMenu />
    </header>
  );
}
