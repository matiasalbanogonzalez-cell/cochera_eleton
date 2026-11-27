'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { logout } from '@/app/actions/auth';
import { useApp } from './AppProvider';

const iniciales = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';

function useModoOscuro(): [boolean, () => void] {
  // El menú solo se dibuja al abrirlo (ya en el navegador), así que se puede leer el DOM al iniciar.
  const [oscuro, setOscuro] = useState(() => typeof document !== 'undefined' && document.documentElement.dataset.modo === 'oscuro');
  const alternar = () => {
    const nuevo = !oscuro;
    if (nuevo) document.documentElement.dataset.modo = 'oscuro';
    else delete document.documentElement.dataset.modo;
    try {
      localStorage.setItem('cc.modo', JSON.stringify(nuevo ? 'oscuro' : 'claro'));
    } catch {}
    setOscuro(nuevo);
  };
  return [oscuro, alternar];
}

export function UserMenu() {
  const { sesion } = useApp();
  const [abierto, setAbierto] = useState(false);
  const [oscuro, alternarModo] = useModoOscuro();
  const ref = useRef<HTMLDivElement>(null);
  const nombre = sesion.perfil?.nombre || sesion.email;
  const area = sesion.perfil?.area;

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setAbierto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  const areaTxt = area ? area : <span className="ro">Sin área asignada</span>;
  return (
    <div className="um" ref={ref}>
      <button className="umb" onClick={() => setAbierto(!abierto)} aria-haspopup="menu" aria-expanded={abierto} aria-label="Menú de usuario">
        <span className="av">{iniciales(nombre)}</span>
        <span className="umt">
          <b>{nombre}</b>
          <small>{areaTxt}</small>
        </span>
        <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {abierto && (
        <div className="umm" role="menu">
          <div className="umh">
            <span className="av">{iniciales(nombre)}</span>
            <div>
              <b>{nombre}</b>
              <small>{areaTxt}</small>
              <small>{sesion.email}</small>
            </div>
          </div>
          <button className="mi" role="menuitemcheckbox" aria-checked={oscuro} onClick={alternarModo}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
            <span>Modo oscuro</span>
            <i className="sw" aria-hidden="true" />
          </button>
          <Link className="mi" role="menuitem" href="/configuracion" onClick={() => setAbierto(false)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></svg>
            <span>Configuración</span>
          </Link>
          <hr />
          <form action={logout}>
            <button className="mi out" role="menuitem" type="submit">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
              <span>Cerrar sesión</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
