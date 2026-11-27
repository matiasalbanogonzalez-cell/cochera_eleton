'use client';

import { useEffect, useRef } from 'react';
import { MAX_FOTOS } from './Fotos';

export interface FotoNueva {
  archivo: File;
  /** Vista previa local (no se sube hasta guardar). */
  url: string;
}

/**
 * Fotos en un ingreso nuevo: se eligen antes de guardar y se suben junto con el ingreso.
 * (Así, si hay tiempo, todo se carga en una sola vez.)
 */
export function FotosNuevas({ fotos, setFotos }: { fotos: FotoNueva[]; setFotos: (f: FotoNueva[]) => void }) {
  const camara = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const actuales = useRef(fotos);
  useEffect(() => {
    actuales.current = fotos;
  }, [fotos]);
  // Al cerrar la ficha se liberan las vistas previas.
  useEffect(() => () => actuales.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  const agregar = (lista: FileList | null) => {
    const nuevas = Array.from(lista ?? [])
      .slice(0, MAX_FOTOS - fotos.length)
      .map((a) => ({ archivo: a, url: URL.createObjectURL(a) }));
    setFotos([...fotos, ...nuevas]);
  };
  const quitar = (f: FotoNueva) => {
    URL.revokeObjectURL(f.url);
    setFotos(fotos.filter((x) => x !== f));
  };

  return (
    <div className="sec">
      <h4>Fotos{fotos.length ? ` (${fotos.length})` : ''}</h4>
      <div className="fotos-bar">
        {fotos.length < MAX_FOTOS && (
          <>
            <button type="button" className="btn y" onClick={() => camara.current?.click()}>Sacar foto</button>
            <button type="button" className="btn" onClick={() => archivo.current?.click()}>Subir archivo</button>
          </>
        )}
        <span className="empty" style={{ margin: 0 }}>Opcional · se suben al guardar · hasta {MAX_FOTOS}</span>
        <input ref={camara} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} />
        <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple hidden onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} />
      </div>
      {fotos.length > 0 && (
        <div className="thumbs">
          {fotos.map((f, i) => (
            <div className="thumb" key={f.url}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt={`Foto ${i + 1}`} />
              <button type="button" className="del" onClick={() => quitar(f)}>Quitar</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
