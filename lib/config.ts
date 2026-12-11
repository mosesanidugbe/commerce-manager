import type { Condition } from './contracts'

export const productBrand = {
  name: 'Orderfen',
  tagline: 'From chat to confirmed.',
  description: 'Stock and order management for merchants who sell on WhatsApp and verify bank transfers themselves.',
  mark: '/orderfen-mark.svg',
  referencePrefix: 'OFN',
} as const

// Demo merchant settings. This identity is separate from the software brand.
export const brand = {
  name: 'Koru & Spool',
  collection: 'The craft shelf',
  tagline: 'Make something good.',
  description: 'Thoughtful tools, threads and small kits for the good kind of getting carried away.',
  heroImage: '/products/hero.svg',
  currency: 'NGN',
  locale: 'en-NG',
  timeZone: 'Africa/Lagos',
  lowStock: 2,
  demoLabel: 'Demo shop',
  colors: {
    accent: '#4038B8',
    ink: '#191A35',
    wash: '#ECEAFF',
    canvas: '#F6F7FC',
    mint: '#CBF4E2',
    line: '#DAD9E8',
    muted: '#5E607A',
    surface: '#FFFFFF',
  },
} as const

// Presentation labels only; stable enum values remain in the API and database.
export const conditionLabels = {
  new: 'New',
  'pre-loved': 'Reclaimed',
  decant: 'Sample pack',
} satisfies Record<Condition, string>

export const fallbackProductImage = '/products/default.svg'
export const catalogIllustrations = [
  { path: '/products/weft-starter-kit.svg', name: 'Weft starter kit' },
  { path: '/products/field-shears.svg', name: 'Field shears' },
  { path: '/products/clay-thread-set.svg', name: 'Clay thread set' },
  { path: '/products/loop-hoop.svg', name: 'Loop hoop' },
  { path: '/products/thread-sampler.svg', name: 'Thread sampler' },
  { path: '/products/reclaimed-shuttle.svg', name: 'Reclaimed shuttle' },
  { path: '/products/moss-ribbon.svg', name: 'Moss ribbon' },
  { path: '/products/stitch-notebook.svg', name: 'Stitch notebook' },
] as const

const formatter = new Intl.NumberFormat(brand.locale, {
  style: 'currency', currency: brand.currency, maximumFractionDigits: 0,
})
export const money = (value: number) => formatter.format(value)
