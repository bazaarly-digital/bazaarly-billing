import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Keeps the login fresh and sends signed-out visitors to /login.
// /b/<secret> is the customer's bill link: public, and it reads only that one bill.
export async function middleware(req: NextRequest) {
  if (/^\/b\/[0-9a-f]{64}$/.test(req.nextUrl.pathname)) return NextResponse.next()
  // signed by Supabase / Razorpay / Vercel cron / Bazaarly's control centre, or Bazaarly's help link: each route checks its own signature or secret
  if (['/api/hooks/send-sms', '/api/hooks/razorpay', '/api/cron/daily', '/api/bazaarly', '/help/enter', '/help/ended'].includes(req.nextUrl.pathname)) return NextResponse.next()
  let res = NextResponse.next({ request: req })
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list: { name: string; value: string; options?: any }[]) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value))
        res = NextResponse.next({ request: req })
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
      },
    },
  })
  const { data: { user } } = await sb.auth.getUser()
  const open = req.nextUrl.pathname.startsWith('/login') || req.nextUrl.pathname.startsWith('/signup') ||
    ['/terms', '/privacy', '/refunds', '/contact'].includes(req.nextUrl.pathname)   // legal pages are public (decision 122)
  if (!user && !open) return NextResponse.redirect(new URL('/login', req.url))
  return res
}

export const config = { matcher: ['/((?!_next/|favicon.ico|.*\\.(?:png|svg|ico)$).*)'] }
