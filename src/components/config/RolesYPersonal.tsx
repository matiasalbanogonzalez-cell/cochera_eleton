'use client';

import { useState, useTransition } from 'react';
import { guardarRolesYPersonal } from '@/app/actions/config';
import { PERMISO_LABEL, PERMISOS_VISIBLES, type Permiso } from '@/lib/types';
import { useApp } from '../AppProvider';
import { FormUsuario } from './FormUsuario';

export function RolesYPersonal() {
  const { datos, sesion, can } = useApp();
  const admin = can('administrar');
  const nombresArea = datos.areas
    .map((a) => a.nombre)
    .sort((a, b) => (a === 'Administración' ? -1 : b === 'Administración' ? 1 : a.localeCompare(b)));

  const [permisos, setPermisos] = useState<Record<string, Permiso[]>>(() => Object.fromEntries(datos.areas.map((a) => [a.nombre, a.permisos])));
  const [personal, setPersonal] = useState(() => [...datos.perfiles].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '')));
  const [msg, setMsg] = useState('');
  const [usuario, setUsuario] = useState<{ id: string; nombre: string; email: string } | null | undefined>(undefined);
  const [pendiente, iniciar] = useTransition();

  const alternar = (area: string, p: Permiso) =>
    setPermisos((x) => ({ ...x, [area]: x[area]?.includes(p) ? x[area].filter((y) => y !== p) : [...(x[area] ?? []), p] }));
  const cambiarPersona = (id: string, cambio: Partial<{ nombre: string; area: string | null; activo: boolean }>) =>
    setPersonal((x) => x.map((p) => (p.id === id ? { ...p, ...cambio } : p)));

  const guardar = () =>
    iniciar(async () => {
      setMsg('Guardando…');
      const res = await guardarRolesYPersonal({
        areas: nombresArea.map((nombre) => ({ nombre, permisos: permisos[nombre] ?? [] })),
        perfiles: personal.map((p) => ({ id: p.id, nombre: p.nombre.trim(), area: p.area || null, activo: p.activo })),
      });
      setMsg(res.ok ? 'Guardado.' : res.error);
    });

  return (
    <div className="card wide">
      <h3>Roles y permisos por área</h3>
      <div className="scroll">
        <table className="rt">
          <thead>
            <tr>
              <th>Área</th>
              {PERMISOS_VISIBLES.map((p) => <th key={p}>{PERMISO_LABEL[p]}</th>)}
            </tr>
          </thead>
          <tbody>
            {nombresArea.map((a) => (
              <tr key={a}>
                <td>{a}</td>
                {PERMISOS_VISIBLES.map((p) => (
                  <td key={p}>
                    <input
                      type="checkbox"
                      aria-label={`${a}: ${PERMISO_LABEL[p]}`}
                      checked={(permisos[a] ?? []).includes(p)}
                      onChange={() => alternar(a, p)}
                      disabled={!admin || (a === 'Administración' && p === 'administrar')}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ marginTop: 18 }}>Personal</h3>
      <p>
        Creá las cuentas con <b>+ Nuevo usuario</b>: elegís nombre, email, contraseña y área, y la persona ya puede entrar. Con <b>Contraseña</b> le
        ponés una nueva si se la olvida. Si alguien deja de trabajar, desmarcá <b>Activo</b> y deja de ver todo al instante.
      </p>
      {admin && (
        <button className="btn y" style={{ marginBottom: 6 }} onClick={() => setUsuario(null)}>+ Nuevo usuario</button>
      )}
      <div>
        {personal.length ? (
          personal.map((p) => {
            const yo = p.id === sesion.userId;
            return (
              <div className="st" key={p.id}>
                <input type="text" value={p.nombre} onChange={(e) => cambiarPersona(p.id, { nombre: e.target.value })} aria-label="Nombre" disabled={!admin} />
                <small style={{ flex: '1 1 160px' }}>{p.email}{yo && ' · vos'}</small>
                <select value={p.area ?? ''} onChange={(e) => cambiarPersona(p.id, { area: e.target.value || null })} aria-label="Área" disabled={!admin || yo}>
                  <option value="">Sin área</option>
                  {nombresArea.map((a) => <option key={a}>{a}</option>)}
                </select>
                <label className="ck">
                  <input type="checkbox" checked={p.activo} onChange={(e) => cambiarPersona(p.id, { activo: e.target.checked })} disabled={!admin || yo} /> Activo
                </label>
                {admin && (
                  <button type="button" className="mini" onClick={() => setUsuario({ id: p.id, nombre: p.nombre, email: p.email })}>Contraseña</button>
                )}
              </div>
            );
          })
        ) : (
          <p className="empty">No hay usuarios.</p>
        )}
      </div>
      {admin && (
        <button className="btn y" style={{ marginTop: 10 }} onClick={guardar} disabled={pendiente}>Guardar roles y personal</button>
      )}
      <p className="empty">{msg}</p>
      {usuario !== undefined && <FormUsuario usuario={usuario} areas={nombresArea} onCerrar={() => setUsuario(undefined)} />}
    </div>
  );
}
