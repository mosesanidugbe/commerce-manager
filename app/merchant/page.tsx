'use client'

import {
  ArrowRight, ArrowUpRight, Boxes, CircleDollarSign, Clock3, History as HistoryIcon,
  LayoutDashboard, LockKeyhole, Package, Plus, ReceiptText, RotateCcw, ShieldCheck, Store,
} from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ensureSession } from '@/lib/client'
import { brand, conditionLabels, money, productBrand } from '@/lib/config'
import type { Dashboard, History, Order } from '@/lib/contracts'
import { InventorySection } from '@/components/MerchantInventory'
import { OrdersSection } from '@/components/MerchantOrders'
import type { OrderView } from '@/components/MerchantOrders'
import { Amount, BrandMark, EmptyState, MerchantGate, merchantDate, Notice, ProductThumb, Ref, StatusPill, StockPill } from '@/components/MerchantUi'
import './merchant.css'

const sections = [
  {id:'overview', label:'Overview', icon: LayoutDashboard},
  {id:'orders', label:'Orders', icon: ReceiptText},
  {id:'inventory', label:'Inventory', icon: Boxes},
  {id:'activity', label:'Activity', icon: HistoryIcon},
] as const
type Section = (typeof sections)[number]['id']
type Gate = 'loading' | 'gate' | 'error' | 'ready'
type Message = {tone: 'error' | 'success'; text: string} | null

function problem(error: unknown, fallback = 'Something went wrong. Try again.') {
  return error instanceof Error ? error.message : fallback
}

function forbidden(error: unknown) {
  return typeof error === 'object' && error !== null && 'status' in error && (error.status === 403 || error.status === 401)
}

export default function MerchantPage() {
  const [gate, setGate] = useState<Gate>('loading')
  const [gateError, setGateError] = useState('')
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const [section, setSection] = useState<Section>('overview')
  const [orderView, setOrderView] = useState<OrderView>(null)
  const [creatingOrder, setCreatingOrder] = useState(false)
  const [message, setMessage] = useState<Message>(null)
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const revision = useRef(0)
  const main = useRef<HTMLElement>(null)

  const refresh = useCallback(async () => {
    const ticket = ++revision.current
    const data = await api<Dashboard>('/api/merchant')
    if (ticket === revision.current) setDashboard(data)
  }, [])

  const start = useCallback(async () => {
    setGate('loading')
    setGateError('')
    try {
      await ensureSession()
      await refresh()
      setGate('ready')
    } catch (error) {
      if (forbidden(error)) setGate('gate')
      else {
        setGateError(problem(error, 'Could not load this demo workspace.'))
        setGate('error')
      }
    }
  }, [refresh])

  useEffect(() => {
    // Schedule the async bootstrap after mount so the gate never renders stale data.
    const task = setTimeout(() => void start(), 0)
    return () => clearTimeout(task)
  }, [start])

  useEffect(() => {
    if (gate !== 'ready') return
    function update() {
      if (!locked.current && document.visibilityState === 'visible') void refresh().catch((e: unknown) => {
        if (forbidden(e)) { setDashboard(null); setGate('gate') }
      })
    }
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    const timer = window.setInterval(update, 12_000)
    return () => {
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
      window.clearInterval(timer)
    }
  }, [gate, refresh])

  async function enter() {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setGateError('')
    try {
      await ensureSession()
      await api('/api/merchant/access', {method:'POST', body:{}})
      await refresh()
      setGate('ready')
    } catch (error) {
      setGateError(problem(error, 'Could not open the merchant sandbox.'))
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  async function act(action: () => Promise<unknown>, success: string, notifyStorefront = true) {
    if (locked.current) return false
    locked.current = true
    setBusy(true)
    setMessage(null)
    try {
      await action()
      if (notifyStorefront && typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel('orderfen:inventory-changed')
          channel.postMessage({ updated: true })
          channel.close()
        } catch {
          // A browser may block broadcast channels; both pages also poll.
        }
      }
      try {
        await refresh()
        setMessage({tone:'success',text:success})
      } catch {
        setMessage({tone:'success',text:success + ' Refresh the workspace to see the latest data.'})
      }
      return true
    } catch (error) {
      setMessage({tone:'error',text:problem(error)})
      requestAnimationFrame(() => main.current?.querySelector('.cm-feedback')?.scrollIntoView({block:'nearest'}))
      // An order may have expired, or another tab may have reserved the last units.
      void refresh().catch(() => undefined)
      return false
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  function go(next: Section) {
    setSection(next)
    setMessage(null)
    setCreatingOrder(false)
    setOrderView(null)
    requestAnimationFrame(() => {
      main.current?.querySelector('h1')?.focus({preventScroll:true})
      window.scrollTo({top:0, behavior:'instant'})
    })
  }

  function openOrder(order: Order) {
    go('orders')
    setOrderView({id: order.id, edit: false})
  }

  function createOrder() {
    go('orders')
    setCreatingOrder(true)
  }

  if (gate !== 'ready' || !dashboard) return <MerchantGate
    status={gate === 'ready' ? 'loading' : gate} error={gateError} busy={busy}
    enter={() => void enter()} retry={() => void start()}
  />

  return (
    <div className="cm-workspace cm-shell">
      <a className="cm-skip" href="#merchant-main">Skip to workspace</a>
      <aside className="cm-sidebar">
        <div className="cm-sidebar-top">
          <Link href="/" className="cm-wordmark cm-sidebar-logo"><BrandMark /><span>{productBrand.name}<small>MERCHANT WORKSPACE</small></span></Link>
          <div className="cm-tenant"><span><Store size={17} aria-hidden="true" /></span><div><strong>{brand.name}</strong><small>Sample merchant</small></div></div>
        </div>
        <div className="cm-sidebar-body">
          <p className="cm-sidebar-label">WORKSPACE</p>
          <nav aria-label="Merchant workspace">
            {sections.map(({id,label,icon:Icon}) => <button key={id} type="button" className="cm-nav-button" aria-current={id === section ? 'page' : undefined} onClick={() => go(id)}><Icon size={18} aria-hidden="true" />{label}{id === 'orders' && dashboard.metrics.pending > 0 ? <span className="cm-nav-count" aria-hidden="true">{dashboard.metrics.pending}</span> : null}</button>)}
          </nav>
        </div>
        <div className="cm-sidebar-foot">
          <div className="cm-side-note"><ShieldCheck size={18} aria-hidden="true" /><div><strong>Sample data only</strong><span>Private to this browser.</span></div></div>
          <Link className="cm-side-store" href="/">Open storefront <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </div>
      </aside>
      <main ref={main} className="cm-main" id="merchant-main" tabIndex={-1}>
        <header className="cm-topbar">
          <div className="cm-breadcrumb"><span>Workspace</span><span aria-hidden="true">/</span><strong>{sections.find(({id}) => id === section)?.label}</strong></div>
          <div className="cm-top-actions"><span className="cm-demo-badge"><span /> Demo workspace</span><Link href="/" className="cm-mobile-store" aria-label="Open storefront"><ArrowUpRight size={18} aria-hidden="true" /></Link>
            <button type="button" className="cm-icon-button" aria-label="Refresh workspace" disabled={busy} title="Refresh workspace" onClick={() => void act(refresh,'Workspace refreshed.',false)}><RotateCcw size={16} aria-hidden="true" /></button>
          </div>
        </header>
        {message ? <div className="cm-feedback"><Notice tone={message.tone}>{message.text}</Notice></div> : null}
        <div className="cm-content">
          {section === 'overview' ? <Overview dashboard={dashboard} openOrder={openOrder} createOrder={createOrder} browse={(next) => go(next)} /> : null}
          {section === 'orders' ? <OrdersSection orders={dashboard.orders} products={dashboard.products} selected={orderView} setSelected={setOrderView} creating={creatingOrder} setCreating={setCreatingOrder} busy={busy} runAction={act} /> : null}
          {section === 'inventory' ? <InventorySection products={dashboard.products} busy={busy} runAction={act} /> : null}
          {section === 'activity' ? <ActivityHistory history={dashboard.history} /> : null}
        </div>
        <footer className="cm-footer"><span>Sample inventory and orders. No real payments.</span><span>{productBrand.name} / Merchant workspace</span></footer>
      </main>
    </div>
  )
}

function Overview({dashboard, openOrder, createOrder, browse}: {
  dashboard: Dashboard; openOrder: (order:Order) => void; createOrder: () => void; browse: (section: Section) => void
}) {
  const pending = dashboard.orders.filter((order) => order.status === 'pending').slice(0,4)
  const alerts = dashboard.products.filter((product) => product.active)
    .flatMap((product) => product.variants.filter((variant) => variant.active && variant.available <= brand.lowStock)
      .map((variant) => ({product,variant})))
    .sort((a,b) => a.variant.available - b.variant.available).slice(0,5)
  const numbers = [
    { label: 'Recorded sales', value: money(dashboard.metrics.revenue), sub: 'Verified sample transfers', icon: CircleDollarSign, tone: 'mint' },
    { label: 'Pending orders', value: dashboard.metrics.pending, sub: 'Awaiting verification', icon: Clock3, tone: 'amber' },
    { label: 'Paid orders', value: dashboard.metrics.paid, sub: 'Payment recorded', icon: ReceiptText, tone: 'lavender' },
    { label: 'Available units', value: dashboard.metrics.available, sub: String(dashboard.metrics.lowStock) + ' low or out-of-stock variants', icon: Boxes, tone: 'blue' },
  ]
  return (
    <section className="cm-overview">
      <div className="cm-hero">
        <div className="cm-hero-copy">
          <div className="cm-kicker cm-kicker-light"><span /> WHATSAPP COMMERCE</div>
          <h1 tabIndex={-1}>Commerce overview</h1>
          <p>See what’s reserved, what’s running low and which bank transfers still need checking.</p>
          <button type="button" className="cm-button cm-hero-action" onClick={createOrder}><Plus size={18} aria-hidden="true" /> New manual order</button>
        </div>
        <WorkflowArt />
      </div>
      <div className="cm-metrics">
        {numbers.map(({label,value,sub,icon:Icon,tone}) => <div className="cm-card cm-metric" key={label}>
          <div className="cm-metric-label"><p>{label}</p><div className={'cm-icon-tile cm-icon-' + tone}><Icon size={18} aria-hidden="true" /></div></div>
          <strong>{value}</strong><small>{sub}</small>
        </div>)}
      </div>
      <div className="cm-overview-grid">
        <section className="cm-card cm-overview-card">
          <header><div><div className="cm-kicker"><span /> Orders</div><h2>Awaiting payment</h2></div><button type="button" className="cm-text-link" onClick={() => browse('orders')}>All orders <ArrowRight size={15} aria-hidden="true" /></button></header>
          {pending.length ? <ul className="cm-overview-orders">
            {pending.map((order) => <li key={order.id}>
              <div className="cm-receipt-icon"><ReceiptText size={18} aria-hidden="true" /></div>
              <div className="cm-overview-name"><strong>{order.customerName}</strong><Ref reference={order.reference} /></div>
              <StatusPill status={order.status} />
              <Amount value={order.total} />
              <button type="button" className="cm-icon-button" aria-label={'View order ' + order.reference} onClick={() => openOrder(order)}><ArrowUpRight size={17} aria-hidden="true" /></button>
            </li>)}
          </ul> : <EmptyState title="You’re all caught up" detail="A storefront reservation or a new manual order will appear here." />}
        </section>
        <section className="cm-card cm-overview-card">
          <header><div><div className="cm-kicker"><span /> Inventory</div><h2>Stock alerts</h2></div><button type="button" className="cm-text-link" onClick={() => browse('inventory')}>All stock <ArrowRight size={15} aria-hidden="true" /></button></header>
          {alerts.length ? <ul className="cm-alert-list">
            {alerts.map(({product,variant}) => <li key={variant.id}>
              <ProductThumb image={product.image} />
              <div className="cm-overview-name"><strong>{product.name}</strong><small>{variant.size} · {conditionLabels[variant.condition]} · {variant.available} available</small></div>
              <StockPill variant={variant} />
            </li>)}
          </ul> : <EmptyState title="Stock looks healthy" detail="Low-stock and sold-out variants will appear here." icon="inventory" />}
        </section>
      </div>
      <div className="cm-flow">
        <span><Clock3 size={18} aria-hidden="true" /> <strong>{dashboard.reservationMinutes}-minute holds</strong></span>
        <span><LockKeyhole size={18} aria-hidden="true" /> <strong>Manual transfer verification</strong></span>
        <span><Package size={18} aria-hidden="true" /> <strong>Stock reduces only after payment</strong></span>
      </div>
    </section>
  )
}

function WorkflowArt() {
  return (
    <div className="cm-workflow" aria-hidden="true">
      <div className="cm-workflow-tracks"><i /><i /><i /></div>
      <div className="cm-workflow-step cm-workflow-inbox"><ReceiptText size={20} strokeWidth={1.7} /><span>Order received</span><i /></div>
      <div className="cm-workflow-step cm-workflow-held"><Package size={20} strokeWidth={1.7} /><span>Stock held</span><i /></div>
      <div className="cm-workflow-step cm-workflow-verified"><ShieldCheck size={20} strokeWidth={1.7} /><span>Transfer verified</span><i /></div>
    </div>
  )
}

function ActivityHistory({history}: {history: History[]}) {
  const [filter, setFilter] = useState<'all' | 'stock' | 'orders'>('all')
  const events = history.filter((event) => filter === 'all' || (filter === 'stock' ? event.delta !== null : event.reference !== null))
  return <section className="cm-section">
    <div className="cm-section-intro"><div><div className="cm-kicker"><span /> Audit trail</div><h1 tabIndex={-1}>Activity</h1><p>See when stock moved and how sample orders changed.</p></div></div>
    <div className="cm-card cm-list-card">
      <div className="cm-filter-row">
        <strong>{events.length} {events.length === 1 ? 'entry' : 'entries'}</strong>
        <label className="cm-small-select"><span className="sr-only">Filter activity</span><select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
          <option value="all">All activity</option><option value="stock">Stock adjustments</option><option value="orders">Order history</option>
        </select></label>
      </div>
      {events.length ? <ol className="cm-history">
        {events.map((event) => <li key={event.id}>
          <div className={'cm-icon-tile ' + (event.delta !== null ? 'cm-icon-mint' : 'cm-icon-lavender')}>{event.delta !== null ? <Package size={18} aria-hidden="true" /> : <ReceiptText size={18} aria-hidden="true" />}</div>
          <div><strong>{event.description}</strong><small>{merchantDate(event.createdAt)}{event.reference ? ' · ' + event.reference : ''}</small></div>
          {event.delta !== null ? <span className={'cm-delta ' + (event.delta < 0 ? 'cm-delta-down' : 'cm-delta-up')}>{event.delta > 0 ? '+' : ''}{event.delta}{event.resultingStock !== null ? <small>{event.resultingStock} on hand</small> : null}</span> : <span className="cm-event-kind">{event.kind.replace(/[_-]/g,' ')}</span>}
        </li>)}
      </ol> : <EmptyState icon="activity" title="No activity yet" detail="Order events, payment confirmations and stock adjustments will appear here." />}
    </div>
  </section>
}
