export const conditions = ['new', 'pre-loved', 'decant'] as const
export type Condition = typeof conditions[number]
export type Variant = {
  id: string
  size: string
  condition: Condition
  price: number
  stock: number
  reserved: number
  available: number
  active: boolean
}
export type Product = {
  id: string
  name: string
  brand: string
  description: string
  family: string
  image: string | null
  active: boolean
  variants: Variant[]
}
export type OrderStatus = 'pending' | 'paid' | 'cancelled' | 'fulfilled'
export type OrderLine = {
  variantId: string
  productName: string
  brand: string
  size: string
  condition: Condition
  quantity: number
  unitPrice: number
}
export type Order = {
  id: string
  reference: string
  status: OrderStatus
  source: 'storefront' | 'merchant'
  customerName: string
  deliveryFee: number
  notes: string
  createdAt: string
  expiresAt: string
  paidAt: string | null
  fulfilledAt: string | null
  lines: OrderLine[]
  subtotal: number
  total: number
  cancelReason: string | null
}
export type History = {
  id: string
  kind: string
  delta: number | null
  resultingStock: number | null
  description: string
  createdAt: string
  reference: string | null
}
export type Dashboard = {
  products: Product[]
  orders: Order[]
  history: History[]
  metrics: { revenue: number; pending: number; paid: number; available: number; lowStock: number }
  reservationMinutes: number
}
export type Catalog = { products: Product[]; reservationMinutes: number }
export type OrderResponse = { order: Order; whatsappUrl: string | null }
