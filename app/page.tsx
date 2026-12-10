'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, BadgeCheck, ChevronDown, CircleHelp, Menu, Search, ShoppingBag, SlidersHorizontal, X } from 'lucide-react'
import { api, ApiError, ensureSession } from '@/lib/client'
import { brand } from '@/lib/config'
import type { Catalog, OrderResponse, Product, Variant } from '@/lib/contracts'
import {
  conditionLabel, ProductCard, StorefrontCart, type CartLine,
} from '@/components/StorefrontCart'
import './storefront.css'

type Filter = 'all' | Variant['condition']
type Sort = 'featured' | 'name' | 'low' | 'high'

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All Products' },
  { id: 'new', label: 'New Bottles' },
  { id: 'decant', label: 'Decants & Samples' },
  { id: 'pre-loved', label: 'Pre-loved' },
]
const stockChanged = 'bravion:inventory-changed'

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

export default function StorefrontPage() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [catalogError, setCatalogError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [family, setFamily] = useState('all')
  const [sort, setSort] = useState<Sort>('featured')
  const [inStockOnly, setInStockOnly] = useState(false)
  const [cart, setCart] = useState<Record<string, number>>({})
  const [customerName, setCustomerName] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [placement, setPlacement] = useState<OrderResponse | null>(null)
  const [notice, setNotice] = useState('')
  const pending = useRef(false)
  const latestCatalog = useRef(0)
  const broadcast = useRef<BroadcastChannel | null>(null)

  const refresh = useCallback(async () => {
    const sequence = ++latestCatalog.current
    try {
      const response = await api<Catalog>('/api/catalog').catch(async (error: unknown) => {
        if (!(error instanceof ApiError) || error.status !== 401) throw error
        await ensureSession()
        return api<Catalog>('/api/catalog')
      })
      if (sequence !== latestCatalog.current) return
      setCatalog(response)
      setCatalogError('')
    } catch (error) {
      if (sequence !== latestCatalog.current) return
      setCatalogError(errorMessage(error))
    }
  }, [])

  const discardRefreshes = useCallback(() => { latestCatalog.current += 1 }, [])

  useEffect(() => {
    const change = () => { if (document.visibilityState === 'visible') void refresh() }
    const timer = window.setInterval(change, 10_000)
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(stockChanged) : null
    broadcast.current = channel
    channel?.addEventListener('message', change)
    window.addEventListener('focus', change)
    document.addEventListener('visibilitychange', change)
    void refresh()
    return () => {
      discardRefreshes()
      window.clearInterval(timer)
      window.removeEventListener('focus', change)
      document.removeEventListener('visibilitychange', change)
      channel?.close()
      broadcast.current = null
    }
  }, [discardRefreshes, refresh])

  const products = catalog?.products ?? []
  const activeProducts = products.filter(product => product.active)
  const families = [...new Set(activeProducts.map(product => product.family).filter(Boolean))].sort()
  const matches = activeProducts
    .map(product => ({
      product,
      variants: product.variants.filter(v => v.active && (filter === 'all' || v.condition === filter) && (!inStockOnly || v.available > 0)),
    }))
    .filter(({ product, variants }) => {
      if (!variants.length || (family !== 'all' && product.family !== family)) return false
      const searchKeys = [product.name, product.brand, product.family, product.description, ...variants.map(v => conditionLabel[v.condition] + ' ' + v.size)].join(' ').toLowerCase()
      return query.toLowerCase().trim().split(/\s+/).every(part => searchKeys.includes(part))
    })
    .sort((a, b) => {
      if (sort === 'name') return a.product.name.localeCompare(b.product.name)
      if (sort === 'featured') return 0
      const diff = Math.min(...a.variants.map(v => v.price)) - Math.min(...b.variants.map(v => v.price))
      return sort === 'low' ? diff : -diff
    })

  const lines: CartLine[] = Object.entries(cart).filter(([, quantity]) => quantity > 0).map(([id, quantity]) => {
    const product = activeProducts.find(item => item.variants.some(v => v.id === id && v.active))
    return { id, quantity, product, variant: product?.variants.find(v => v.id === id) }
  })
  const itemCount = lines.reduce((sum, item) => sum + item.quantity, 0)
  const checkoutValid = itemCount > 0 && !catalogError && lines.every(line => line.variant && line.variant.available >= line.quantity)

  function setQuantity(id: string, quantity: number) {
    setCheckoutError('')
    setCart(previous => {
      const next = { ...previous }
      if (quantity > 0) next[id] = quantity
      else delete next[id]
      return next
    })
  }

  function handleAdd(product: Product, variant: Variant) {
    if (variant.available <= (cart[variant.id] ?? 0)) return
    setPlacement(null)
    setCheckoutError('')
    setNotice(product.name + ' added to your bag')
    setCart(previous => {
      if ((previous[variant.id] ?? 0) >= variant.available) return previous
      return { ...previous, [variant.id]: (previous[variant.id] ?? 0) + 1 }
    })
  }

  async function checkout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || !checkoutValid) return
    pending.current = true
    setSubmitting(true)
    setCheckoutError('')
    setNotice('')
    try {
      await ensureSession()
      const result = await api<OrderResponse>('/api/orders', {
        method: 'POST',
        body: {
          customerName: customerName.trim() || 'Sample customer',
          items: lines.map(line => ({ variantId: line.id, quantity: line.quantity })),
        },
      })
      setPlacement(result)
      setCart({})
      broadcast.current?.postMessage('reserved')
      await refresh()
    } catch (error) {
      setCheckoutError(errorMessage(error))
      await refresh()
    } finally {
      pending.current = false
      setSubmitting(false)
    }
  }

  function resetFilters() {
    setFilter('all')
    setFamily('all')
    setQuery('')
    setInStockOnly(false)
    setSort('featured')
  }

  const shopLinks = (
    <>
      <a aria-current="page" href="#collection" onClick={() => setMenuOpen(false)}>Collection</a>
      <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
      <Link href="/merchant">Merchant workspace <ArrowRight size={14} aria-hidden="true" /></Link>
    </>
  )

  return (
    <div className="bv-store">
      <a href="#collection" className="bv-skip">Skip to collection</a>
      <div className="bv-demo-strip"><span aria-hidden="true" /> {brand.demoLabel} <b aria-hidden="true">·</b> Sample stock and orders only</div>
      <header className="bv-nav">
        <div className="bv-width bv-nav-inner">
          <Link href="/" className="bv-wordmark">{brand.name.split(' ')[0]} <em>{brand.name.split(' ').slice(1).join(' ')}</em></Link>
          <nav aria-label="Main navigation" className="bv-nav-links">{shopLinks}</nav>
          <div className="bv-nav-actions">
            <button type="button" className="bv-cart-trigger" onClick={() => { setMenuOpen(false); setCartOpen(true) }} aria-label={'Open bag, ' + itemCount + ' ' + (itemCount === 1 ? 'item' : 'items')}>
              <ShoppingBag size={18} aria-hidden="true" />
              <span>Bag</span>
              <b>{itemCount}</b>
            </button>
            <button type="button" className="bv-menu-trigger" aria-expanded={menuOpen} aria-controls="bv-mobile-nav" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMenuOpen(!menuOpen)}>
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
        <nav hidden={!menuOpen} aria-label="Mobile navigation" id="bv-mobile-nav" className="bv-mobile-nav">{shopLinks}</nav>
      </header>
      <main>
        <section className="bv-hero" aria-labelledby="bv-hero-title">
          <div className="bv-hero-inner">
            <p className="bv-eyebrow"><i /> The Collection <i /></p>
            <h1 id="bv-hero-title">Luxury fragrances.<br /><em>Personally curated.</em></h1>
            <p className="bv-hero-description">Discover new bottles, pre-loved favourites and decants. Check what’s available and send one order enquiry on WhatsApp.</p>
            <div className="bv-hero-points"><span><BadgeCheck size={15} /> Live demo availability</span><span><CircleHelp size={15} /> Bank transfers confirmed manually</span></div>
          </div>
        </section>

        <section id="collection" className="bv-filter-bar" aria-label="Browse fragrances">
          <div className="bv-width bv-filter-inner">
            <div className="bv-filter-top">
              <h2><SlidersHorizontal size={16} aria-hidden="true" /> Filter &amp; Sort</h2>
              <label className="bv-search">
                <Search size={17} aria-hidden="true" />
                <input type="search" placeholder="Search fragrances" aria-label="Search fragrances" value={query} onChange={event => setQuery(event.target.value)} />
              </label>
              <label className="bv-sort"><span className="sr-only">Sort products</span>
                <select value={sort} onChange={event => setSort(event.target.value as Sort)}>
                  <option value="featured">Sort: Featured</option><option value="low">Price: Low to High</option><option value="high">Price: High to Low</option><option value="name">Name: A–Z</option>
                </select>
                <ChevronDown size={15} aria-hidden="true" />
              </label>
            </div>
            <div className="bv-filter-rows">
              <div className="bv-filter-row">
                <span className="bv-filter-label">Type</span>
                {filters.map(item => <button key={item.id} type="button" className="bv-chip" aria-pressed={item.id === filter} onClick={() => setFilter(item.id)}>{item.label}</button>)}
              </div>
              <div className="bv-filter-row">
                <span className="bv-filter-label">Family</span>
                <button type="button" className="bv-chip" aria-pressed={family === 'all'} onClick={() => setFamily('all')}>All</button>
                {families.map(item => <button type="button" className="bv-chip" key={item} aria-pressed={family === item} onClick={() => setFamily(item)}>{item}</button>)}
                <label className="bv-stock-filter"><input type="checkbox" checked={inStockOnly} onChange={event => setInStockOnly(event.target.checked)} /> In stock only</label>
              </div>
            </div>
          </div>
        </section>

        <section className="bv-width bv-catalog" aria-label="Fragrance collection">
          <div className="bv-results-row"><p aria-live="polite">{catalog ? 'Showing ' + matches.length + ' ' + (matches.length === 1 ? 'fragrance' : 'fragrances') : 'Sample collection'}</p>{placement && <button type="button" className="bv-linkbutton" onClick={() => setCartOpen(true)}>View reservation {placement.order.reference} <ArrowRight size={14} /></button>}</div>
          {catalogError && <div className="bv-error" role="alert"><span>Couldn’t refresh inventory. {catalogError}</span><button type="button" onClick={() => void refresh()}>Retry</button></div>}
          {!catalog && !catalogError && <div className="bv-grid" aria-label="Loading fragrance collection" aria-busy="true">{[0, 1, 2].map(id => <div key={id} className="bv-placeholder" />)}</div>}
          {catalog && matches.length === 0 && <div className="bv-empty"><Search size={26} aria-hidden="true" /><h3>No fragrances found</h3><p>Try a different search, category or scent family.</p><button type="button" className="bv-secondary" onClick={resetFilters}>Clear filters</button></div>}
          {matches.length > 0 && <div className="bv-grid">{matches.map(({ product, variants }) => <ProductCard key={product.id} product={product} variants={variants} cart={cart} onAdd={handleAdd} />)}</div>}
        </section>

        <section id="how-it-works" className="bv-how" aria-labelledby="bv-how-title">
          <div className="bv-width">
            <p className="bv-eyebrow"><i /> The Demo Experience <i /></p>
            <h2 id="bv-how-title">From discovery to order.</h2>
            <div className="bv-how-grid">
              <div><span>01</span><h3>Choose your scent</h3><p>Browse sample products and add your preferred size and quantity to the bag.</p></div>
              <div><span>02</span><h3>Reserve and enquire</h3><p>Create a pending order with a reference, then open a WhatsApp draft for the demo recipient only.</p></div>
              <div><span>03</span><h3>Verify in the dashboard</h3><p>Review the order in your private sample workspace and simulate marking a transfer as paid.</p></div>
            </div>
            <Link href="/merchant" className="bv-footer-cta">Explore merchant workspace <ArrowRight size={16} /></Link>
          </div>
        </section>
      </main>
      <footer className="bv-footer"><div className="bv-width"><span className="bv-wordmark">{brand.name}</span><p>Independent demonstration. Not affiliated with {brand.name}. No real orders or payments.</p></div></footer>
      <div className="sr-only" role="status" aria-live="polite">{notice}</div>
      <StorefrontCart open={cartOpen} onClose={() => setCartOpen(false)} lines={lines} customerName={customerName} onNameChange={setCustomerName} submit={checkout} valid={checkoutValid} submitting={submitting} error={checkoutError} placement={placement} onQuantityChange={setQuantity} reservationMinutes={catalog?.reservationMinutes} />
    </div>
  )
}
