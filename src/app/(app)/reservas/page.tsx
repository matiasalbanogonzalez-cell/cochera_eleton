import { getDatos, VENTANA_DIAS } from '@/lib/dal';
import { ListaReservas } from '@/components/ListaReservas';

import { connection } from 'next/server';

export default async function ReservasPage({ searchParams }: { searchParams: Promise<{ historial?: string }> }) {
  await connection();
  const { historial } = await searchParams;
  const completo = historial === '1';
  // Con ?historial=1 se traen todas las reservas; si no, las del layout (activas + últimos días).
  const todas = completo ? (await getDatos(true)).reservas : null;
  return <ListaReservas todas={todas} ventana={VENTANA_DIAS} />;
}
