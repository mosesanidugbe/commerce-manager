'use client'

import { ArrowDownRight, ArrowUpRight, Check, CircleDollarSign, Clock3, PackageCheck, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '@/lib/client'
import { money } from '@/lib/config'
import type { Order, Product } from '@/lib/contracts'
import { Amount, EmptyState, merchantDate, Notice, Ref, StatusPill } from './MerchantUi'
import type { ActionRunner } from './MerchantUi'

type LineForm = { variantId: string; quantity: string }
type OrderDraft = { customerName: string; deliveryFee: string; notes: string; items: LineForm[] }
export type OrderView = { id: string; edit: boolean } | null
type OrderAction = 'pay' | 'fulfil' | 'cancel'

const conditions = { new: 'New', 'pre-loved': 'Pre-loved', decant: 'Decant' }
const statuses = ['all', 'pending', 'paid', 'cancelled', 'fulfilled'] as const

function initialDraft(order: Order | null): OrderDraft {
  return {
    customerName: order?.customerName ?? '',
    deliveryFee: order?.deliveryFee.toString() ?? '0',
    notes: order?.notes ?? '',
    items: order?.lines.map((line) => ({ variantId: line.variantId, quantity: String(line.quantity) })) ?? [{ variantId: '', quantity: '1' }],
  }
}

export function OrdersSection({ orders, products, selected, setSelected, creating, setCreating, busy, runAction }: {
  orders: Order[]; products: Product[]; selected: OrderView; setSelected: (next: OrderView) => void;
  creating: boolean; setCreating: (next: boolean) => void; busy: boolean; runAction: ActionRunner;
}) {
  const [status, setStatus] = useState<(typeof statuses)[number]>('all')
  const [search, setSearch] = useState('')
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!creating && !selected) return
    const heading = section.current?.querySelector<HTMLHeadingElement>('.cm-editor h2')
    heading?.scrollIntoView({ block: 'start', behavior: 'instant' })
    heading?.focus({ preventScroll: true })
  }, [creating, selected])
  const current = selected ? orders.find((order) => order.id === selected.id) : undefined
  const query = search.trim().toLocaleLowerCase()
  const filtered = orders.filter((order) => {
    return (status === 'all' || order.status === status) &&
      (!query || (order.reference + ' ' + order.customerName + ' ' + order.lines.map((line) => line.productName).join(' ')).toLocaleLowerCase().includes(query))
  })
  return (
    <section className="cm-section" ref={section}>
      <div className="cm-section-intro">
        <div>
          <div className="cm-kicker"><span /> Order desk</div>
          <h1 tabIndex={-1}>Orders</h1>
          <p>Review enquiries, agree delivery and record transfers after you verify them.</p>
        </div>
        {!creating ? <button type="button" onClick={() => { setSelected(null); setCreating(true) }} className="cm-button cm-primary"><Plus size={18} aria-hidden="true" /> New manual order</button> : null}
      </div>
      {creating ? <OrderForm key="new" order={null} products={products} busy={busy} runAction={runAction} onClose={() => setCreating(false)} /> : null}
      {!creating && current && selected?.edit && current.status === 'pending'
        ? <OrderForm key={current.id} order={current} products={products} busy={busy} runAction={runAction} onClose={() => setSelected({id: current.id, edit: false})} />
        : !creating && current ? <OrderDetail key={current.id + current.status} order={current} busy={busy} runAction={runAction} onClose={() => setSelected(null)} onEdit={() => setSelected({id:current.id, edit:true})} /> : null}
      <div className="cm-card cm-list-card">
        <div className="cm-filter-row">
          <label className="cm-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search orders</span>
            <input type="search" placeholder="Search name, reference or fragrance" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label className="cm-small-select"><span className="sr-only">Filter order status</span><select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            {statuses.map((key) => <option key={key} value={key}>{key === 'all' ? 'All statuses' : key.charAt(0).toUpperCase() + key.slice(1)}</option>)}
          </select></label>
        </div>
        {filtered.length ? <div className="cm-order-list">
          <div className="cm-order-list-labels" aria-hidden="true"><span>Customer / Reference</span><span>Placed</span><span>Status</span><span>Total</span><span /></div>
          {filtered.map((order) => <div className={'cm-order-row' + (selected?.id === order.id ? ' cm-selected-row' : '')} key={order.id}>
            <div className="cm-order-name"><strong>{order.customerName}</strong><Ref reference={order.reference} /></div>
            <span className="cm-row-date">{merchantDate(order.createdAt)}</span>
            <StatusPill status={order.status} />
            <Amount value={order.total} />
            <button type="button" className="cm-icon-button cm-row-open" aria-label={'View order ' + order.reference} onClick={() => { setCreating(false); setSelected({id: order.id, edit: false}) }}><ArrowUpRight size={18} aria-hidden="true" /></button>
          </div>)}
        </div> : <EmptyState title="No matching orders" detail="New reservations and manual orders will appear here." />}
      </div>
    </section>
  )
}

function OrderForm({ order, products, busy, runAction, onClose }: {
  order: Order | null; products: Product[]; busy: boolean; runAction: ActionRunner; onClose: () => void
}) {
  const [draft, setDraft] = useState(() => initialDraft(order))
  const [formError, setFormError] = useState('')
  const choices = products.flatMap((product) => product.variants.map((variant) => ({ product, variant })))
    .filter(({product, variant}) => product.active && variant.active)
  const retained = order?.lines ?? []
  const chosen = (id: string) => choices.find(({variant}) => variant.id === id)
  const savedLine = (id: string) => retained.find((line) => line.variantId === id)
  const getUnitPrice = (id: string) => savedLine(id)?.unitPrice ?? chosen(id)?.variant.price ?? 0
  const maxQuantity = (id: string) => {
    const selected = chosen(id)
    const ownQuantity = savedLine(id)?.quantity ?? 0
    return Math.min(99, selected ? selected.variant.available + ownQuantity : ownQuantity)
  }
  const subtotal = draft.items.reduce((sum, item) => sum + getUnitPrice(item.variantId) * (Number(item.quantity) || 0), 0)
  const update = (key: 'customerName' | 'deliveryFee' | 'notes', value: string) => setDraft((previous) => ({ ...previous, [key]: value }))
  const updateLine = (index: number, next: Partial<LineForm>) => setDraft((previous) => ({
    ...previous,
    items: previous.items.map((item, rowIndex) => rowIndex === index ? { ...item, ...next } : item),
  }))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.customerName.trim()
    if (!name) { setFormError('Enter a sample customer name.'); return }
    const items = draft.items.map((line) => ({ variantId: line.variantId, quantity: Number(line.quantity) }))
    if (items.some((line) => !line.variantId || !Number.isInteger(line.quantity) || line.quantity < 1)) {
      setFormError('Choose a variant and a whole quantity for every line.'); return
    }
    if (new Set(items.map((item) => item.variantId)).size !== items.length) {
      setFormError('Each variant may appear once. Increase its quantity instead.'); return
    }
    if (items.some((line) => line.quantity > maxQuantity(line.variantId))) {
      setFormError('One of these quantities exceeds the available stock.'); return
    }
    const deliveryFee = Number(draft.deliveryFee)
    if (!Number.isInteger(deliveryFee) || deliveryFee < 0 || deliveryFee > 10_000_000) {
      setFormError('Enter a delivery fee from ₦0 to ₦10,000,000.'); return
    }
    setFormError('')
    const saved = await runAction(() => api(order ? '/api/merchant/orders/' + order.id : '/api/merchant/orders', {
      method: order ? 'PATCH' : 'POST',
      body: { customerName: name, items, deliveryFee, notes: draft.notes.trim() },
    }), order ? 'Order details saved.' : 'Manual order created and stock reserved.')
    if (saved) onClose()
  }

  return (
    <div className="cm-card cm-editor" aria-labelledby="cm-order-form-title">
      <div className="cm-card-head">
        <div><p className="cm-kicker"><span /> {order ? order.reference : 'Merchant order'}</p>
          <h2 id="cm-order-form-title" tabIndex={-1}>{order ? 'Edit pending order' : 'New manual order'}</h2>
          <p>{order ? 'Retained lines keep the prices originally agreed.' : 'Use a sample name. Stock is reserved until payment is recorded or the order expires.'}</p></div>
        <button type="button" className="cm-icon-button" aria-label="Close order editor" onClick={onClose} disabled={busy}><X size={19} aria-hidden="true" /></button>
      </div>
      <form onSubmit={submit} className="cm-form">
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <div className="cm-form-pair">
          <label>Customer name<input required maxLength={80} value={draft.customerName} onChange={(e) => update('customerName', e.target.value)} placeholder="e.g. Ada (sample)" /></label>
          <label>Agreed delivery charge (₦)<input required type="number" min={0} max={10_000_000} step={1} value={draft.deliveryFee} onChange={(e) => update('deliveryFee', e.target.value)} /></label>
        </div>
        <fieldset className="cm-lines">
          <legend>Fragrance lines</legend>
          {draft.items.map((item, index) => {
            const options = choices.filter(({ variant }) => (variant.available > 0 || savedLine(variant.id)) || variant.id === item.variantId)
            const missing = savedLine(item.variantId)
            return <div className="cm-line-editor" key={index}>
              <label>Fragrance {index + 1}<select required value={item.variantId} onChange={(event) => updateLine(index, {variantId: event.target.value, quantity: '1'})}>
                <option value="">Select a fragrance</option>
                {options.map(({product, variant}) => <option key={variant.id} value={variant.id}>
                  {product.name} · {variant.size} · {conditions[variant.condition]} ({maxQuantity(variant.id)} available)
                </option>)}
                {missing && !chosen(item.variantId) ? <option value={missing.variantId}>{missing.productName} · {missing.size} (existing line)</option> : null}
              </select></label>
              <label>Quantity {index + 1}<input required type="number" inputMode="numeric" min={1} max={item.variantId ? maxQuantity(item.variantId) : undefined} step={1} value={item.quantity} onChange={(event) => updateLine(index, {quantity: event.target.value})} /></label>
              <button type="button" aria-label={'Remove line ' + String(index + 1)} disabled={draft.items.length < 2 || busy} className="cm-icon-button cm-remove" onClick={() => setDraft((previous) => ({...previous, items: previous.items.filter((_, i) => i !== index)}))}><Trash2 size={17} aria-hidden="true" /></button>
            </div>
          })}
        </fieldset>
        <button className="cm-button cm-secondary cm-fit" type="button" disabled={draft.items.length >= 24 || busy} onClick={() => setDraft((previous) => ({...previous, items: [...previous.items, {variantId: '', quantity: '1'}]}))}><Plus size={16} aria-hidden="true" /> Add fragrance line</button>
        <label>Order notes <span className="cm-muted">(optional)</span><textarea rows={2} maxLength={400} value={draft.notes} onChange={(e) => update('notes', e.target.value)} placeholder="e.g. Confirm delivery window over WhatsApp" /></label>
        <div className="cm-form-footer"><span>Order estimate <strong><Amount value={subtotal + (Number(draft.deliveryFee) || 0)} /></strong></span>
          <button type="submit" className="cm-button cm-primary" disabled={busy}>{busy ? 'Saving…' : order ? 'Save changes' : 'Create pending order'} <ArrowUpRight size={16} aria-hidden="true" /></button>
        </div>
      </form>
    </div>
  )
}

function OrderDetail({order, busy, runAction, onClose, onEdit}: {
  order: Order; busy: boolean; runAction: ActionRunner; onClose: () => void; onEdit: () => void
}) {
  const [confirm, setConfirm] = useState<OrderAction | null>(null)
  const [checked, setChecked] = useState(false)

  async function apply(action: OrderAction) {
    const done = await runAction(() => api('/api/merchant/orders/' + order.id + '/action', {
      method: 'POST',
      body: { action },
    }), action === 'pay' ? 'Payment recorded. Stock was deducted.' : action === 'cancel' ? 'Order cancelled. Reserved units were released.' : 'Order marked fulfilled.')
    if (done) { setConfirm(null); setChecked(false) }
  }

  return (
    <article className="cm-card cm-editor" aria-labelledby="cm-order-detail-title">
      <div className="cm-card-head">
        <div><div className="cm-inline-pills"><Ref reference={order.reference} /><StatusPill status={order.status} /></div>
          <h2 id="cm-order-detail-title" tabIndex={-1}>{order.customerName}</h2>
          <p>{order.source === 'storefront' ? 'Storefront enquiry' : 'Manual order'} · {merchantDate(order.createdAt)}</p></div>
        <button type="button" className="cm-icon-button" aria-label="Close order details" onClick={onClose}><X size={19} aria-hidden="true" /></button>
      </div>
      <ul className="cm-detail-lines">
        {order.lines.map((line) => <li key={line.variantId}>
          <div><strong>{line.productName}</strong><small>{line.brand} · {line.size} · {conditions[line.condition]} · ×{line.quantity}</small></div>
          <Amount value={line.unitPrice * line.quantity} />
        </li>)}
      </ul>
      <dl className="cm-order-total">
        <div><dt>Fragrances</dt><dd>{money(order.subtotal)}</dd></div>
        <div><dt>Agreed delivery</dt><dd>{money(order.deliveryFee)}</dd></div>
        <div><dt>Total</dt><dd>{money(order.total)}</dd></div>
      </dl>
      {order.notes ? <p className="cm-notes"><strong>Notes</strong>{order.notes}</p> : null}
      {order.status === 'pending' ? <p className="cm-inline-note"><Clock3 size={16} aria-hidden="true" /> Stock held until {merchantDate(order.expiresAt)}.</p> : null}
      {order.paidAt ? <p className="cm-inline-note"><CircleDollarSign size={16} aria-hidden="true" /> Transfer recorded {merchantDate(order.paidAt)}.</p> : null}
      {order.fulfilledAt ? <p className="cm-inline-note"><PackageCheck size={16} aria-hidden="true" /> Fulfilled {merchantDate(order.fulfilledAt)}.</p> : null}
      {order.cancelReason ? <p className="cm-inline-note"><ArrowDownRight size={16} aria-hidden="true" /> {order.cancelReason === 'expired' ? 'Reservation expired.' : 'Unpaid order cancelled.'}</p> : null}
      {confirm ? <div className="cm-confirm" role="group" aria-labelledby="cm-confirm-order">
        <h3 id="cm-confirm-order">{confirm === 'pay' ? 'Record verified bank transfer' : confirm === 'cancel' ? 'Release this reservation?' : 'Mark this order fulfilled?'}</h3>
        <p>{confirm === 'pay' ? 'This deducts the reserved units once. No real payment is transferred by the demo.' : confirm === 'cancel' ? 'All units held for this order will become available again.' : 'Use this after the order has been delivered or collected.'}</p>
        {confirm === 'pay' ? <label className="cm-checkbox"><input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} /> I verified the bank transfer for {money(order.total)}.</label> : null}
        <div className="cm-action-row">
          <button type="button" className="cm-button cm-secondary" disabled={busy} onClick={() => { setConfirm(null); setChecked(false) }}>Go back</button>
          <button type="button" className={'cm-button ' + (confirm === 'cancel' ? 'cm-danger' : 'cm-primary')} disabled={busy || (confirm === 'pay' && !checked)} onClick={() => void apply(confirm)}>
            <Check size={17} aria-hidden="true" /> {confirm === 'pay' ? 'Confirm payment' : confirm === 'cancel' ? 'Confirm cancellation' : 'Confirm fulfilment'}
          </button>
        </div>
      </div> : <div className="cm-action-row">
        {order.status === 'pending' ? <>
          <button type="button" className="cm-button cm-primary" disabled={busy} onClick={() => setConfirm('pay')}><CircleDollarSign size={18} aria-hidden="true" /> Mark as paid</button>
          <button type="button" className="cm-button cm-secondary" disabled={busy} onClick={onEdit}>Edit order</button>
          <button type="button" className="cm-button cm-secondary cm-text-danger" disabled={busy} onClick={() => setConfirm('cancel')}>Cancel order</button>
        </> : order.status === 'paid' ? <button type="button" className="cm-button cm-primary" disabled={busy} onClick={() => setConfirm('fulfil')}><PackageCheck size={18} aria-hidden="true" /> Mark fulfilled</button> : null}
      </div>}
    </article>
  )
}
