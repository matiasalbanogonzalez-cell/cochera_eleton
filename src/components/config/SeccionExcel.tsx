'use client';

import { useState } from 'react';
import { datosParaExcel } from '@/app/actions/config';
import { importarReservas } from '@/app/actions/reservas';
import { cocheras } from '@/lib/dominio/plano';
import { useApp } from '../AppProvider';

export function SeccionExcel() {
  const { datos, dia, can, nombreDe } = useApp();
  const [msgExp, setMsgExp] = useState('');
  const [msgImp, setMsgImp] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const exportar = async () => {
    setOcupado(true);
    setMsgExp('Preparando Excel…');
    try {
      const res = await datosParaExcel();
      if (!res.ok) return setMsgExp(res.error);
      const { descargarExcel } = await import('@/lib/excel');
      await descargarExcel({ ...res.data!, config: datos.config, lugares: cocheras(datos.config), dia, nombreDe });
      setMsgExp('');
    } catch {
      setMsgExp('No se pudo generar el Excel. Revisá la conexión.');
    } finally {
      setOcupado(false);
    }
  };

  const importar = async (archivo: File) => {
    setOcupado(true);
    setMsgImp('Leyendo archivo…');
    try {
      const { leerArchivo } = await import('@/lib/excel');
      const { filas, omitidas } = await leerArchivo(archivo, datos.reservas, datos.config.tarifa);
      if (!filas.length) return setMsgImp(`No hay filas nuevas para importar (${omitidas} omitidas: duplicadas o incompletas).`);
      setMsgImp(`Importando ${filas.length}…`);
      const res = await importarReservas(filas);
      if (!res.ok) return setMsgImp(res.error);
      const d = res.data!;
      setMsgImp(`Listo: ${d.importadas} importadas, ${omitidas + d.omitidas} omitidas (duplicadas o incompletas).`);
    } catch {
      setMsgImp('No se pudo leer el archivo. Usá un .xlsx o .csv.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="card">
      <h3>Excel</h3>
      <p>Descarga un .xlsx con cuatro hojas: Reservas (todas, no solo las recientes), Pagos, Ocupación del día elegido y Registro de cambios. Sirve también como respaldo.</p>
      <button className="btn y" onClick={exportar} disabled={!can('exportar') || ocupado}>Descargar Excel</button>
      <p className="empty">{msgExp}</p>
      <p style={{ marginTop: 16 }}>
        Importar reservas desde Excel o CSV con columnas: Habitación, Nombre y apellido, Patente, Vehículo, Cochera, Check in, Check out, Valor noche,
        Abonó, Observaciones. (El mismo formato que descarga este sistema.)
      </p>
      <input
        type="file"
        accept=".xlsx,.csv"
        aria-label="Archivo para importar"
        disabled={!can('administrar') || ocupado}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importar(f);
          e.target.value = '';
        }}
      />
      <p className="empty">{msgImp}</p>
    </div>
  );
}
