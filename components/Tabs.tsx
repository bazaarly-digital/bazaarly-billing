'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Role } from '@/lib/staff'

const TABS: { href: string; label: string; roles?: Role[]; soon?: boolean }[] = [
  { href: '/bill', label: 'Bill', soon: true },
  { href: '/rates', label: "Today's rates" },
  { href: '/stock', label: 'Stock', soon: true },
  { href: '/customers', label: 'Customers', soon: true },
  { href: '/staff', label: 'Staff', roles: ['owner'] },
  { href: '/activity', label: 'Activity log', roles: ['owner', 'manager'] },
]

export default function Tabs({ role }: { role: Role }) {
  const path = usePathname()
  return (
    <nav className="tabs">
      {TABS.filter((t) => !t.roles || t.roles.includes(role)).map((t) =>
        t.soon ? <a key={t.href} className="soon" title="Coming in a later step">{t.label}</a>
          : <Link key={t.href} href={t.href} className={path.startsWith(t.href) ? 'on' : ''}>{t.label}</Link>)}
    </nav>
  )
}
