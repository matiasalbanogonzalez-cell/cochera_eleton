'use client';

import { useRef, useState, useTransition } from 'react';
import { borrarFoto, listarFotos, subirFoto } from '@/app/actions/fotos';
import { fmtFechaHora } from '@/lib/dominio/fechas';
import type { Foto, Reserva } from '@/lib/types';
import { useAhora } from '@/lib/useAhora';
import { useApp } from '../AppProvider';

export const MAX_FOTOS = 5;
const LADO_MAX = 1600;
const MINUTOS_BORRADO = 5;

/** Achica la foto en el navegador (lado mayor 1600 px, JPEG) para que suba rápido aunque haya poca señal. */
export async function achicar(archivo: File): Promise<Blob> {
  const bmp = await createImageBitmap(archivo);
  const k = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo procesar la foto'))), 'image/jpeg', 0.75));
}

/** Fotos del auto: hasta 5. Se cargan solo al tocar "Ver fotos". */
export function Fotos({ reserva }: { reserva: Reserva }) {
  const { sesion, can } = useApp();
  const ahora = useAhora();
  const [fotos, setFotos] = useState<Foto[] | null>(null);
  const [abierta, setAbierta] = useState<Foto | null>(null);
  const [error, setError] = useState('');
  const [estado, setEstado] = useState('');
  const [pendiente, iniciar] = useTransition();
  const camara = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const cantidad = fotos?.length ?? reserva.fotos;

  const cargar = () =>
    iniciar(async () => {
      setError('');
      const r = await listarFotos(reserva.id);
      if (r.ok) setFotos(r.data ?? []);
      else setError(r.error);
    });

  const subir = (lista: FileList | null) => {
    const archivos = Array.from(lista ?? []).slice(0, MAX_FOTOS - cantidad);
    if (!archivos.length) return;
    iniciar(async () => {
      setError('');
      for (const [i, f] of archivos.entries()) {
        setEstado(`Subiendo foto ${i + 1} de ${archivos.length}…`);
        try {
          const fd = new FormData();
          fd.set('reservaId', reserva.id);
          fd.set('archivo', new File([await achicar(f)], 'foto.jpg', { type: 'image/jpeg' }));
          const r = await subirFoto(fd);
          if (!r.ok) {
            setError(r.error);
            break;
          }
        } catch {
          setError('No se pudo leer la foto. Probá de nuevo.');
          break;
        }
      }
      setEstado('');
      const r = await listarFotos(reserva.id);
      if (r.ok) setFotos(r.data ?? []);
    });
  };

  const puedeBorrar = (f: Foto) => can('administrar') || (f.usuario === sesion.userId && ahora - new Date(f.creado).getTime() < MINUTOS_BORRADO * 60_000);

  const quitar = (f: Foto) =>
    iniciar(async () => {
      setError('');
      const r = await borrarFoto(f.id);
      if (!r.ok) return setError(r.error);
      setFotos((x) => x?.filter((y) => y.id !== f.id) ?? null);
      setAbierta(null);
    });

  return (
    <div className={`sec${pendiente ? ' cargando' : ''}`}>
      <h4>Fotos</h4>
      <div className="fotos-bar">
        {fotos === null ? (
          <button type="button" className="btn" onClick={cargar} disabled={!reserva.fotos}>
            {reserva.fotos ? `Ver fotos (${reserva.fotos})` : 'Sin fotos'}
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => setFotos(null)}>Ocultar fotos</button>
        )}
        {cantidad < MAX_FOTOS && (
          <>
            <button type="button" className="btn y" onClick={() => camara.current?.click()}>Sacar foto</button>
            <button type="button" className="btn" onClick={() => archivo.current?.click()}>Subir archivo</button>
          </>
        )}
        <span className="empty" style={{ margin: 0 }}>{estado || `Hasta ${MAX_FOTOS} por auto`}</span>
        {/* Cámara: abre directo la cámara trasera en celular y tablet (en la PC elige un archivo). */}
        <input
          ref={camara}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            subir(e.target.files);
            e.target.value = '';
          }}
        />
        {/* Archivo: galería o archivos guardados (por ejemplo, una foto recibida por WhatsApp). */}
        <input
          ref={archivo}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          hidden
          onChange={(e) => {
            subir(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      {fotos && fotos.length > 0 && (
        <div className="thumbs">
          {fotos.map((f) => (
            <div className="thumb" key={f.id}>
              <button type="button" className="ver" onClick={() => setAbierta(f)} aria-label="Ver foto grande">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt={`Foto del ${fmtFechaHora(f.creado)}`} loading="lazy" />
              </button>
              <span className="cap">
                {fmtFechaHora(f.creado)} · {f.usuario_nombre || '—'}
              </span>
              {puedeBorrar(f) && (
                <button type="button" className="del" onClick={() => quitar(f)}>Borrar</button>
              )}
            </div>
          ))}
        </div>
      )}
      {error && <p className="err">{error}</p>}
      {abierta && (
        <div className="lightbox" onClick={() => setAbierta(null)} role="dialog" aria-modal="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={abierta.url} alt="Foto del auto" />
          <p>
            {fmtFechaHora(abierta.creado)} · {abierta.usuario_nombre || '—'} · {abierta.area || '—'}
          </p>
          <button type="button" className="btn" onClick={() => setAbierta(null)}>Cerrar</button>
        </div>
      )}
    </div>
  );
}
