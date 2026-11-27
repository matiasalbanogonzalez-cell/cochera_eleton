import type { Metadata } from 'next';
import { Configuracion } from '@/components/config/Configuracion';

export const metadata: Metadata = { title: 'Configuración · Cochera cubierta' };

export default function ConfiguracionPage() {
  return <Configuracion />;
}
