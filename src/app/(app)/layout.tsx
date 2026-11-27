import { Suspense } from 'react';
import { connection } from 'next/server';
import { getDatos, requireSesion } from '@/lib/dal';
import { hoyServidor } from '@/lib/zona';
import { AppProvider } from '@/components/AppProvider';
import { Header } from '@/components/Header';
import { Kpis } from '@/components/Kpis';
import { Nota } from '@/components/Nota';
import { Tabs } from '@/components/Tabs';
import { ReservaModal } from '@/components/reserva/ReservaModal';

/** Lo que depende de la sesión (cookies) y de la base se resuelve por pedido, dentro de Suspense. */
async function ConSesion({ children }: { children: React.ReactNode }) {
  // Todo lo de acá depende del pedido (sesión, datos y la fecha de hoy): nunca se prerenderiza.
  await connection();
  const sesion = await requireSesion();
  const datos = await getDatos();
  return (
    <AppProvider sesion={sesion} datos={datos} hoy={hoyServidor()}>
      <Header />
      <Nota />
      <Kpis />
      <Tabs />
      <main>{children}</main>
      <ReservaModal />
    </AppProvider>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="vacio">Cargando cochera…</p>}>
      <ConSesion>{children}</ConSesion>
    </Suspense>
  );
}
