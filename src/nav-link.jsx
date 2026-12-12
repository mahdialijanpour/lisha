'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLink({ href, className = '', ...props }) {
  const path = usePathname().replace(/\/$/, '');
  const active = path === href.replace(/\/$/, '');
  return (
    <Link
      href={href}
      className={active ? `${className} active`.trim() : className}
      aria-current={active ? 'page' : undefined}
      {...props}
    />
  );
}
