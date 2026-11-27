import { fmtCorta, fmtFechaHora, fmtLarga, sumarDias } from './dominio/fechas';
import { bloqueadasFijas, cocheras, parsearPlano } from './dominio/plano';
import { autosEnPasillo } from './dominio/pasillos';
import { esBloqueo, esSuite, esVigente, money, ocupacion, saldo } from './dominio/reservas';
import type { Datos, Reserva } from './types';

/**
 * Planilla de guardia en PDF, blanco y negro (ahorra tinta),
 * igual a la planilla en papel "PLANILLA COCHERAS GUARDIA".
 * Se genera en el navegador; jspdf se carga solo cuando se usa.
 */
export async function descargarPlanilla(datos: Datos, dia: string, autor: string) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  // Helvetica de jsPDF solo trae Latin-1: se quitan los caracteres que no puede dibujar.
  const pt = (s: unknown) => String(s ?? '').replace(/[  ]/g, ' ').replace(/[^\x00-\xff]/g, '');
  const T = (s: unknown, x: number, y: number, o?: { align?: 'left' | 'right' | 'center' }) => doc.text(pt(s), x, y, o);
  const fit = (s: unknown, w: number): string[] => doc.splitTextToSize(pt(s), w);

  const { config, reservas } = datos;
  const W = 210, H = 297, M = 12;
  const ocup = ocupacion(reservas, dia);
  const fijas = bloqueadasFijas(config);
  const lugares = cocheras(config);
  // Autos en pasillos esa noche (PC-1, P1-2…), en el mismo formato de siempre.
  const pas = autosEnPasillo(reservas, dia)
    .map((r) => r.cochera ?? '')
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  const porLugar = new Map<string, Reserva>();
  ocup.forEach((r) => r.cochera && !porLugar.has(r.cochera) && porLugar.set(r.cochera, r));
  const altoPasillo = pas.length ? Math.ceil(pas.length / 6) * 13 + 12 : 0;

  const bloqueadas = lugares.filter((c) => fijas.has(c) && !porLugar.has(c)).length + ocup.filter(esBloqueo).length;
  const libres = lugares.filter((c) => !porLugar.has(c) && !fijas.has(c)).length;
  const ocupadas = ocup.filter((r) => !esBloqueo(r) && !esSuite(r) && !r.pasillo).length;
  const reservadas = ocup.filter(esSuite).length;

  doc.setTextColor(0);
  doc.setDrawColor(0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  T('PLANILLA COCHERAS GUARDIA', M, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  T('Hotel Eleton · Cochera cubierta', M, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  T('FECHA: ' + fmtLarga(dia), W - M, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  T(
    `Libres ${libres} · Ocupadas ${ocupadas}${reservadas ? ' · Reservadas ' + reservadas : ''} · Bloqueadas ${bloqueadas} · Total ${lugares.length}` +
      (pas.length ? ` · En pasillos ${pas.length}` : ''),
    W - M, 20, { align: 'right' },
  );
  doc.setLineWidth(0.4);
  doc.line(M, 23, W - M, 23);

  const filas = parsearPlano(config.plano);
  const nFilas = Math.max(filas.length, 1);
  const y0 = 27, anchoIzq = 54, sep = 8;
  const cw = (W - 2 * M - anchoIzq - sep) / 3;
  const rh = Math.max(12, Math.min(22, (H - y0 - 60 - altoPasillo) / nFilas));
  const bw = 10, bh = 6;
  doc.setLineWidth(0.25);

  filas.forEach((fila, i) =>
    fila.forEach((l, j) => {
      if (!l) return;
      const x = j === 0 ? M : M + anchoIzq + sep + (j - 1) * cw;
      const w = j === 0 ? anchoIzq : cw;
      const y = y0 + i * rh;
      const r = porLugar.get(l);
      doc.rect(x, y, w, rh);
      doc.rect(x + w - bw, y, bw, bh);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      T(l, x + w - 1.5, y + rh - 1.5, { align: 'right' });

      if (r && esSuite(r)) {
        doc.setFont('helvetica', 'bolditalic');
        doc.setFontSize(8);
        T('RESERVADA SUITE', x + 1.5, y + 4.5);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        T(r.hab, x + w - bw / 2, y + 4.2, { align: 'center' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        T(`${r.checkin > dia ? 'Llega ' : 'Desde '}${fmtCorta(r.checkin)} · Sale ${fmtCorta(r.checkout)}`, x + 1.5, y + 8.2);
      } else if (r && esBloqueo(r)) {
        doc.setFont('helvetica', 'bolditalic');
        doc.setFontSize(8);
        T('BLOQUEADA', x + 1.5, y + 4.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        let ty = y + 8;
        [r.nombre !== 'Bloqueada' ? r.nombre : '', 'Hasta ' + fmtCorta(sumarDias(r.checkout, -1))].filter(Boolean).forEach((t) => {
          T(fit(t, w - 10)[0], x + 1.5, ty);
          ty += 3.2;
        });
      } else if (r) {
        if (r.hab) {
          doc.setFontSize(8.5);
          T(r.hab.slice(0, 6), x + w - bw / 2, y + 4.2, { align: 'center' });
        }
        let ty = y + 4.2;
        if (r.patente) {
          doc.setFontSize(9);
          T(fit(r.patente, w - bw - 3)[0], x + 1.5, ty);
          ty += 3.8;
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        fit(r.nombre, ty < y + bh + 0.5 ? w - bw - 3 : w - 3)
          .slice(0, 2)
          .forEach((t) => {
            T(t, x + 1.5, ty);
            ty += 3.3;
          });
        doc.setFontSize(7);
        const s = saldo(r);
        ['Sale ' + fmtCorta(r.checkout), r.tipo === 'sin_cargo' ? 'Sin cargo' : s > 0 ? 'Debe ' + money(s) : '', r.vehiculo]
          .filter(Boolean)
          .forEach((t) => {
            if (ty < y + rh - 1.2) {
              T(fit(t, w - 10)[0], x + 1.5, ty);
              ty += 3;
            }
          });
      } else if (fijas.has(l)) {
        doc.setFont('helvetica', 'bolditalic');
        doc.setFontSize(8);
        T('BLOQUEADA', x + 1.5, y + 4.5);
      }
    }),
  );

  let y = y0 + nFilas * rh + 7;
  if (pas.length) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    T('PASILLO (valet)', M, y + 3);
    y += 5;
    const pc = 6, pw = (W - 2 * M) / pc, ph = 13;
    pas.forEach((l, i) => {
      const px = M + (i % pc) * pw, py = y + Math.floor(i / pc) * ph, r = porLugar.get(l);
      doc.setLineWidth(0.25);
      doc.rect(px, py, pw, ph);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      T(l, px + pw - 1.2, py + ph - 1.2, { align: 'right' });
      if (r) {
        T(fit(r.patente || r.nombre, pw - 3)[0], px + 1.2, py + 3.6);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        T(fit(r.nombre, pw - 3)[0], px + 1.2, py + 6.6);
        doc.setFontSize(6.5);
        T(fit((r.hab ? 'Hab ' + r.hab + ' · ' : '') + 'Sale ' + fmtCorta(r.checkout), pw - 6)[0], px + 1.2, py + 9.6);
      }
    });
    y += Math.ceil(pas.length / pc) * ph + 7;
  }
  if (y > H - 40) {
    doc.addPage();
    y = 20;
  }

  const mitad = (W - 2 * M) / 2;
  const columna = (titulo: string, lista: Reserva[], x: number) => {
    let yy = y;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    T(`${titulo} (${lista.length})`, x, yy);
    yy += 4.6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    if (!lista.length) return T('-', x, yy);
    lista.forEach((r) => {
      if (yy > H - 16) return;
      const lugar = r.cochera ? (/^P(C|\d)/.test(r.cochera) ? ' · Pasillo ' : ' · Coch. ') + r.cochera : '';
      const linea = esSuite(r)
        ? `Hab ${r.hab} · cochera reservada (suite) · Coch. ${r.cochera}`
        : `${r.hab ? 'Hab ' + r.hab : 'No alojado'} · ${r.patente || 's/patente'} · ${r.nombre}${lugar}`;
      T(fit(linea, mitad - 4)[0], x, yy);
      yy += 3.8;
    });
  };
  columna('Entran', reservas.filter((r) => esVigente(r) && !esBloqueo(r) && r.checkin === dia), M);
  columna('Salen', reservas.filter((r) => esVigente(r) && !esBloqueo(r) && !esSuite(r) && r.checkout === dia), M + mitad);

  doc.setLineWidth(0.2);
  doc.line(M, H - 13, W - M, H - 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(70);
  T(`Generado el ${fmtFechaHora(new Date().toISOString())}${autor ? ' por ' + autor : ''}`, M, H - 8);
  T('Firma guardia: ______________________', W - M, H - 8, { align: 'right' });
  doc.save(`planilla-cocheras-${dia}.pdf`);
}
