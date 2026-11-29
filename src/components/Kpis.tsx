'use client';

import { resumenDelDia } from '@/lib/dominio/plano';
import { money, saldo } from '@/lib/dominio/reservas';
import { useApp } from './AppProvider';

export function Kpis() {
  const { datos, dia, hoy } = useApp();
  const s = resumenDelDia(datos.config, datos.reservas, dia, saldo, hoy);
  const items: { label: React.ReactNode; valor: string | number; clase?: string }[] = [
    { label: <><i className="dot f" />Libres</>, valor: `${s.libres} / ${s.total}` },
    { label: <><i className="dot o" />Ocupadas</>, valor: s.ocupadas },
    ...(s.reservadasSuite ? [{ label: <><i className="dot r" />Reservadas suite</>, valor: s.reservadasSuite }] : []),
    { label: <><i className="dot b" />Bloqueadas</>, valor: s.bloqueadas },
    ...(s.enPasillos ? [{ label: <><i className="dot p" />En pasillos</>, valor: s.enPasillos }] : []),
    { label: 'Entran', valor: s.entran },
    { label: 'Salen', valor: s.salen },
    ...(s.pendientes ? [{ label: <><i className="dot dven" />Sin dar salida</>, valor: s.pendientes, clase: 'd' }] : []),
    { label: 'Saldo pendiente', valor: money(s.saldoPendiente), clase: s.saldoPendiente > 0 ? 'd' : '' },
  ];
  return (
    <section className="kpis" aria-label="Resumen del día">
      {items.map((k, i) => (
        <div className="kpi" key={i}>
          <small>{k.label}</small>
          <b className={k.clase}>{k.valor}</b>
        </div>
      ))}
    </section>
  );
}
