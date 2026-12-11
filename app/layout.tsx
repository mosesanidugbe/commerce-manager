import type { Metadata } from 'next'
import type { CSSProperties, ReactNode } from 'react'
import '@fontsource-variable/dm-sans'
import './globals.css'
import { brand, productBrand } from '@/lib/config'

const title = productBrand.name + ' · WhatsApp commerce, in order'

export const metadata: Metadata = {
  title: { default: title, template: '%s | ' + productBrand.name },
  description: productBrand.description,
  applicationName: productBrand.name,
  openGraph: { title, description: productBrand.description, siteName: productBrand.name, type: 'website' },
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const theme = Object.fromEntries(Object.entries(brand.colors).map(([key, color]) => ['--' + key, color])) as CSSProperties
  return <html lang={brand.locale}><body style={theme}>{children}</body></html>
}
