'use client';

import { useActionState } from 'react';
import { login, type EstadoLogin } from '@/app/actions/auth';

export function LoginForm() {
  const [estado, accion, enviando] = useActionState<EstadoLogin, FormData>(login, {});
  return (
    <form className="lcard" action={accion}>
      <div className="logo" aria-hidden="true">P</div>
      <b className="lt">Cochera cubierta</b>
      <span className="ls">Hotel Eleton · Ingresá con tu usuario</span>
      <label>
        Email
        <input type="email" name="email" autoComplete="username" required />
      </label>
      <label>
        Contraseña
        <input type="password" name="password" autoComplete="current-password" required />
      </label>
      <button type="submit" className="primary" disabled={enviando}>
        {enviando ? 'Ingresando…' : 'Ingresar'}
      </button>
      {estado.error && <p className="err">{estado.error}</p>}
      <p className="empty">Las cuentas las crea Administración. Si olvidaste la contraseña, pedile que te la restablezca.</p>
    </form>
  );
}
