'use client';

export default function ErrorGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="login">
      <div className="lcard">
        <b className="lt">Algo salió mal</b>
        <span className="ls">No se pudieron cargar los datos. Revisá la conexión a internet y probá de nuevo.</span>
        {error.digest && <p className="empty">Código: {error.digest}</p>}
        <button className="primary" onClick={reset}>Reintentar</button>
      </div>
    </div>
  );
}
