'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { cambiarEstado, eliminarReserva, guardarReserva, historialReserva } from '@/app/actions/reservas';
import { accionLegible, detalleLegible } from '@/lib/dominio/auditoria';
import { fmtCorta, fmtFechaHora, noches, sumarDias } from '@/lib/dominio/fechas';
import { bloqueadasFijas, suites as listaSuites } from '@/lib/dominio/plano';
import { nombrePasillo } from '@/lib/dominio/pasillos';
import { conflictos, esBloqueo, esSuite, habituales, habTexto, money, pendientesDeSalida, total, ultimoIngreso, validarReserva } from '@/lib/dominio/reservas';
import { MEDIOS, type Auditoria, type Reserva, type Tipo } from '@/lib/types';
import { useApp, type Preset } from '../AppProvider';
import { achicar, Fotos } from './Fotos';
import { FotosNuevas, type FotoNueva } from './FotosNuevas';
import { subirFoto } from '@/app/actions/fotos';
import { Notas } from './Notas';

type Medio = (typeof MEDIOS)[number];
interface PagoForm {
  id?: string;
  monto: number;
  medio: string;
  fecha?: string;
  usuario?: string | null;
  area?: string | null;
}

const TIPOS_NUEVO: [Tipo, string][] = [
  ['normal', 'Con cargo'],
  ['sin_cargo', 'Sin cargo'],
  ['suite', 'Reservar para suite'],
  ['bloqueo', 'Bloquear cochera'],
];

export function FormReserva({ reserva: r, preset, recienCreada }: { reserva: Reserva | null; preset?: Preset; recienCreada?: boolean }) {
  const { datos, dia, hoy, can, sesion, lugares, nombreDe, cerrarReserva, setNota } = useApp();
  // Auto en un pasillo (nuevo o existente): el lugar se asigna solo y se mueve arrastrando.
  const pasillo = r?.pasillo ?? preset?.pasillo ?? null;
  const { config, reservas } = datos;
  const tarifaBase = +config.tarifa || 25000;
  const suites = listaSuites(config);
  const fijas = bloqueadasFijas(config);

  const tipoInicial: Tipo = r?.tipo ?? preset?.tipo ?? 'normal';
  const [tipo, setTipoEstado] = useState<Tipo>(tipoInicial);
  const [nombre, setNombre] = useState(r && !esBloqueo(r) ? r.nombre : '');
  const [motivo, setMotivo] = useState(r && esBloqueo(r) && r.nombre !== 'Bloqueada' ? r.nombre : '');
  const [suite, setSuite] = useState(r && esSuite(r) ? r.hab : (suites[0] ?? ''));
  const [hab, setHab] = useState(r?.hab ?? '');
  const [patente, setPatente] = useState(r?.patente ?? '');
  const [vehiculo, setVehiculo] = useState(r?.vehiculo ?? '');
  const [checkin, setCheckin] = useState(r?.checkin ?? dia);
  // En un bloqueo se muestra "hasta (inclusive)": un día menos que el checkout real.
  const [salidaCampo, setSalidaCampo] = useState(r ? (esBloqueo(r) ? sumarDias(r.checkout, -1) : r.checkout) : sumarDias(dia, 1));
  const [cochera, setCochera] = useState(r?.cochera ?? preset?.cochera ?? '');
  const [tarifa, setTarifa] = useState(String(r ? r.tarifa : tarifaBase));
  const [notaInicial, setNotaInicial] = useState('');
  const [fotosNuevas, setFotosNuevas] = useState<FotoNueva[]>([]);
  const [pagos, setPagos] = useState<PagoForm[]>(r?.pagos ?? []);
  const [quitados, setQuitados] = useState<string[]>([]);
  // null = nadie escribió un monto: el campo muestra el saldo pendiente (y lo sigue si cambian fechas o tarifa).
  const [montoManual, setMontoManual] = useState<string | null>(null);
  const [medioNuevo, setMedioNuevo] = useState<Medio>('Efectivo');
  const [error, setError] = useState('');
  const [pista, setPista] = useState('');
  // "Sin cargo" puesto solo por escribir una suite (168, 175): si la habitación cambia, se vuelve a "Con cargo".
  const [sinCargoPorSuite, setSinCargoPorSuite] = useState(() => r?.tipo === 'sin_cargo' && suites.includes((r.hab ?? '').trim()));
  const [llegando, setLlegando] = useState(false);
  const [borrarArmado, setBorrarArmado] = useState(false);
  const [historial, setHistorial] = useState<Auditoria[] | null>(null);
  const [pendiente, iniciar] = useTransition();

  const bloqueo = tipo === 'bloqueo';
  const esSuiteTipo = tipo === 'suite';
  const activa = !r || r.estado === 'activa';
  const puedeEditar = r ? can('editar') : true;
  const puedeCobrar = can('cobrar');
  const checkoutReal = bloqueo && salidaCampo ? sumarDias(salidaCampo, 1) : salidaCampo;
  // Cochera elegida con un auto que ya debía salir y nadie le dio salida: se avisa (no se bloquea:
  // puede que el auto ya se haya ido y falte registrarlo).
  const autoSinSalida =
    !pasillo && cochera && checkin && checkin <= hoy && checkoutReal > hoy && (!r || r.estado === 'activa')
      ? pendientesDeSalida(reservas, hoy).find((x) => x.id !== r?.id && !x.pasillo && x.cochera === cochera)
      : undefined;
  const [liberando, iniciarLiberar] = useTransition();
  const liberarCochera = () =>
    autoSinSalida &&
    iniciarLiberar(async () => {
      const res = await cambiarEstado({ id: autoSinSalida.id, accion: 'salida' });
      if (!res.ok) setError(res.error ?? 'No se pudo dar salida.');
    });

  useEffect(() => {
    if (!r) return;
    let vivo = true;
    historialReserva(r.id).then((h) => vivo && setHistorial(h));
    return () => {
      vivo = false;
    };
  }, [r]);

  const sugerencias = useMemo(() => habituales(reservas), [reservas]);

  const setTipo = (t: Tipo) => {
    if (t === tipo) return;
    if (t === 'bloqueo' && salidaCampo) setSalidaCampo(sumarDias(salidaCampo, -1));
    if (tipo === 'bloqueo' && salidaCampo) setSalidaCampo(sumarDias(salidaCampo, 1));
    if (t !== 'bloqueo' && +tarifa === 0) setTarifa(String(tarifaBase));
    setTipoEstado(t);
  };

  const cambiarHab = (v: string) => {
    const limpio = v.replace(/[^0-9 /-]/g, '');
    setHab(limpio);
    const esSuiteHab = suites.includes(limpio.trim());
    if (esSuiteHab && tipo === 'normal') {
      setTipo('sin_cargo');
      setSinCargoPorSuite(true);
      setPista('Suite presidencial: la cochera está incluida, se carga sin cargo.');
    } else if (!esSuiteHab && sinCargoPorSuite && tipo === 'sin_cargo') {
      setTipo('normal');
      setSinCargoPorSuite(false);
      setPista('');
    }
  };

  const autocompletar = () => {
    if (r) return;
    const prev = ultimoIngreso(reservas, nombre);
    if (!prev) return;
    const hecho: string[] = [];
    if (!patente && prev.patente) {
      setPatente(prev.patente);
      hecho.push('patente');
    }
    if (!vehiculo && prev.vehiculo) {
      setVehiculo(prev.vehiculo);
      hecho.push('vehículo');
    }
    if (prev.tipo === 'sin_cargo' && tipo !== 'sin_cargo') {
      setTipo('sin_cargo');
      hecho.push('sin cargo');
    }
    if (hecho.length) setPista(`Completado con su último ingreso: ${hecho.join(', ')}.`);
  };

  const camposActuales = () => {
    const base = {
      checkin,
      checkout: checkoutReal,
      cochera: pasillo ? null : cochera || null,
      obs: r?.obs ?? '',
      pasillo,
      pos_x: r ? r.pos_x : (preset?.pos_x ?? null),
      pos_y: r ? r.pos_y : (preset?.pos_y ?? null),
    };
    if (esSuiteTipo) return { ...base, tipo, nombre: nombre.trim() || `Suite ${suite}`, hab: suite, patente: '', vehiculo: '', tarifa: 0 };
    if (bloqueo) return { ...base, tipo, nombre: motivo.trim() || 'Bloqueada', hab: '', patente: '', vehiculo: '', tarifa: 0 };
    return {
      ...base,
      tipo,
      nombre: nombre.trim(),
      hab: hab.trim(),
      patente: patente.trim().toUpperCase(),
      vehiculo: vehiculo.trim(),
      tarifa: tipo === 'sin_cargo' ? 0 : +tarifa || 0,
    };
  };

  const calc = { checkin, checkout: salidaCampo, tarifa: tipo === 'normal' ? +tarifa || 0 : 0, pagos, estado: 'activa' as const };
  const valorTotal = total(calc);
  const abonado = pagos.reduce((a, p) => a + (+p.monto || 0), 0);
  const saldoPend = valorTotal - abonado;
  const montoNuevo = montoManual ?? (saldoPend > 0 ? String(saldoPend) : '');

  const pagosNuevos = () => pagos.filter((p) => !p.id).map((p) => ({ monto: p.monto, medio: p.medio as Medio }));

  const ejecutar = (fn: () => Promise<{ ok: boolean; error?: string; data?: { id: string } }>) =>
    iniciar(async () => {
      setError('');
      const res = await fn();
      if (!res.ok) return setError(res.error ?? 'No se pudo guardar.');
      // Ingreso nuevo con fotos: se suben ahora, con el ingreso ya guardado.
      if (!r && res.data?.id && fotosNuevas.length) {
        let fallidas = 0;
        for (const f of fotosNuevas) {
          try {
            const fd = new FormData();
            fd.set('reservaId', res.data.id);
            fd.set('archivo', new File([await achicar(f.archivo)], 'foto.jpg', { type: 'image/jpeg' }));
            if (!(await subirFoto(fd)).ok) fallidas++;
          } catch {
            fallidas++;
          }
        }
        if (fallidas) setNota(`El ingreso se guardó, pero ${fallidas === 1 ? 'una foto no se pudo subir' : `${fallidas} fotos no se pudieron subir`}. Podés agregarlas tocando el auto en el plano.`);
      }
      // Un solo toque: se guarda (con todo lo que se haya cargado) y se cierra.
      cerrarReserva();
    });

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    const campos = puedeEditar ? camposActuales() : undefined;
    if (campos) {
      const err = validarReserva(campos, reservas, lugares, r?.id);
      if (err) return setError(err);
    }
    ejecutar(() =>
      guardarReserva({ id: r?.id, campos, pagosNuevos: pagosNuevos(), pagosQuitados: quitados, notaInicial: !r && notaInicial.trim() ? notaInicial.trim() : undefined }),
    );
  };

  const darSalida = () =>
    ejecutar(async () => {
      const nuevos = pagosNuevos();
      if (r && nuevos.length) {
        const g = await guardarReserva({ id: r.id, pagosNuevos: nuevos });
        if (!g.ok) return g;
      }
      return cambiarEstado({ id: r!.id, accion: 'salida' });
    });

  const reabrir = () => {
    if (!r) return;
    const x = { ...r, estado: 'activa' as const, checkout: r.checkout_previsto ?? r.checkout };
    const err = validarReserva(x, reservas, lugares, r.id);
    if (err) return setError(err);
    ejecutar(() => cambiarEstado({ id: r.id, accion: 'reabrir' }));
  };

  const llegoConAuto = () => {
    setTipo('sin_cargo');
    setLlegando(true);
    if (hoy > checkin && hoy < salidaCampo) setCheckin(hoy);
    setHab(r?.hab ?? suite);
    setPista('Completá patente y vehículo (y el nombre del huésped si lo sabés) y tocá Guardar. Queda sin cargo: cochera incluida.');
  };

  const borrar = () => {
    if (!borrarArmado) return setBorrarArmado(true);
    ejecutar(() => eliminarReserva(r!.id));
  };

  const agregarPago = () => {
    const m = +montoNuevo;
    if (m > 0) {
      setPagos([...pagos, { monto: m, medio: medioNuevo }]);
      setMontoManual(null);
    }
  };
  const quitarPago = (i: number) => {
    const p = pagos[i];
    if (p.id) {
      if (!can('eliminar')) return;
      setQuitados([...quitados, p.id]);
    }
    setPagos(pagos.filter((_, j) => j !== i));
  };

  const estadoLugar = (s: string) => {
    const cf = checkin && checkoutReal ? conflictos(reservas, s, checkin, checkoutReal, r?.id) : [];
    if (cf.length) return esBloqueo(cf[0]) ? ' · bloqueada' : esSuite(cf[0]) ? ' · reservada suite' : ' · ocupada';
    return fijas.has(s) ? ' · bloqueada' : ' · libre';
  };

  const titulo = r
    ? esSuite(r) && !llegando
      ? `Cochera ${r.cochera ?? ''} · reservada para suite ${r.hab}`
      : esBloqueo(r)
        ? `Cochera ${r.cochera ?? ''} bloqueada`
        : r.hab
          ? habTexto(r) + (r.patente ? ` · ${r.patente}` : '')
          : r.patente && r.pasillo
            ? `${r.patente} · ${r.nombre}`
          : r.nombre || 'Reserva'
    : bloqueo
      ? 'Bloquear cochera'
      : esSuiteTipo
        ? 'Reservar cochera para suite'
        : pasillo
          ? `Nuevo auto · ${nombrePasillo(pasillo)}`
          : 'Nuevo ingreso';
  const subtitulo = pasillo ? `${nombrePasillo(pasillo)}${r?.cochera ? ` · lugar ${r.cochera}` : ' · el lugar se numera solo al guardar'}` : '';

  const mostrarTipos = !(r && (esBloqueo(r) || (esSuite(r) && !llegando)));
  // En un pasillo solo van autos (con cargo o sin cargo).
  const tiposDisponibles = pasillo || r ? TIPOS_NUEVO.slice(0, 2) : TIPOS_NUEVO;
  const ed = !puedeEditar;
  const area = sesion.perfil?.area ?? 'sin área';

  return (
    <>
      <div className="mh">
        <div>
          <h2>{titulo}</h2>
          {subtitulo && <p className="empty" style={{ margin: '2px 0 0' }}>{subtitulo}</p>}
        </div>
        <button className="btn" onClick={cerrarReserva} aria-label="Cerrar">✕</button>
      </div>
      <form className="form" id="frm" autoComplete="off" data-tipo={tipo} onSubmit={guardar}>
        {recienCreada && <p className="ok-msg">Ingreso guardado. Si querés, sacale fotos al auto o agregá una nota.</p>}
        {mostrarTipos && tiposDisponibles.length > 1 && (
          <div className="seg" role="group" aria-label="Tipo">
            {tiposDisponibles.map(([k, l]) => (
              <button type="button" key={k} data-tipo={k} aria-pressed={k === tipo} disabled={ed} onClick={() => (setSinCargoPorSuite(false), setTipo(k))}>
                {l}
              </button>
            ))}
          </div>
        )}
        <label className="nb">
          Nombre y apellido
          <input className="fe" value={nombre} onChange={(e) => setNombre(e.target.value)} onBlur={autocompletar} list="dl_nom" disabled={ed} autoFocus={!r} />
        </label>
        <datalist id="dl_nom">
          {sugerencias.map((n) => <option key={n} value={n} />)}
        </datalist>
        {pista && <p className="hint">{pista}</p>}
        <label className="ob full">
          Motivo del bloqueo
          <input className="fe" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: en reparación, reservada para gerencia" disabled={ed} />
        </label>
        <label className="os">
          Suite presidencial
          <select className="fe" value={suite} onChange={(e) => setSuite(e.target.value)} disabled={ed}>
            {suites.map((h) => <option key={h}>{h}</option>)}
          </select>
        </label>
        <label className="nb nv">
          N° de habitación
          <input className="fe" value={hab} onChange={(e) => cambiarHab(e.target.value)} inputMode="numeric" placeholder="Ej: 39 · vacío si no está alojado" maxLength={12} disabled={ed} />
        </label>
        <label className="nb nv">
          Patente
          <input className="fe" value={patente} onChange={(e) => setPatente(e.target.value.toUpperCase())} placeholder="Opcional" disabled={ed} autoFocus={llegando} />
        </label>
        <label className="nb nv">
          Vehículo (marca, modelo, color)
          <input className="fe" value={vehiculo} onChange={(e) => setVehiculo(e.target.value)} disabled={ed} />
        </label>
        <label>
          <span className="nb2">Check in</span>
          <span className="ob2">Bloqueada desde</span>
          <input type="date" className="fe" value={checkin} onChange={(e) => setCheckin(e.target.value)} required disabled={ed} />
        </label>
        <label>
          <span className="nb2">Check out</span>
          <span className="ob2">Hasta (inclusive)</span>
          <input type="date" className="fe" value={salidaCampo} onChange={(e) => setSalidaCampo(e.target.value)} required disabled={ed} />
        </label>
        {!pasillo && (
        <label>
          Cochera
          <select className="fe" value={cochera} onChange={(e) => setCochera(e.target.value)} disabled={ed}>
            <option value="">Sin asignar</option>
            {[...new Set([...lugares, ...(cochera ? [cochera] : [])])].map((s) => (
              <option key={s} value={s}>
                {s}
                {estadoLugar(s)}
              </option>
            ))}
          </select>
        </label>
        )}
        {autoSinSalida && (
          <div className="aviso-sal" role="alert">
            <span>
              ⚠ En la cochera {cochera} todavía figura el auto {autoSinSalida.patente || 'sin patente'} ({habTexto(autoSinSalida)}), que debía salir el{' '}
              {fmtCorta(autoSinSalida.checkout)} y nadie le dio salida. Fijate si ya se fue.
            </span>
            {can('salida') && (
              <button type="button" className="btn" onClick={liberarCochera} disabled={liberando}>
                {liberando ? 'Guardando…' : 'Ya se fue: darle salida'}
              </button>
            )}
          </div>
        )}
        <label className="cg">
          Valor por noche
          <input type="number" className="fe" value={tarifa} onChange={(e) => setTarifa(e.target.value)} min={0} step={500} inputMode="numeric" disabled={ed || (!!pasillo && !can('crear'))} />
        </label>
        <div className="calc cg">
          <div><small>Noches</small><b>{noches(checkin, salidaCampo)}</b></div>
          <div><small>Valor total</small><b>{money(valorTotal)}</b></div>
          <div><small>Abonó</small><b>{money(abonado)}</b></div>
          <div><small>Saldo pendiente</small><b style={{ color: saldoPend > 0 ? 'var(--debt)' : 'var(--ok)' }}>{money(saldoPend)}</b></div>
        </div>
        <div className="pays cg">
          <h4>Pagos</h4>
          {pagos.length ? (
            pagos.map((p, i) => (
              <div className="li" key={p.id ?? `n${i}`}>
                <div className="grow">
                  <b>{money(p.monto)}</b> · {p.medio}
                  {!p.id && <> <span className="pill">sin guardar</span></>}
                  <small>{p.id ? `${fmtFechaHora(p.fecha)} · ${nombreDe(p.usuario)} · ${p.area ?? ''}` : 'Se registra al guardar'}</small>
                </div>
                {(can('eliminar') || !p.id) && (
                  <button type="button" className="mini" onClick={() => quitarPago(i)}>Quitar</button>
                )}
              </div>
            ))
          ) : (
            <p className="empty">Sin pagos registrados.</p>
          )}
          {puedeCobrar && (
            <div className="payadd">
              <input type="number" placeholder="Monto" min={0} inputMode="numeric" value={montoNuevo} onChange={(e) => setMontoManual(e.target.value)} aria-label="Monto" />
              <select value={medioNuevo} onChange={(e) => setMedioNuevo(e.target.value as Medio)} aria-label="Medio de pago">
                {MEDIOS.map((m) => <option key={m}>{m}</option>)}
              </select>
              <button type="button" className="btn" onClick={agregarPago}>Agregar pago</button>
              <button type="button" className="btn" onClick={() => setMontoManual(null)}>Cobrar saldo</button>
            </div>
          )}
        </div>
        {r ? (
          <>
            <Notas reserva={r} />
            {!esBloqueo(r) && !(esSuite(r) && !llegando) && <Fotos reserva={r} />}
          </>
        ) : (
          <>
            <label className="full">
              Nota (opcional)
              <textarea className="fe" rows={2} maxLength={1000} value={notaInicial} onChange={(e) => setNotaInicial(e.target.value)} placeholder="Ej: auto de un amigo del dueño, se va mañana" />
            </label>
            {!bloqueo && !esSuiteTipo && <FotosNuevas fotos={fotosNuevas} setFotos={setFotosNuevas} />}
          </>
        )}
        {ed && <p className="full empty">Tu área ({area}) puede ver estos datos pero no modificarlos.</p>}
        <p className="err" role="alert">{error}</p>
        <div className={`acts${pendiente ? ' cargando' : ''}`}>
          {r && can('eliminar') && (
            <button type="button" className="btn r" onClick={borrar}>{borrarArmado ? '¿Seguro? Tocá de nuevo' : 'Eliminar'}</button>
          )}
          {r && esBloqueo(r) && activa && (can('salida') || can('cancelar')) && (
            <button type="button" className="btn" onClick={() => ejecutar(() => cambiarEstado({ id: r.id, accion: 'desbloquear' }))}>Desbloquear</button>
          )}
          {r && esSuite(r) && activa && !llegando && can('cancelar') && (
            <button type="button" className="btn" onClick={() => ejecutar(() => cambiarEstado({ id: r.id, accion: 'sin_auto' }))}>No trae auto</button>
          )}
          {r && esSuite(r) && activa && !llegando && can('editar') && (
            <button type="button" className="btn y" onClick={llegoConAuto}>Llegó con auto</button>
          )}
          {r && !esBloqueo(r) && !esSuite(r) && can('cancelar') &&
            (activa ? (
              <button type="button" className="btn" onClick={() => ejecutar(() => cambiarEstado({ id: r.id, accion: 'cancelar' }))}>Cancelar reserva</button>
            ) : (
              <button type="button" className="btn" onClick={reabrir}>Reabrir</button>
            ))}
          {r && !esBloqueo(r) && !esSuite(r) && activa && can('salida') && (
            <button type="button" className="btn" onClick={darSalida}>Dar salida</button>
          )}
          {(puedeEditar || puedeCobrar) && (
            <button type="submit" className="btn y" disabled={pendiente}>{pendiente ? (fotosNuevas.length ? 'Guardando y subiendo fotos…' : 'Guardando…') : 'Guardar'}</button>
          )}
        </div>
        {r && (
          <div className="log">
            {historial === null ? (
              'Cargando historial…'
            ) : historial.length ? (
              <>
                <b>Historial</b>
                {historial.map((e) => (
                  <div key={e.id}>
                    {fmtFechaHora(e.fecha)} · {e.usuario_nombre || '—'} · {e.area ?? ''} · {accionLegible(e)}
                    {e.accion === 'UPDATE' && detalleLegible(e).length > 0 && `: ${detalleLegible(e).slice(0, 3).join('; ')}`}
                  </div>
                ))}
              </>
            ) : null}
          </div>
        )}
      </form>
    </>
  );
}
