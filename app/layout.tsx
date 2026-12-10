import type { Metadata } from 'next'
import type { CSSProperties, ReactNode } from 'react'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/playfair-display'
import '@fontsource-variable/playfair-display/wght-italic.css'
import './globals.css'
import { brand } from '@/lib/config'

export const metadata: Metadata = {
  title: { default: brand.name + ' | Collection Demo', template: '%s | ' + brand.name },
  description: 'An unofficial, sample-only fragrance shop and merchant workspace.',
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const theme = Object.fromEntries(Object.entries(brand.colors).map(([key, color]) => ['--' + key, color])) as CSSProperties
  return <html lang={brand.locale}><body style={theme}>{children}</body></html>
}
