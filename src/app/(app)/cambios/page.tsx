import { getAuditoria } from '@/lib/dal';
import { RegistroCambios } from '@/components/RegistroCambios';

const PASO = 300;

import { connection } from 'next/server';

export default async function CambiosPage({ searchParams }: { searchParams: Promise<{ area?: string; q?: string; n?: string }> }) {
  await connection();
  const { area = '', q = '', n } = await searchParams;
  const limite = Math.min(5000, Math.max(PASO, Number(n) || PASO));
  const cambios = await getAuditoria({ area: area || undefined, q: q || undefined, limite });
  return <RegistroCambios cambios={cambios} area={area} q={q} limite={limite} paso={PASO} />;
}
