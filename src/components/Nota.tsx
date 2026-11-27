'use client';

import { useApp } from './AppProvider';

export function Nota() {
  const { nota, setNota } = useApp();
  if (!nota) return null;
  return (
    <div className="note" role="status" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <span style={{ flex: 1 }}>{nota}</span>
      <button className="mini" onClick={() => setNota('')} aria-label="Cerrar aviso">✕</button>
    </div>
  );
}
