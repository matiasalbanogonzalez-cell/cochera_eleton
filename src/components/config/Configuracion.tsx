'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { guardarAjustes } from '@/app/actions/config';
import { useApp } from '../AppProvider';
import { RolesYPersonal } from './RolesYPersonal';
import { SeccionExcel } from './SeccionExcel';

export function Configuracion() {
  const { datos, can } = useApp();
  const admin = can('administrar');
  const c = datos.config;
  const [tarifa, setTarifa] = useState(String(c.tarifa));
  const [suites, setSuites] = useState(c.suites);
  const [horaSalida, setHoraSalida] = useState(c.hora_salida);
  const [plano, setPlano] = useState(c.plano);
  const [reservadas, setReservadas] = useState(c.reservadas);
  const [msg, setMsg] = useState<{ ajustes?: string; plano?: string }>({});
  const [pendiente, iniciar] = useTransition();

  const guardar = (donde: 'ajustes' | 'plano') =>
    iniciar(async () => {
      setMsg({});
      const res = await guardarAjustes({ tarifa: +tarifa || 25000, plano: plano.trim(), reservadas: reservadas.trim(), suites: suites.trim(), hora_salida: horaSalida || '13:00' });
      setMsg({ [donde]: res.ok ? 'Guardado.' : res.error });
    });

  return (
    <section>
      <div className="cfgh">
        <Link className="btn" href="/">← Volver</Link>
        <h2>Configuración</h2>
      </div>
      {!admin && <p className="note">Solo Administración puede cambiar los ajustes, el plano y los roles.</p>}
      <div className={`set${pendiente ? ' cargando' : ''}`}>
        <div className="card">
          <h3>Tarifa, suites y salida</h3>
          <label>
            Valor por noche ($)
            <input type="number" min={0} step={500} inputMode="numeric" value={tarifa} onChange={(e) => setTarifa(e.target.value)} disabled={!admin} />
          </label>
          <label>
            Suites presidenciales (cochera incluida sin cargo)
            <input value={suites} onChange={(e) => setSuites(e.target.value)} placeholder="Ej: 168, 175" disabled={!admin} />
          </label>
          <label>
            Hora límite de salida (checkout)
            <input type="time" value={horaSalida} onChange={(e) => setHoraSalida(e.target.value)} disabled={!admin} />
          </label>
          <p className="empty">El día del checkout el auto figura como &quot;Sale hoy&quot;; pasada esta hora, como &quot;Demorado&quot;, hasta que alguien le da salida.</p>
          <button className="btn y" onClick={() => guardar('ajustes')} disabled={!admin}>Guardar ajustes</button>
          <p className="empty">{msg.ajustes}</p>
        </div>
        <div className="card">
          <h3>Plano de cocheras</h3>
          <p>
            Igual que la planilla de guardia: cada línea es un renglón. El primer valor es la columna de la izquierda y los siguientes son los tres
            casilleros de la derecha. Usá un punto (.) para dejar un hueco. La cantidad de lugares define el cupo total.
          </p>
          <label>
            <textarea className="mono" rows={12} value={plano} onChange={(e) => setPlano(e.target.value)} disabled={!admin} aria-label="Plano de cocheras" />
          </label>
          <label>
            Cocheras bloqueadas, se ven en rojo (separadas por coma)
            <input value={reservadas} onChange={(e) => setReservadas(e.target.value)} placeholder="Ej: 26, 27" disabled={!admin} />
          </label>
          <button className="btn y" onClick={() => guardar('plano')} disabled={!admin}>Guardar distribución</button>
          <p className="empty">{msg.plano}</p>
        </div>
        <RolesYPersonal />
        <SeccionExcel />
      </div>
    </section>
  );
}
