// Prevod údajov z Payload CMS (nakolace.sk) na riadky databázy aplikácie.
// Čisté funkcie bez sieťových volaní – dajú sa otestovať samostatne.

export type WebVarianta = { kod?: string; nazov?: string; cena?: number | null; dostupny?: boolean }

export type WebProdukt = {
  id: string
  slug?: string
  name?: string
  category?: string | { id?: string } | null
  varianty?: WebVarianta[] | null
  packSize?: number | null
  allergens?: string[] | null
  available?: boolean | null
  packPrice?: number | null
  unitPrice?: number | null
  weight?: string | null
  updatedAt?: string
}

export type WebPolozka = { productSlug?: string; name?: string; qty?: number; unitPrice?: number; note?: string }

export type WebObjednavka = {
  id: string
  orderNumber?: string
  status?: string
  paymentStatus?: string
  paymentMethod?: string
  paidAt?: string | null
  customerName?: string
  customerEmail?: string
  customerPhone?: string
  items?: WebPolozka[] | null
  fulfilment?: string
  address?: { street?: string; city?: string; zip?: string } | null
  requestedFor?: string | null
  note?: string | null
  discount?: number | null
  deliveryFee?: number | null
  createdAt?: string
}

export type WebTorta = {
  id: string
  orderNumber?: string
  status?: string
  customerName?: string
  customerEmail?: string
  customerPhone?: string
  occasion?: string
  requestedFor?: string | null
  shape?: string
  tiers?: number | null
  servings?: number | null
  sponge?: string
  filling?: string
  coating?: string
  decoration?: { item?: string }[] | null
  dietary?: { item?: string }[] | null
  inscription?: string
  estimatedPrice?: number | null
  note?: string | null
  createdAt?: string
}

export type RiadokProduktu = {
  payload_id: string
  slug: string | null
  name: string
  price: number | null
  unit_price: number | null
  pack_price: number | null
  pack_size: number | null
  variants: { kod: string; nazov: string; cena: number | null; dostupny: boolean }[]
  category: string | null
  available: boolean
  active: boolean
  weight: string | null
  allergens: number[]
  updated_at_web: string | null
  synced_at: string
}

export type ProduktPreObjednavku = { id: string; allergens: number[] }

export type NovaObjednavkaRiadok = {
  objednavka: Record<string, unknown>
  polozky: Record<string, unknown>[]
}

const t = (s: unknown): string => (typeof s === 'string' ? s.trim() : '')
const cislo = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) ? n : null)

/** Alergény "1".."14" → čísla 1..14 (iné hodnoty sa zahodia). */
export function alergeny(zoznam: unknown): number[] {
  if (!Array.isArray(zoznam)) return []
  const out = new Set<number>()
  for (const a of zoznam) {
    const n = Number(a)
    if (Number.isInteger(n) && n >= 1 && n <= 14) out.add(n)
  }
  return [...out].sort((a, b) => a - b)
}

export function mapujProdukt(p: WebProdukt, teraz: string): RiadokProduktu {
  const varianty = (p.varianty ?? []).map((v) => ({
    kod: t(v.kod),
    nazov: t(v.nazov),
    cena: cislo(v.cena),
    dostupny: v.dostupny !== false,
  }))
  const unit = cislo(p.unitPrice)
  const pack = cislo(p.packPrice)
  const kategoria = typeof p.category === 'string' ? p.category : (p.category?.id ?? null)
  return {
    payload_id: p.id,
    slug: t(p.slug) || null,
    name: t(p.name) || t(p.slug) || p.id,
    // „price“ (pôvodný stĺpec) = cena, ktorá sa ponúkne pri výbere bez variantu
    price: unit ?? pack,
    unit_price: unit,
    pack_price: pack,
    pack_size: cislo(p.packSize),
    variants: varianty,
    category: kategoria,
    available: p.available !== false,
    active: p.available !== false,
    weight: t(p.weight) || null,
    allergens: alergeny(p.allergens),
    updated_at_web: p.updatedAt ?? null,
    synced_at: teraz,
  }
}

function adresa(a: WebObjednavka['address']): string {
  if (!a) return ''
  const mesto = [t(a.zip), t(a.city)].filter(Boolean).join(' ')
  return [t(a.street), mesto].filter(Boolean).join(', ')
}

function prevzatie(f: unknown): 'odber' | 'dorucenie' | null {
  if (f === 'pickup') return 'odber'
  if (f === 'delivery') return 'dorucenie'
  return null
}

/**
 * Platba z webu (Payload: paymentMethod cash|online, paymentStatus pending|paid|failed|refunded, paidAt).
 * Tieto polia synchronizácia aktualizuje aj pri už importovaných objednávkach.
 */
export function platbaZWebu(o: WebObjednavka): {
  web_payment_method: string | null
  web_payment_status: string | null
  web_paid_at: string | null
  external_note: string | null
} {
  const text = [t(o.paymentMethod), t(o.paymentStatus)].filter(Boolean).join(' / ')
  return {
    web_payment_method: t(o.paymentMethod) || null,
    web_payment_status: t(o.paymentStatus) || null,
    web_paid_at: t(o.paidAt) || null,
    external_note: text ? `Web: platba ${text}` : null,
  }
}

export function mapujObjednavku(o: WebObjednavka, produkty: Map<string, ProduktPreObjednavku>): NovaObjednavkaRiadok {
  return {
    objednavka: {
      source: 'web',
      external_id: o.id,
      external_number: t(o.orderNumber) || null,
      ...platbaZWebu(o),
      created_at: o.createdAt ?? undefined,
      scheduled_at: o.requestedFor ?? null,
      fulfillment: prevzatie(o.fulfilment),
      customer_name: t(o.customerName) || null,
      phone: t(o.customerPhone) || null,
      email: t(o.customerEmail) || null,
      delivery_address: o.fulfilment === 'delivery' ? adresa(o.address) || null : null,
      note: t(o.note) || null,
      delivery_fee: cislo(o.deliveryFee) ?? 0,
      discount: cislo(o.discount) ?? 0,
      payment_method: null,
      status: 'prijata',
    },
    polozky: (o.items ?? []).map((p, i) => {
      const prod = produkty.get(t(p.productSlug))
      return {
        position: i,
        product_id: prod?.id ?? null,
        name: t(p.name),
        quantity: cislo(p.qty) ?? 1,
        unit_price: cislo(p.unitPrice),
        configuration: t(p.note) || null,
        allergens: prod?.allergens ?? [],
      }
    }),
  }
}

export function mapujTortu(o: WebTorta): NovaObjednavkaRiadok {
  const zoznam = (a: { item?: string }[] | null | undefined) =>
    (a ?? []).map((x) => t(x.item)).filter(Boolean).join(', ')
  const casti: [string, unknown][] = [
    ['Príležitosť', t(o.occasion)],
    ['Tvar', t(o.shape)],
    ['Poschodia', cislo(o.tiers)],
    ['Porcie', cislo(o.servings)],
    ['Korpus', t(o.sponge)],
    ['Náplň', t(o.filling)],
    ['Poleva', t(o.coating)],
    ['Dekorácia', zoznam(o.decoration)],
    ['Špeciálne požiadavky', zoznam(o.dietary)],
    ['Nápis', t(o.inscription)],
  ]
  const konfiguracia = casti
    .filter(([, v]) => v !== '' && v !== null)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ')
  return {
    objednavka: {
      source: 'web-torta',
      external_id: o.id,
      external_number: t(o.orderNumber) || null,
      external_note: 'Web: objednávka torty na mieru',
      created_at: o.createdAt ?? undefined,
      scheduled_at: o.requestedFor ?? null,
      fulfillment: null,
      customer_name: t(o.customerName) || null,
      phone: t(o.customerPhone) || null,
      email: t(o.customerEmail) || null,
      delivery_address: null,
      note: t(o.note) || null,
      delivery_fee: 0,
      discount: 0,
      payment_method: null,
      status: 'prijata',
    },
    polozky: [
      {
        position: 0,
        product_id: null,
        name: 'Torta na mieru',
        quantity: 1,
        unit_price: cislo(o.estimatedPrice),
        configuration: konfiguracia || null,
        allergens: [],
      },
    ],
  }
}
