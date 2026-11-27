import { accionLegible, detalleLegible } from './dominio/auditoria';
import { fmtCorta, fmtFechaHora, fmtLarga, iso, noches } from './dominio/fechas';
import { bloqueadasFijas } from './dominio/plano';
import { abonado, esBloqueo, esSuite, normPatente, normTexto, ocupacion, saldo, total } from './dominio/reservas';
import { TIPO_LABEL, type Auditoria, type Config, type Reserva } from './types';

/**
 * Exportar e importar Excel en el navegador. exceljs se carga solo al usarlo.
 */

const ESTADO: Record<string, string> = { activa: 'Activa', finalizada: 'Finalizada', cancelada: 'Cancelada' };

interface Exportar {
  reservas: Reserva[];
  cambios: Auditoria[];
  config: Config;
  lugares: string[];
  dia: string;
  nombreDe: (id: string | null | undefined) => string;
}

export async function descargarExcel({ reservas, cambios, config, lugares, dia, nombreDe }: Exportar) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Cochera cubierta · Hotel Eleton';

  const hoja = (nombre: string, columnas: [string, number][], filas: (string | number)[][]) => {
    const ws = wb.addWorksheet(nombre.slice(0, 31));
    ws.columns = columnas.map(([header, width]) => ({ header, width }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    filas.forEach((f) => ws.addRow(f));
  };

  const ordenadas = [...reservas].sort((a, b) => a.checkin.localeCompare(b.checkin));
  hoja(
    'Reservas',
    [['Habitación', 10], ['Nombre y apellido', 26], ['Patente', 12], ['Vehículo', 22], ['Cochera', 9], ['Check in', 11], ['Check out', 11], ['Noches', 8], ['Valor noche', 12], ['Valor total', 12], ['Abonó', 12], ['Saldo pendiente', 15], ['Estado', 11], ['Tipo', 22], ['Cargado por', 22], ['Observaciones', 30]],
    ordenadas.map((r) => [r.hab, r.nombre, r.patente, r.vehiculo, r.cochera ?? '', fmtLarga(r.checkin), fmtLarga(r.checkout), noches(r.checkin, r.checkout), r.tarifa, total(r), abonado(r), saldo(r), ESTADO[r.estado] ?? 'Activa', TIPO_LABEL[r.tipo] ?? r.tipo, nombreDe(r.creado_por), r.obs]),
  );
  hoja(
    'Pagos',
    [['Fecha', 18], ['Habitación', 10], ['Patente', 12], ['Monto', 12], ['Medio', 22], ['Persona', 20], ['Área', 15]],
    ordenadas.flatMap((r) => r.pagos.map((p) => [fmtFechaHora(p.fecha), r.hab, r.patente, p.monto, p.medio, nombreDe(p.usuario), p.area ?? ''])),
  );
  const fijas = bloqueadasFijas(config);
  const porLugar = new Map<string, Reserva>();
  ocupacion(reservas, dia).forEach((r) => r.cochera && !porLugar.has(r.cochera) && porLugar.set(r.cochera, r));
  hoja(
    `Ocupación ${fmtCorta(dia).replace('/', '-')}`,
    [['Cochera', 9], ['Estado', 16], ['Habitación', 10], ['Patente', 12], ['Nombre', 26], ['Sale', 11], ['Saldo', 12]],
    lugares.map((c) => {
      const r = porLugar.get(c);
      const estado = r ? (esBloqueo(r) ? 'Bloqueada' : esSuite(r) ? 'Reservada suite' : 'Ocupada') : fijas.has(c) ? 'Bloqueada' : 'Libre';
      return [c, estado, r?.hab ?? '', r?.patente ?? '', r?.nombre ?? '', r ? fmtLarga(r.checkout) : '', r ? saldo(r) : ''];
    }),
  );
  hoja(
    'Registro de cambios',
    [['Fecha y hora', 18], ['Persona', 20], ['Área', 15], ['Acción', 18], ['Habitación', 10], ['Patente', 12], ['Qué cambió', 70]],
    cambios.map((e) => [fmtFechaHora(e.fecha), e.usuario_nombre, e.area ?? '', accionLegible(e), e.hab ?? '', e.patente ?? '', detalleLegible(e).join(' | ')]),
  );

  const buffer = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `cochera-eleton-${dia}.xlsx` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ---------------- importar ---------------- */

export interface FilaImportada {
  hab: string;
  nombre: string;
  patente: string;
  vehiculo: string;
  cochera: string | null;
  checkin: string;
  checkout: string;
  tarifa: number;
  obs: string;
  abonado: number;
}

/** Fecha de Excel (Date, número de serie, dd/mm/aaaa o aaaa-mm-dd) → aaaa-mm-dd. */
export function leerFecha(v: unknown): string {
  if (v instanceof Date && !isNaN(+v)) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return iso(new Date(Math.round((v - 25569) * 864e5)));
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}

const valorCelda = (v: unknown): unknown => {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
    if (o.result !== undefined) return o.result;
    if (o.richText) return o.richText.map((x) => x.text).join('');
    if (o.text !== undefined) return o.text;
  }
  return v ?? '';
};

function leerCsv(texto: string): unknown[][] {
  const sep = (texto.split('\n')[0].match(/;/g)?.length ?? 0) > (texto.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const filas: string[][] = [];
  let fila: string[] = [], celda = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (ch === '"') comillas = false;
      else celda += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) {
      fila.push(celda);
      celda = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = '';
    } else celda += ch;
  }
  if (celda || fila.length) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas.filter((f) => f.some((c) => c.trim()));
}

/** Lee el archivo y devuelve las filas válidas; las incompletas o ya cargadas se cuentan como omitidas. */
export async function leerArchivo(archivo: File, existentes: Reserva[], tarifaBase: number): Promise<{ filas: FilaImportada[]; omitidas: number }> {
  let tabla: unknown[][];
  if (/\.csv$/i.test(archivo.name)) {
    tabla = leerCsv(await archivo.text());
  } else {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await archivo.arrayBuffer());
    const ws = wb.worksheets[0];
    tabla = [];
    ws?.eachRow((row) => tabla.push((row.values as unknown[]).slice(1).map(valorCelda)));
  }
  const [encabezado = [], ...resto] = tabla;
  const claves = encabezado.map((h) => normTexto(String(h)).replace(/[^a-z]/g, ''));
  const col = (alias: string[]) => claves.findIndex((k) => alias.some((x) => k === x || k.startsWith(x)));
  const idx = {
    hab: col(['habitacion', 'hab']),
    nombre: col(['nombreyapellido', 'nombre', 'huesped']),
    patente: col(['patente', 'dominio']),
    vehiculo: col(['vehiculo', 'auto']),
    cochera: col(['cochera', 'lugar']),
    checkin: col(['checkin', 'ingreso', 'entrada']),
    checkout: col(['checkout', 'egreso', 'salida']),
    tarifa: col(['valornoche', 'tarifa']),
    abonado: col(['abono', 'abonado', 'pagado']),
    obs: col(['observaciones', 'obs']),
  };
  const ya = new Set(existentes.map((x) => `${normPatente(x.patente)}|${x.checkin}|${x.hab}`));
  const filas: FilaImportada[] = [];
  let omitidas = 0;
  for (const f of resto) {
    const v = (i: number) => (i >= 0 ? f[i] : '');
    const txt = (i: number) => String(v(i) ?? '').trim();
    const fila: FilaImportada = {
      hab: txt(idx.hab).replace(/[^0-9 /-]/g, ''),
      nombre: txt(idx.nombre),
      patente: txt(idx.patente).toUpperCase(),
      vehiculo: txt(idx.vehiculo),
      cochera: txt(idx.cochera) || null,
      checkin: leerFecha(v(idx.checkin)),
      checkout: leerFecha(v(idx.checkout)),
      tarifa: Number(v(idx.tarifa)) || tarifaBase,
      obs: txt(idx.obs),
      abonado: Number(v(idx.abonado)) || 0,
    };
    const clave = `${normPatente(fila.patente)}|${fila.checkin}|${fila.hab}`;
    if (!fila.nombre || !fila.checkin || !fila.checkout || fila.checkout <= fila.checkin || ya.has(clave)) {
      omitidas++;
      continue;
    }
    ya.add(clave);
    filas.push(fila);
  }
  return { filas, omitidas };
}
