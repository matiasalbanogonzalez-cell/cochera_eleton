import Link from 'next/link';

export default function NoEncontrado() {
  return (
    <div className="login">
      <div className="lcard">
        <b className="lt">Página no encontrada</b>
        <span className="ls">La dirección no existe.</span>
        <Link className="primary" href="/" style={{ textAlign: 'center', textDecoration: 'none', padding: '10px' }}>Ir al plano</Link>
      </div>
    </div>
  );
}
