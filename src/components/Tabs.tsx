'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/', label: 'Plano' },
  { href: '/reservas', label: 'Reservas' },
  { href: '/cambios', label: 'Registro de cambios' },
];

export function Tabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Secciones">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
