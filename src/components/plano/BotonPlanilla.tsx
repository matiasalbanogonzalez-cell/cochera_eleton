'use client';

import { useState } from 'react';
import { useApp } from '../AppProvider';

export function BotonPlanilla() {
  const { datos, dia, sesion, setNota } = useApp();
  const [generando, setGenerando] = useState(false);
  const autor = [sesion.perfil?.nombre, sesion.perfil?.area].filter(Boolean).join(' · ');

  const descargar = async () => {
    setGenerando(true);
    try {
      const { descargarPlanilla } = await import('@/lib/planilla');
      await descargarPlanilla(datos, dia, autor);
    } catch {
      setNota('No se pudo generar el PDF. Revisá la conexión e intentá de nuevo.');
    } finally {
      setGenerando(false);
    }
  };

  return (
    <div className="pdfbar">
      <button className="btn y" onClick={descargar} disabled={generando}>
        {generando ? 'Generando…' : 'Descargar planilla PDF'}
      </button>
    </div>
  );
}
