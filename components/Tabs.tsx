'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { Role } from '@/lib/staff'

const TABS: { href: string; label: string; roles?: Role[]; soon?: boolean }[] = [
  { href: '/bill', label: 'Bill' },
  { href: '/bills', label: 'Bills' },
  { href: '/customers', label: 'Customers' },
  { href: '/old-gold', label: 'Old gold' },
  { href: '/schemes', label: 'Schemes' },
  { href: '/day-close', label: 'Day close' },
  { href: '/reports', label: 'Reports', roles: ['owner', 'manager'] },
  { href: '/rates', label: "Today's rates" },
  { href: '/stock', label: 'Stock' },
  { href: '/staff', label: 'Staff', roles: ['owner'] },
  { href: '/activity', label: 'Activity log', roles: ['owner', 'manager'] },
  { href: '/settings', label: 'Settings', roles: ['owner'] },
  { href: '/plans', label: 'Plan', roles: ['owner'] },
]

export default function Tabs({ role }: { role: Role }) {
  const path = usePathname()
  return (
    <nav className="tabs">
      {TABS.filter((t) => !t.roles || t.roles.includes(role)).map((t) =>
        t.soon ? <a key={t.href} className="soon" title="Coming in a later step">{t.label}</a>
          : <Link key={t.href} href={t.href} className={path === t.href || path.startsWith(t.href + '/') ? 'on' : ''}>{t.label}</Link>)}
    </nav>
  )
}
