'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { puede } from '@/lib/dominio/permisos';
import { todosLosLugares } from '@/lib/dominio/plano';
import { estadoSalida, type EstadoSalida } from '@/lib/dominio/reservas';
import { ZONA_HORARIA } from '@/lib/zona';
import { useAhora } from '@/lib/useAhora';
import type { Datos, PasilloId, Permiso, Reserva, Sesion, Tipo } from '@/lib/types';

export interface Preset {
  cochera?: string;
  tipo?: Tipo;
  /** Auto nuevo en un pasillo, en la posición donde se tocó. */
  pasillo?: PasilloId;
  pos_x?: number;
  pos_y?: number;
}

interface FormAbierto {
  /** Reserva abierta (se busca en los datos en vivo para ver siempre lo último). */
  id: string | null;
  /** Copia por si la reserva no está en los datos en vivo (ej. del historial completo). */
  respaldo: Reserva | null;
  preset?: Preset;
  /** Recién guardada: la ficha sigue abierta para agregar fotos y notas. */
  recienCreada?: boolean;
}

interface Ctx {
  sesion: Sesion;
  datos: Datos;
  hoy: string;
  dia: string;
  setDia: (d: string) => void;
  can: (p: Permiso) => boolean;
  lugares: string[];
  nombreDe: (userId: string | null | undefined) => string;
  form: FormAbierto | null;
  /** Reserva de la ficha abierta (null = ingreso nuevo). */
  reservaAbierta: Reserva | null;
  abrirReserva: (reserva: Reserva | null, preset?: Preset) => void;
  mostrarRecienCreada: (id: string) => void;
  cerrarReserva: () => void;
  nota: string;
  setNota: (t: string) => void;
  /** Hora actual del hotel (HH:MM), se actualiza sola. */
  hora: string;
  /** Si el auto ya debía salir y nadie le dio salida: sale_hoy, demorado o vencido. */
  estadoSalidaDe: (r: Reserva) => EstadoSalida | null;
}

const horaDelHotel = (ms: number) =>
  new Intl.DateTimeFormat('es-AR', { timeZone: ZONA_HORARIA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);

const AppContext = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error('useApp fuera de AppProvider');
  return c;
}

const TABLAS_EN_VIVO = ['reservas', 'pagos', 'notas', 'fotos', 'config', 'areas', 'perfiles'];

export function AppProvider({ sesion, datos, hoy, children }: { sesion: Sesion; datos: Datos; hoy: string; children: React.ReactNode }) {
  const router = useRouter();
  const [dia, setDia] = useState(hoy);
  const [form, setForm] = useState<FormAbierto | null>(null);
  const [aviso, setAviso] = useState('');
  const [avisoAreaCerrado, setAvisoAreaCerrado] = useState(false);
  // Se calcula en cada render (no se congela al montar): si Administración asigna el área,
  // el tiempo real refresca la sesión y el cartel desaparece solo.
  const sinArea = !sesion.perfil?.area || !sesion.perfil?.activo;
  const avisoArea = sinArea && !avisoAreaCerrado
    ? (sesion.perfil?.activo === false
        ? 'Tu usuario está desactivado. Pedile a Administración que lo vuelva a activar.'
        : 'Tu usuario todavía no tiene un área asignada. Pedile a Administración que te asigne una.')
    : '';
  const nota = aviso || avisoArea;
  const setNota = (t: string) => {
    if (!t && !aviso) setAvisoAreaCerrado(true);
    setAviso(t);
  };
  const hora = horaDelHotel(useAhora(30_000));
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Tiempo real: cuando otro dispositivo cambia algo, se vuelve a pedir la página al servidor.
  useEffect(() => {
    const supabase = createClient();
    const recargar = () => {
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => router.refresh(), 400);
    };
    const canal = supabase.channel('cochera');
    TABLAS_EN_VIVO.forEach((table) => canal.on('postgres_changes', { event: '*', schema: 'public', table }, recargar));
    canal.subscribe();
    const alVolver = () => !document.hidden && recargar();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      supabase.removeChannel(canal);
      if (temporizador.current) clearTimeout(temporizador.current);
    };
  }, [router]);

  const can = useCallback((p: Permiso) => puede(sesion.permisos, p), [sesion.permisos]);
  const nombres = useMemo(() => new Map(datos.perfiles.map((p) => [p.id, p.nombre || p.email])), [datos.perfiles]);
  const lugares = useMemo(() => todosLosLugares(datos.config), [datos.config]);
  const reservaAbierta = form?.id ? (datos.reservas.find((r) => r.id === form.id) ?? form.respaldo) : null;

  const valor: Ctx = {
    sesion,
    datos,
    hoy,
    dia,
    setDia,
    can,
    lugares,
    nombreDe: (id) => (id && nombres.get(id)) || '—',
    form,
    reservaAbierta,
    abrirReserva: (reserva, preset) => {
      // Autos en pasillo: cualquier usuario con área. El resto de los ingresos: permiso "crear".
      if (!reserva && !preset?.pasillo && !puede(sesion.permisos, 'crear')) return setNota('Tu área no tiene permiso para cargar ingresos.');
      setForm({ id: reserva?.id ?? null, respaldo: reserva, preset });
    },
    mostrarRecienCreada: (id) => setForm({ id, respaldo: null, recienCreada: true }),
    cerrarReserva: () => setForm(null),
    nota,
    setNota,
    hora,
    estadoSalidaDe: (r) => estadoSalida(r, hoy, hora, datos.config.hora_salida || '13:00'),
  };
  return <AppContext.Provider value={valor}>{children}</AppContext.Provider>;
}
