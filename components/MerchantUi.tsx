'use client'

import { ArrowUpRight, Box, CircleAlert, Clock3, History as HistoryIcon, LockKeyhole, RotateCcw, ShoppingBag, Sparkles, Store } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import type { ReactNode } from 'react'
import type { Order, Variant } from '@/lib/contracts'
import { brand, fallbackProductImage, money, productBrand } from '@/lib/config'

export type ActionRunner = (action: () => Promise<unknown>, success: string) => Promise<boolean>

const dateFormat = new Intl.DateTimeFormat(brand.locale, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: brand.timeZone,
})

export function merchantDate(date: string | null) {
  if (!date) return '—'
  const instant = new Date(date)
  return Number.isNaN(instant.getTime()) ? '—' : dateFormat.format(instant)
}

export function StatusPill({ status }: { status: Order['status'] }) {
  return <span className={'cm-pill cm-status-' + status}><i aria-hidden="true" />{status}</span>
}

export function StockPill({ variant }: { variant: Variant }) {
  if (!variant.active) return <span className="cm-pill cm-status-cancelled"><i aria-hidden="true" />Archived</span>
  const tone = variant.available === 0 ? 'out' : variant.available <= brand.lowStock ? 'low' : 'in'
  const label = tone === 'out' ? 'Out of stock' : tone === 'low' ? 'Low stock' : 'In stock'
  return <span className={'cm-pill cm-stock-' + tone}><i aria-hidden="true" />{label}</span>
}

export function Ref({ reference }: { reference: string }) {
  return <span className="cm-ref">{reference}</span>
}

export function Amount({ value }: { value: number }) {
  return <span className="cm-money">{money(value)}</span>
}

export function ProductThumb({ image, alt = '' }: { image: string | null; alt?: string }) {
  const safe = image && /^\/products\/[a-z0-9-]+\.svg$/.test(image) ? image : fallbackProductImage
  return <Image className="cm-thumb" src={safe} width={54} height={56} alt={alt} unoptimized />
}

export function EmptyState({ title, detail, icon = 'order' }: { title: string; detail: string; icon?: 'order' | 'inventory' | 'activity' }) {
  const Icon = icon === 'inventory' ? Box : icon === 'activity' ? HistoryIcon : ShoppingBag
  return <div className="cm-empty"><div className="cm-icon-tile"><Icon size={19} aria-hidden="true" /></div><strong>{title}</strong><p>{detail}</p></div>
}

export function Notice({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  const Icon = tone === 'error' ? CircleAlert : tone === 'success' ? Sparkles : LockKeyhole
  return <div className={'cm-notice cm-notice-' + tone} role={tone === 'error' ? 'alert' : 'status'}><Icon size={17} aria-hidden="true" /><div>{children}</div></div>
}

export function BrandMark() {
  return <Image className="cm-brand-glyph" src={productBrand.mark} width={36} height={36} alt="" unoptimized />
}

export function MerchantGate({ status, error, busy, retry, enter }: {
  status: 'loading' | 'gate' | 'error'; error: string; busy: boolean; retry: () => void; enter: () => void
}) {
  return (
    <div className="cm-workspace cm-gate-outer">
      <header className="cm-gate-header">
        <Link className="cm-wordmark" href="/"><BrandMark /><span>{productBrand.name}<small>MERCHANT WORKSPACE</small></span></Link>
        <span className="cm-demo-badge"><span /> Demo workspace</span>
      </header>
      <main className="cm-gate-card">
        <div className="cm-gate-intro">
          <div className="cm-gate-grid" aria-hidden="true"><i /><i /><i /></div>
          <div className="cm-gate-illustration" aria-hidden="true"><Store strokeWidth={1.5} size={38} /></div>
          <div className="cm-kicker cm-kicker-light"><span /> INDEPENDENT COMMERCE SOFTWARE</div>
          <h1>From chat to stockroom.</h1>
          <p>Try the merchant side of {productBrand.name} with sample orders and inventory for {brand.name}.</p>
          <div className="cm-gate-line"><LockKeyhole size={14} aria-hidden="true" /> PRIVATE TO THIS BROWSER</div>
        </div>
        <section className="cm-gate-controls" aria-labelledby="cm-gate-title">
          <div className="cm-icon-tile"><LockKeyhole size={22} aria-hidden="true" /></div>
          <p className="cm-kicker"><span /> Safe to explore</p>
          <h2 id="cm-gate-title">Merchant sandbox</h2>
          <p>Try a restock or record a simulated transfer. This is a demo workspace, not a real merchant account.</p>
          <ul className="cm-gate-list">
            <li><Box size={16} aria-hidden="true" /> Same sample inventory as your demo storefront</li>
            <li><Clock3 size={16} aria-hidden="true" /> Reservations expire automatically</li>
            <li><LockKeyhole size={16} aria-hidden="true" /> No real bank details or payments</li>
          </ul>
          {error ? <Notice tone="error">{error}</Notice> : null}
          {status === 'error'
            ? <button type="button" onClick={retry} className="cm-button cm-primary"><RotateCcw size={17} aria-hidden="true" /> Try again</button>
            : <button type="button" onClick={enter} className="cm-button cm-primary" disabled={busy || status === 'loading'}>
              {status === 'loading' ? 'Checking workspace…' : busy ? 'Opening sandbox…' : 'Enter merchant sandbox'}<ArrowUpRight size={17} aria-hidden="true" />
            </button>}
          <Link className="cm-text-link" href="/">Back to demo storefront <ArrowUpRight size={14} aria-hidden="true" /></Link>
        </section>
      </main>
      <footer className="cm-gate-footer">{brand.name} is a fictional merchant. No real products or payments.</footer>
    </div>
  )
}
