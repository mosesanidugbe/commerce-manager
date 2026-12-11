'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowRight, ArrowUpRight, ChevronDown, ClipboardCheck, LayoutGrid, Menu,
  MessageCircle, PackageOpen, Search, ShoppingBag, X,
} from 'lucide-react'
import { api, ApiError, ensureSession } from '@/lib/client'
import { brand, conditionLabels, productBrand } from '@/lib/config'
import type { Catalog, OrderResponse, Product, Variant } from '@/lib/contracts'
import {
  ProductCard, StorefrontCart, type CartLine,
} from '@/components/StorefrontCart'
import './storefront.css'

type Filter = 'all' | Variant['condition']
type Sort = 'featured' | 'name' | 'low' | 'high'

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All products' },
  { id: 'new', label: conditionLabels.new },
  { id: 'pre-loved', label: conditionLabels['pre-loved'] },
  { id: 'decant', label: conditionLabels.decant },
]
const stockChanged = 'orderfen:inventory-changed'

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
      const searchKeys = [product.name, product.brand, product.family, product.description, ...variants.map(v => conditionLabels[v.condition] + ' ' + v.size)].join(' ').toLowerCase()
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
      <a href="#collection" onClick={() => setMenuOpen(false)}>Collection</a>
      <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
      <Link href="/merchant" className="of-shop-merchant">Merchant workspace <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </>
  )

  return (
    <div className="of-store">
      <a href="#collection" className="of-skip">Skip to collection</a>
      <div className="of-demo-strip">
        <div className="of-width of-demo-inner">
          <span className="of-product-credit">
            <Image src={productBrand.mark} alt="" width={19} height={19} unoptimized />
            <strong>{productBrand.name}</strong>
          </span>
          <span className="of-demo-label"><span aria-hidden="true" />{brand.demoLabel}</span>
          <span className="of-demo-disclaimer">Sample stock only. No real orders or payments.</span>
        </div>
      </div>
      <header className="of-shop-nav">
        <div className="of-width of-nav-inner">
          <Link href="/" className="of-shop-brand">
            <span className="of-shop-mark"><PackageOpen size={21} aria-hidden="true" /></span>
            <span><strong>{brand.name}</strong><small>Sample storefront</small></span>
          </Link>
          <nav aria-label="Main navigation" className="of-nav-links">{shopLinks}</nav>
          <div className="of-nav-actions">
            <button type="button" className="of-cart-trigger" onClick={() => { setMenuOpen(false); setCartOpen(true) }}>
              <ShoppingBag size={18} aria-hidden="true" />
              <span className="of-cart-label">Bag</span>{' '}
              <b>{itemCount}</b>{' '}
              <span className="sr-only">{itemCount === 1 ? 'item' : 'items'}</span>
            </button>
            <button type="button" className="of-menu-trigger" aria-expanded={menuOpen} aria-controls="of-mobile-nav" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMenuOpen(!menuOpen)}>
              {menuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <nav hidden={!menuOpen} aria-label="Mobile navigation" id="of-mobile-nav" className="of-mobile-nav">{shopLinks}</nav>
      </header>
      <main>
        <div className="of-width of-hero-wrap">
          <section className="of-hero" aria-labelledby="of-hero-title">
            <div className="of-hero-copy">
              <p className="of-hero-kicker"><LayoutGrid size={14} aria-hidden="true" />{brand.collection}</p>
              <h1 id="of-hero-title">{brand.tagline}</h1>
              <p className="of-hero-description">{brand.description}</p>
              <a href="#collection" className="of-hero-cta">Browse the shop <ArrowDown size={16} aria-hidden="true" /></a>
            </div>
            <div className="of-hero-art" aria-hidden="true">
              <div className="of-hero-frame">
                <Image src={brand.heroImage} alt="" fill sizes="(max-width: 730px) 60vw, (max-width: 1200px) 32vw, 320px" unoptimized loading="eager" />
              </div>
              <span className="of-hero-art-index">01 / SHOP PREVIEW</span>
              <span className="of-hero-art-tag"><i />Live demo stock</span>
            </div>
          </section>
        </div>

        <section id="collection" className="of-width of-catalog" aria-labelledby="of-catalog-title">
          <div className="of-catalog-head">
            <div>
              <p className="of-eyebrow"><span aria-hidden="true" />THE SAMPLE CATALOG</p>
              <h2 id="of-catalog-title">Shop the collection</h2>
            </div>
            <label className="of-search">
              <Search size={19} aria-hidden="true" />
              <input type="search" placeholder="Search products…" aria-label="Search products" value={query} onChange={event => setQuery(event.target.value)} />
            </label>
          </div>
          <div className="of-filter-bar" aria-label="Filter and sort products">
            <div className="of-filter-row" role="group" aria-label="Filter by variant type">
              {filters.map(item => <button key={item.id} type="button" className="of-chip" aria-pressed={item.id === filter} onClick={() => setFilter(item.id)}>{item.label}</button>)}
            </div>
            <div className="of-select-row">
              <label className="of-select">
                <span className="sr-only">Product category</span>
                <select aria-label="Product category" value={family} onChange={event => setFamily(event.target.value)}>
                  <option value="all">All categories</option>
                  {families.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </label>
              <label className="of-select">
                <span className="sr-only">Sort products</span>
                <select aria-label="Sort products" value={sort} onChange={event => setSort(event.target.value as Sort)}>
                  <option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="name">Name: A–Z</option>
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </label>
            </div>
          </div>
          <div className="of-results-row">
            <p aria-live="polite">{catalog ? matches.length + ' ' + (matches.length === 1 ? 'product' : 'products') : catalogError ? 'Inventory unavailable' : 'Loading products…'}</p>
            {placement && <button type="button" className="of-linkbutton" onClick={() => setCartOpen(true)}>View reservation <ArrowRight size={14} aria-hidden="true" /></button>}
            <label className="of-stock-filter"><input type="checkbox" checked={inStockOnly} onChange={event => setInStockOnly(event.target.checked)} /> In stock only</label>
          </div>
          {catalogError && <div className="of-error" role="alert"><span>Couldn’t refresh inventory. {catalogError}</span><button type="button" onClick={() => void refresh()}>Retry</button></div>}
          {!catalog && !catalogError && <div className="of-grid" aria-label="Loading product collection" aria-busy="true">{[0, 1, 2, 3].map(id => <div key={id} className="of-placeholder" />)}</div>}
          {catalog && matches.length === 0 && <div className="of-empty"><Search size={26} aria-hidden="true" /><h3>No products found</h3><p>Try a different search or change your filters.</p><button type="button" className="of-secondary" onClick={resetFilters}>Clear filters</button></div>}
          {matches.length > 0 && <div className="of-grid">{matches.map(({ product, variants }) => <ProductCard key={product.id} product={product} variants={variants} cart={cart} onAdd={handleAdd} />)}</div>}
        </section>

        <section id="how-it-works" className="of-width of-how" aria-labelledby="of-how-title">
          <div className="of-how-head">
            <div><p className="of-eyebrow"><span aria-hidden="true" />THE ORDER WORKFLOW</p><h2 id="of-how-title">From shop to WhatsApp.</h2></div>
            <Link href="/merchant" className="of-footer-cta">Explore merchant workspace <ArrowUpRight size={17} aria-hidden="true" /></Link>
          </div>
          <div className="of-how-grid">
            <div><span><ShoppingBag size={19} aria-hidden="true" /></span><h3>1. Build a bag</h3><p>Choose variants and quantities based on the stock available in this sample workspace.</p></div>
            <div><span><MessageCircle size={19} aria-hidden="true" /></span><h3>2. Reserve and share</h3><p>Get an order reference and open a prefilled WhatsApp draft for the demo recipient.</p></div>
            <div><span><ClipboardCheck size={19} aria-hidden="true" /></span><h3>3. Verify the transfer</h3><p>Simulate verifying a transfer in the merchant workspace. Stock updates after payment is marked.</p></div>
          </div>
        </section>
      </main>
      <footer className="of-footer"><div className="of-width">
        <span className="of-product-credit"><Image src={productBrand.mark} alt="" width={22} height={22} unoptimized /><strong>{productBrand.name}</strong></span>
        <p>{brand.name} is a fictional store. No real orders or transfers.</p>
        <p>{productBrand.tagline}</p>
      </div></footer>
      <div className="sr-only" role="status" aria-live="polite">{notice}</div>
      <StorefrontCart open={cartOpen} onClose={() => setCartOpen(false)} lines={lines} customerName={customerName} onNameChange={setCustomerName} submit={checkout} valid={checkoutValid} submitting={submitting} error={checkoutError} placement={placement} onQuantityChange={setQuantity} reservationMinutes={catalog?.reservationMinutes} />
    </div>
  )
}
