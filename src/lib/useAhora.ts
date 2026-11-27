'use client';

import { useEffect, useState } from 'react';

/** Hora actual que se actualiza sola (para los plazos de "corregir/borrar en los primeros minutos"). */
export function useAhora(cadaMs = 30_000) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(t);
  }, [cadaMs]);
  return ahora;
}
