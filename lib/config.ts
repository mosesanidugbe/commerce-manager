export const brand = {
  name: 'Bravion Resources',
  collection: 'The Collection',
  currency: 'NGN',
  locale: 'en-NG',
  timeZone: 'Africa/Lagos',
  lowStock: 2,
  demoLabel: 'Unofficial demo',
  colors: {
    forest: '#2D4A2D', cream: '#FAF7F2', beige: '#F5F0E8', gold: '#C9A84C', ink: '#1A2A1A',
  },
} as const

const formatter = new Intl.NumberFormat(brand.locale, {
  style: 'currency', currency: brand.currency, maximumFractionDigits: 0,
})
export const money = (value: number) => formatter.format(value)
