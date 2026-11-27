'use client';

import { useEffect, useState, useTransition } from 'react';
import { cambiarClave, crearUsuario } from '@/app/actions/usuarios';

function generarClave() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const a = new Uint32Array(10);
  crypto.getRandomValues(a);
  return [...a].map((n) => c[n % c.length]).join('');
}

interface Props {
  /** null = usuario nuevo; con datos = cambiar su contraseña. */
  usuario: { id: string; nombre: string; email: string } | null;
  areas: string[];
  onCerrar: () => void;
}

export function FormUsuario({ usuario, areas, onCerrar }: Props) {
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [area, setArea] = useState('');
  const [clave, setClave] = useState(generarClave);
  const [error, setError] = useState('');
  const [listo, setListo] = useState(false);
  const [copiado, setCopiado] = useState('');
  const [pendiente, iniciar] = useTransition();

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onCerrar]);

  const usuarioEmail = usuario ? usuario.email : email.trim().toLowerCase();

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    iniciar(async () => {
      const res = usuario
        ? await cambiarClave({ id: usuario.id, password: clave.trim() })
        : await crearUsuario({ nombre: nombre.trim(), email: usuarioEmail, password: clave.trim(), area: area || null });
      if (res.ok) setListo(true);
      else setError(res.error);
    });
  };

  const copiar = async () => {
    const txt = `Sistema de cochera · Hotel Eleton\nIngresá en: ${location.origin}\nUsuario: ${usuarioEmail}\nContraseña: ${clave.trim()}`;
    try {
      await navigator.clipboard.writeText(txt);
      setCopiado('Copiado ✓');
    } catch {
      setCopiado('No se pudo copiar');
    }
  };

  return (
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="mh">
          <h2>{listo ? (usuario ? 'Contraseña cambiada' : 'Usuario creado') : usuario ? `Nueva contraseña · ${usuario.nombre || usuario.email}` : 'Nuevo usuario'}</h2>
          <button className="btn" onClick={onCerrar} aria-label="Cerrar">✕</button>
        </div>
        {listo ? (
          <>
            <div className="calc" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
              <div><small>Usuario (email)</small><b style={{ fontSize: 18, overflowWrap: 'anywhere' }}>{usuarioEmail}</b></div>
              <div><small>Contraseña</small><b style={{ fontSize: 20, letterSpacing: '.5px' }}>{clave.trim()}</b></div>
              {!usuario && <div><small>Área</small><b style={{ fontSize: 18 }}>{area || 'Sin área'}</b></div>}
            </div>
            <p className="empty">Pasale estos datos a la persona (por ejemplo por WhatsApp). Cuando cierres esta ventana la contraseña no se vuelve a mostrar.</p>
            <div className="acts">
              <button type="button" className="btn" onClick={copiar}>{copiado || 'Copiar datos'}</button>
              <button type="button" className="btn y" onClick={onCerrar}>Listo</button>
            </div>
          </>
        ) : (
          <form className="form" autoComplete="off" onSubmit={enviar}>
            {!usuario && (
              <>
                <label>
                  Nombre y apellido
                  <input value={nombre} onChange={(e) => setNombre(e.target.value)} required placeholder="Ej: Juan Pérez" autoFocus />
                </label>
                <label>
                  Email (es su usuario)
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="Ej: valet1@eletonresort.com" />
                </label>
                <label className="full">
                  Área
                  <select value={area} onChange={(e) => setArea(e.target.value)}>
                    <option value="">Sin área (no ve nada)</option>
                    {areas.map((a) => <option key={a}>{a}</option>)}
                  </select>
                </label>
              </>
            )}
            <label className="full">
              Contraseña
              <input type="text" minLength={8} required value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" spellCheck={false} autoFocus={!!usuario} />
            </label>
            <p className="full empty">
              Mínimo 8 caracteres. Se muestra para que se la pases a la persona.
              {!usuario && ' El email no necesita existir de verdad: es solo el nombre de usuario.'}
            </p>
            <p className="err" role="alert">{error}</p>
            <div className="acts">
              <button type="button" className="btn" onClick={() => setClave(generarClave())}>Generar otra</button>
              <button type="submit" className="btn y" disabled={pendiente}>
                {pendiente ? 'Guardando…' : usuario ? 'Cambiar contraseña' : 'Crear usuario'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
