import './globals.css'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Ease Bill', description: 'Jewellery billing by Bazaarly' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Baloo+Tamma+2:wght@800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  )
}
