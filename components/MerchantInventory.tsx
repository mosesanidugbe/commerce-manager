'use client'

import { Archive, ChevronDown, ChevronRight, PackagePlus, Pencil, Plus, RotateCcw, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '@/lib/client'
import { brand } from '@/lib/config'
import type { Product, Variant } from '@/lib/contracts'
import { Amount, EmptyState, PerfumeThumb, StockPill } from './MerchantUi'
import type { ActionRunner } from './MerchantUi'

type Editor =
  | { type: 'new-product' }
  | { type: 'edit-product' | 'new-variant'; productId: string }
  | { type: 'edit-variant' | 'restock'; productId: string; variantId: string }
  | { type: 'archive'; productId: string; variantId?: string; active: boolean }
  | null

const filters = [
  { id: 'all', label: 'Active products' },
  { id: 'low', label: 'Low stock' },
  { id: 'out', label: 'Out of stock' },
  { id: 'archived', label: 'Archived products' },
] as const
type Filter = (typeof filters)[number]['id']

const conditions: Record<Variant['condition'], string> = {
  new: 'New',
  'pre-loved': 'Pre-loved',
  decant: 'Decant',
}
const images = [
  { path: '', name: 'Default illustration' },
  { path: '/bottles/mango-aoud.svg', name: 'Golden amber' },
  { path: '/bottles/ani.svg', name: 'Amber and obsidian' },
  { path: '/bottles/gris-charnel.svg', name: 'Grey frosted' },
  { path: '/bottles/tempt-me-not.svg', name: 'Dark burgundy' },
  { path: '/bottles/vivamor.svg', name: 'Champagne' },
  { path: '/bottles/bravi.svg', name: 'Forest green' },
  { path: '/bottles/lipstick-rose.svg', name: 'Rose' },
  { path: '/bottles/blanche-bete.svg', name: 'Ivory' },
]

function variantInitial(variant?: Variant) {
  return {
    size: variant?.size ?? '',
    condition: variant?.condition ?? 'new' as Variant['condition'],
    price: variant ? String(variant.price) : '',
    stock: variant ? String(variant.stock) : '0',
  }
}
type VariantDraft = ReturnType<typeof variantInitial>
type ProductDraft = { name: string; brand: string; family: string; description: string; image: string }

function serializeVariant(draft: VariantDraft) {
  return { size: draft.size.trim(), condition: draft.condition, price: Number(draft.price), stock: Number(draft.stock) }
}

export function InventorySection({ products, busy, runAction, initialFilter = 'all' }: {
  products: Product[]; busy: boolean; runAction: ActionRunner; initialFilter?: Filter;
}) {
  const [filter, setFilter] = useState<Filter>(initialFilter)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [editor, setEditor] = useState<Editor>(null)
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!editor) return
    const heading = section.current?.querySelector<HTMLHeadingElement>('.cm-editor h2')
    heading?.scrollIntoView({ block: 'start', behavior: 'instant' })
    heading?.focus({ preventScroll: true })
  }, [editor])
  const search = query.trim().toLocaleLowerCase()
  const listed = products.filter((item) => {
    if (filter === 'archived' ? item.active : !item.active) return false
    if (filter === 'low' && !item.variants.some((variant) => variant.active && variant.available > 0 && variant.available <= brand.lowStock)) return false
    if (filter === 'out' && !item.variants.some((variant) => variant.active && variant.available === 0)) return false
    return (item.name + ' ' + item.brand + ' ' + item.family).toLocaleLowerCase().includes(search)
  })
  const product = editor && 'productId' in editor ? products.find((item) => item.id === editor.productId) : undefined
  const variant = product && editor && 'variantId' in editor ? product.variants.find((item) => item.id === editor.variantId) : undefined

  const closeEditor = () => setEditor(null)
  async function archive() {
    if (!editor || editor.type !== 'archive') return
    const endpoint = editor.variantId ? '/api/merchant/variants/' + editor.variantId : '/api/merchant/products/' + editor.productId
    const done = await runAction(() => api(endpoint, {method:'PATCH', body:{active:editor.active}}),
      editor.variantId ? editor.active ? 'Variant restored.' : 'Variant archived.' : editor.active ? 'Product restored.' : 'Product archived.')
    if (done) closeEditor()
  }

  return (
    <section className="cm-section" ref={section}>
      <div className="cm-section-intro">
        <div><div className="cm-kicker"><span /> Stockroom</div><h1 tabIndex={-1}>Inventory</h1><p>Adjust fragrance listings, track quantities, and restock specific sizes.</p></div>
        {!editor ? <button type="button" className="cm-button cm-primary" onClick={() => setEditor({type:'new-product'})}><Plus size={18} aria-hidden="true" /> Add product</button> : null}
      </div>
      {editor?.type === 'new-product' || editor?.type === 'edit-product' && product ? (
        <ProductEditor key={product?.id ?? 'new-product'} product={product} busy={busy} runAction={runAction} close={closeEditor} />
      ) : editor?.type === 'new-variant' && product || editor?.type === 'edit-variant' && product && variant ? (
        <VariantEditor key={variant?.id ?? 'new-variant'} product={product} variant={variant} busy={busy} runAction={runAction} close={closeEditor} />
      ) : editor?.type === 'restock' && product && variant ? (
        <RestockEditor key={variant.id} product={product} variant={variant} busy={busy} runAction={runAction} close={closeEditor} />
      ) : editor?.type === 'archive' && product ? (
        <div className="cm-card cm-editor">
          <div className="cm-card-head"><div><h2 tabIndex={-1}>{editor.active ? 'Restore' : 'Archive'} {variant ? product.name + ' · ' + variant.size : product.name}?</h2>
            <p>{editor.active ? 'Active variants can appear in the storefront again.' : 'This hides the listing from the storefront. Historical orders are preserved.'}</p></div>
            <button type="button" className="cm-icon-button" aria-label="Close archive confirmation" onClick={closeEditor}><X size={19} aria-hidden="true" /></button>
          </div>
          <div className="cm-action-row">
            <button type="button" className="cm-button cm-secondary" disabled={busy} onClick={closeEditor}>Go back</button>
            <button type="button" className={'cm-button ' + (editor.active ? 'cm-primary' : 'cm-danger')} disabled={busy} onClick={() => void archive()}>{editor.active ? 'Confirm restore' : 'Confirm archive'}</button>
          </div>
        </div>
      ) : null}
      <div className="cm-card cm-list-card">
        <div className="cm-filter-row">
          <label className="cm-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search inventory</span>
            <input type="search" placeholder="Search fragrance, house or family" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <label className="cm-small-select"><span className="sr-only">Filter inventory</span><select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            {filters.map(({id,label}) => <option key={id} value={id}>{label}</option>)}
          </select></label>
        </div>
        {listed.length ? listed.map((item) => {
          const open = expanded === item.id
          const active = item.variants.filter((v) => v.active)
          const available = active.reduce((total, v) => total + v.available, 0)
          return <article className="cm-product-entry" key={item.id}>
            <div className="cm-product-row">
              <div className="cm-product-info"><PerfumeThumb image={item.image} /><div><strong>{item.name}</strong><small>{item.brand} · {item.family}</small></div></div>
              <div className="cm-product-count"><strong>{available}</strong><small>available</small></div>
              <div className="cm-product-count"><strong>{active.length}</strong><small>active variants</small></div>
              <button type="button" className="cm-button cm-secondary cm-manage" aria-label={'Manage ' + item.name} aria-expanded={open} onClick={() => setExpanded(open ? null : item.id)}>
                <span>Manage</span>{open ? <ChevronDown size={17} aria-hidden="true" /> : <ChevronRight size={17} aria-hidden="true" />}
              </button>
            </div>
            {open ? <div className="cm-variant-panel">
              <div className="cm-variant-actions">
                <div><strong>Product details</strong><p>{item.description || 'No description yet.'}</p></div>
                <div className="cm-action-row">
                  <button type="button" className="cm-button cm-secondary" disabled={busy} onClick={() => setEditor({type:'edit-product',productId:item.id})}><Pencil size={15} aria-hidden="true" /> Edit product</button>
                  <button type="button" className="cm-button cm-secondary" disabled={busy} onClick={() => setEditor({type:'archive',productId:item.id,active:!item.active})}>{item.active ? <Archive size={15} aria-hidden="true" /> : <RotateCcw size={15} aria-hidden="true" />}{item.active ? 'Archive product' : 'Restore product'}</button>
                </div>
              </div>
              <div className="cm-variant-list">
                {item.variants.map((v) => <div className="cm-variant" key={v.id}>
                  <div><strong>{v.size} · {conditions[v.condition]}</strong><small>On hand {v.stock} · Reserved {v.reserved} · Available {v.available}</small></div>
                  <Amount value={v.price} />
                  <StockPill variant={v} />
                  <div className="cm-variant-buttons">
                    <button type="button" className="cm-icon-button" aria-label={'Restock ' + v.size} title={'Restock ' + v.size} disabled={busy || !v.active || !item.active} onClick={() => setEditor({type:'restock',productId:item.id,variantId:v.id})}><PackagePlus size={17} aria-hidden="true" /></button>
                    <button type="button" className="cm-icon-button" aria-label={'Edit ' + v.size + ' variant'} title={'Edit ' + v.size + ' variant'} disabled={busy} onClick={() => setEditor({type:'edit-variant',productId:item.id,variantId:v.id})}><Pencil size={16} aria-hidden="true" /></button>
                    <button type="button" className="cm-icon-button" aria-label={(v.active ? 'Archive ' : 'Restore ') + v.size + ' variant'} title={(v.active ? 'Archive ' : 'Restore ') + v.size + ' variant'} disabled={busy} onClick={() => setEditor({type:'archive',productId:item.id,variantId:v.id,active:!v.active})}>
                      {v.active ? <Archive size={16} aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
                    </button>
                  </div>
                </div>)}
              </div>
              <button type="button" className="cm-button cm-secondary" disabled={busy || !item.active} onClick={() => setEditor({type:'new-variant',productId:item.id})}><Plus size={16} aria-hidden="true" /> Add variant</button>
            </div> : null}
          </article>
        }) : <EmptyState icon="inventory" title="No matching products" detail="Try a different filter or add a product to the demonstration catalogue." />}
      </div>
    </section>
  )
}

function VariantFields({ state, setState, minStock = 0 }: {
  state: VariantDraft; setState: (next: VariantDraft) => void; minStock?: number
}) {
  return <div className="cm-form-pair">
    <label>Size<input required maxLength={35} value={state.size} placeholder="e.g. 100ml or 5ml" onChange={(e) => setState({...state, size:e.target.value})} /></label>
    <label>Condition<select value={state.condition} onChange={(e) => setState({...state, condition: e.target.value as Variant['condition']})}>
      {Object.entries(conditions).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
    </select></label>
    <label>Unit price (₦)<input required type="number" min={1} max={100_000_000} step={1} value={state.price} onChange={(e) => setState({...state, price: e.target.value})} /></label>
    <label>On-hand stock<input required type="number" min={minStock} max={1_000_000} step={1} value={state.stock} onChange={(e) => setState({...state, stock: e.target.value})} /></label>
  </div>
}

function EditorHeader({ title, description, close }: { title: string; description: string; close: () => void }) {
  return <div className="cm-card-head"><div><h2 tabIndex={-1}>{title}</h2><p>{description}</p></div>
    <button type="button" className="cm-icon-button" aria-label="Close product editor" onClick={close}><X size={19} aria-hidden="true" /></button>
  </div>
}

function ProductEditor({ product, busy, runAction, close }: {
  product?: Product; busy: boolean; runAction: ActionRunner; close: () => void
}) {
  const [data, setData] = useState<ProductDraft>({
    name: product?.name ?? '', brand: product?.brand ?? '', family: product?.family ?? '', description: product?.description ?? '', image: product?.image ?? '',
  })
  const [variant, setVariant] = useState(variantInitial())
  const update = (key: keyof ProductDraft, value: string) => setData((current) => ({ ...current, [key]:value }))

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = { name:data.name.trim(), brand:data.brand.trim(), family:data.family.trim(), description:data.description.trim(), image:data.image || null }
    const ok = await runAction(() => api('/api/merchant/products' + (product ? '/' + product.id : ''), {
      method: product ? 'PATCH' : 'POST',
      body: product ? body : {...body, variants: [serializeVariant(variant)]},
    }), product ? 'Product details saved.' : 'Product created in the sample catalogue.')
    if (ok) close()
  }

  return <div className="cm-card cm-editor">
    <EditorHeader title={product ? 'Edit product' : 'Add product'} description={product ? 'Changes to an active product appear in the demo storefront.' : 'Create a sample listing and its first size or condition.'} close={close} />
    <form className="cm-form" onSubmit={save}>
      <div className="cm-form-pair">
        <label>Product name<input required maxLength={85} value={data.name} onChange={(e) => update('name', e.target.value)} /></label>
        <label>Fragrance house<input required maxLength={75} value={data.brand} onChange={(e) => update('brand', e.target.value)} /></label>
        <label>Scent family<input required maxLength={45} placeholder="e.g. Woody or Floral" value={data.family} onChange={(e) => update('family', e.target.value)} /></label>
        <label>Bottle illustration<select value={data.image} onChange={(e) => update('image', e.target.value)}>
          {images.map(({path,name}) => <option value={path} key={path}>{name}</option>)}
          {data.image && !images.some(({path}) => path === data.image) ? <option value={data.image}>Existing illustration</option> : null}
        </select></label>
      </div>
      <label>Description<textarea rows={3} required maxLength={440} value={data.description} onChange={(e) => update('description', e.target.value)} /></label>
      {!product ? <fieldset className="cm-lines"><legend>First variant</legend><VariantFields state={variant} setState={setVariant} /></fieldset> : null}
      <div className="cm-form-footer"><button type="submit" className="cm-button cm-primary" disabled={busy}>{busy ? 'Saving…' : product ? 'Save product' : 'Create product'}</button></div>
    </form>
  </div>
}

function VariantEditor({ product, variant, busy, runAction, close }: {
  product: Product; variant?: Variant; busy: boolean; runAction: ActionRunner; close: () => void
}) {
  const [draft, setDraft] = useState(() => variantInitial(variant))
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const path = variant ? '/api/merchant/variants/' + variant.id : '/api/merchant/products/' + product.id + '/variants'
    const saved = await runAction(() => api(path, {method: variant ? 'PATCH' : 'POST', body: serializeVariant(draft)}),
      variant ? 'Variant saved.' : 'Variant added to the product.')
    if (saved) close()
  }
  return <div className="cm-card cm-editor">
    <EditorHeader title={variant ? 'Edit variant' : 'Add variant'} description={product.name + (variant?.reserved ? ' · On-hand stock cannot go below ' + variant.reserved + ' reserved units.' : ' · Set a size, condition, price and opening quantity.')} close={close} />
    <form className="cm-form" onSubmit={save}>
      <VariantFields state={draft} setState={setDraft} minStock={variant?.reserved ?? 0} />
      <div className="cm-form-footer"><button type="submit" className="cm-button cm-primary" disabled={busy}>{busy ? 'Saving…' : variant ? 'Save variant' : 'Create variant'}</button></div>
    </form>
  </div>
}

function RestockEditor({ product, variant, busy, runAction, close }: {
  product: Product; variant: Variant; busy: boolean; runAction: ActionRunner; close: () => void
}) {
  const [quantity, setQuantity] = useState('1')
  const [note, setNote] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const saved = await runAction(() => api('/api/merchant/variants/' + variant.id + '/restock', {method:'POST',body:{quantity:Number(quantity),note:note.trim()}}), 'Stock added. Availability has been updated.')
    if (saved) close()
  }
  return <div className="cm-card cm-editor">
    <EditorHeader title="Restock variant" description={product.name + ' · ' + variant.size + ' · ' + String(variant.stock) + ' currently on hand.'} close={close} />
    <form className="cm-form" onSubmit={save}>
      <div className="cm-form-pair">
        <label>Units to add<input required type="number" min={1} max={Math.min(10_000, 1_000_000 - variant.stock)} step={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
        <label>Adjustment note <span className="cm-muted">(optional)</span><input value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sample restock" /></label>
      </div>
      <div className="cm-form-footer"><button type="submit" className="cm-button cm-primary" disabled={busy}><PackagePlus size={17} aria-hidden="true" /> {busy ? 'Adding stock…' : 'Add stock'}</button></div>
    </form>
  </div>
}
