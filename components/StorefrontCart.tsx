'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, Check, ChevronDown, CircleAlert, Clock3, MessageCircle, Minus, Plus, ShoppingBag, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { brand, money } from '@/lib/config'
import type { Order, Product, Variant } from '@/lib/contracts'

export const conditionLabel: Record<Variant['condition'], string> = {
  new: 'New',
  'pre-loved': 'Pre-loved',
  decant: 'Decant',
}

export type CartLine = {
  id: string
  quantity: number
  product?: Product
  variant?: Variant
}

function StockLabel({ variant }: { variant: Variant }) {
  const state = variant.available === 0 ? 'out' : variant.available <= brand.lowStock ? 'low' : 'stock'
  return (
    <span className={'bv-availability bv-availability-' + state}>
      <i aria-hidden="true" />{state === 'out' ? 'Out of stock' : state === 'low' ? 'Only ' + variant.available + ' left' : variant.available + ' available'}
    </span>
  )
}

export function ProductCard({ product, variants, cart, onAdd }: {
  product: Product
  variants: Variant[]
  cart: Record<string, number>
  onAdd: (product: Product, variant: Variant) => void
}) {
  const [choice, setChoice] = useState('')
  const variant = variants.find(item => item.id === choice) ?? variants[0]
  const quantity = cart[variant.id] ?? 0
  const soldOut = variant.available === 0
  const reachedLimit = quantity >= variant.available
  return (
    <article className="bv-card" aria-labelledby={'title-' + product.id}>
      <div className="bv-card-image" data-out={soldOut}>
        <Image fill unoptimized src={product.image || '/bottles/default.svg'} sizes="(max-width: 630px) 50vw, (max-width: 960px) 50vw, 33vw" alt={'Illustrative bottle for ' + product.name} />
        <span className={'bv-condition bv-condition-' + variant.condition}>{conditionLabel[variant.condition]}</span>
        {soldOut && <span className="bv-sold-out">Sold out</span>}
        {quantity > 0 && <span className="bv-inbag"><Check size={13} aria-hidden="true" />{quantity} in bag</span>}
      </div>
      <div className="bv-card-copy">
        <p className="bv-product-brand">{product.brand}</p>
        <h3 id={'title-' + product.id}>{product.name}</h3>
        <p className="bv-product-description">{product.description}</p>
        <div className="bv-product-select-area">
          {variants.length > 1 ? (
            <label className="bv-product-select">
              <span className="sr-only">Size and type for {product.name}</span>
              <select value={variant.id} onChange={event => setChoice(event.target.value)}>
                {variants.map(item => <option key={item.id} value={item.id}>{item.size} · {conditionLabel[item.condition]}{item.available === 0 ? ' · Sold out' : ''}</option>)}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </label>
          ) : <p className="bv-product-size">{variant.size} <span aria-hidden="true">·</span> {conditionLabel[variant.condition]}</p>}
          <StockLabel variant={variant} />
        </div>
        <div className="bv-card-foot">
          <strong>{money(variant.price)}</strong>
          <button className="bv-add" type="button" disabled={reachedLimit} onClick={() => onAdd(product, variant)} aria-label={'Add ' + product.name + ' to bag'} title={soldOut ? 'Out of stock' : reachedLimit ? 'All available stock is in your bag' : 'Add to bag'}><Plus size={21} aria-hidden="true" /></button>
        </div>
      </div>
    </article>
  )
}

function expiryLabel(value: string) {
  return new Intl.DateTimeFormat(brand.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: brand.timeZone }).format(new Date(value))
}

export function StorefrontCart({ open, onClose, lines, valid, error, submitting, customerName, onNameChange, submit, placement, onQuantityChange, reservationMinutes }: {
  open: boolean
  onClose: () => void
  lines: CartLine[]
  valid: boolean
  error: string
  submitting: boolean
  customerName: string
  onNameChange: (value: string) => void
  submit: (event: React.FormEvent<HTMLFormElement>) => void
  placement: { order: Order; whatsappUrl: string | null } | null
  onQuantityChange: (id: string, qty: number) => void
  reservationMinutes?: number
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const total = lines.reduce((sum, line) => sum + (line.variant?.price ?? 0) * line.quantity, 0)
  const blocked = lines.some(line => !line.variant || line.quantity > line.variant.available)
  useEffect(() => {
    const panel = dialog.current
    if (open && panel && !panel.open) {
      panel.showModal()
      closeButton.current?.focus()
    } else if (!open && panel?.open) {
      panel.close()
    }
  }, [open])

  return (
    <dialog className="bv-drawer" ref={dialog} aria-labelledby="bv-drawer-title" onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.currentTarget === event.target) onClose() }}>
      <div className="bv-drawer-shell">
        <header className="bv-drawer-head">
          <div><p className="bv-small-label">The Collection</p><h2 id="bv-drawer-title">{placement ? 'Your reservation' : 'Your bag'}</h2></div>
          <button ref={closeButton} type="button" className="bv-icon-action" aria-label="Close bag" onClick={onClose}><X size={22} aria-hidden="true" /></button>
        </header>
        {placement ? (
          <div className="bv-drawer-content bv-success">
            <div className="bv-success-icon"><Check size={26} aria-hidden="true" /></div>
            <h3>Demo order reserved</h3>
            <p>Reference <strong className="bv-order-ref">{placement.order.reference}</strong></p>
            {placement.order.expiresAt && <p className="bv-expiry"><Clock3 size={15} aria-hidden="true" /> Held until {expiryLabel(placement.order.expiresAt)} (Lagos)</p>}
            <ul className="bv-order-preview">
              {placement.order.lines.map(line => <li key={line.variantId}><span>{line.quantity} × {line.productName} <small>{line.size} · {conditionLabel[line.condition]}</small></span><strong>{money(line.unitPrice * line.quantity)}</strong></li>)}
            </ul>
            <div className="bv-summary"><span>Items subtotal</span><strong>{money(placement.order.subtotal)}</strong></div>
            <p className="bv-cart-note">Delivery charges would be agreed on WhatsApp. This demo provides no bank details and does not accept payments.</p>
            {placement.whatsappUrl ? (
              <a className="bv-primary" href={placement.whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={19} aria-hidden="true" /> Open WhatsApp draft <span className="sr-only">(opens in a new tab)</span></a>
            ) : <p className="bv-error">WhatsApp is disabled until a demo recipient is configured. You can still review the order in your workspace.</p>}
            <Link href="/merchant" className="bv-secondary">View in merchant workspace <ArrowRight size={16} aria-hidden="true" /></Link>
            <p className="bv-cart-note">Nothing is sent automatically. The draft is marked as a test and routes only to the configured demo number.</p>
          </div>
        ) : lines.length === 0 ? (
          <div className="bv-drawer-content bv-bag-empty"><ShoppingBag size={38} aria-hidden="true" /><h3>Your bag is empty</h3><p>Explore the collection and add a fragrance to create a sample order.</p><button className="bv-primary" type="button" onClick={onClose}>Keep browsing <ArrowRight size={16} aria-hidden="true" /></button></div>
        ) : (
          <form className="bv-drawer-content" onSubmit={submit}>
            <ul className="bv-cart-list">
              {lines.map(line => {
                const name = line.product?.name ?? 'Unavailable item'
                return (
                  <li key={line.id} className="bv-cart-line">
                    <Image width={65} height={65} src={line.product?.image || '/bottles/default.svg'} unoptimized alt="" />
                    <div className="bv-cart-line-info">
                      <h3>{name}</h3>
                      {line.variant && <p>{line.variant.size} · {conditionLabel[line.variant.condition]}</p>}
                      {!line.variant && <p className="bv-cart-warning">This item is no longer listed.</p>}
                      {line.variant && line.quantity > line.variant.available && <p className="bv-cart-warning">Only {line.variant.available} available now.</p>}
                      <div className="bv-cart-line-actions">
                        <div className="bv-quantity" aria-label={'Quantity for ' + name}>
                          <button type="button" aria-label={'Decrease ' + name + ' quantity'} disabled={submitting} onClick={() => onQuantityChange(line.id, line.quantity - 1)}><Minus size={15} aria-hidden="true" /></button>
                          <span aria-live="polite">{line.quantity}</span>
                          <button type="button" aria-label={'Increase ' + name + ' quantity'} disabled={submitting || !line.variant || line.quantity >= line.variant.available} onClick={() => onQuantityChange(line.id, line.quantity + 1)}><Plus size={15} aria-hidden="true" /></button>
                        </div>
                        <button type="button" className="bv-remove" onClick={() => onQuantityChange(line.id, 0)} disabled={submitting} aria-label={'Remove ' + name}>Remove</button>
                      </div>
                    </div>
                    <strong>{line.variant ? money(line.variant.price * line.quantity) : '—'}</strong>
                  </li>
                )
              })}
            </ul>
            <div className="bv-summary"><span>Items subtotal</span><strong>{money(total)}</strong></div>
            <label className="bv-cart-name">Sample customer name <span>(optional)</span><input type="text" placeholder="e.g. Ada" autoComplete="off" maxLength={60} value={customerName} onChange={event => onNameChange(event.target.value)} disabled={submitting} /></label>
            <p className="bv-cart-note">Use a made-up name. No transfer or payment is required. {reservationMinutes ? 'Pending orders hold stock for ' + reservationMinutes + ' minutes.' : 'Pending orders temporarily hold stock.'}</p>
            {blocked && <p className="bv-error"><CircleAlert size={17} aria-hidden="true" /> Adjust or remove unavailable quantities to continue.</p>}
            {error && <p className="bv-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{error}</p>}
            <button className="bv-primary" type="submit" disabled={submitting || !valid}>{submitting ? 'Reserving stock…' : 'Reserve demo order'} <ArrowRight size={17} aria-hidden="true" /></button>
          </form>
        )}
      </div>
    </dialog>
  )
}
