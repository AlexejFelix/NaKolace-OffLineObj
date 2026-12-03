import { supabase } from './supabase'

export type Varianta = { kod: string; nazov: string; cena: number | null; dostupny: boolean }

export type Produkt = {
  id: string
  nazov: string
  cena: number | null
  cenaBalenie: number | null
  vBaleni: number | null
  varianty: Varianta[]
  alergeny: number[]
  dostupny: boolean
  hmotnost: string
}

type Riadok = {
  id: string
  name: string
  price: number | string | null
  unit_price: number | string | null
  pack_price: number | string | null
  pack_size: number | string | null
  variants: Varianta[] | null
  allergens: number[] | null
  available: boolean | null
  weight: string | null
}

const num = (v: number | string | null): number | null => (v === null || v === '' ? null : Number(v))

/** Katalóg produktov (kópia z nakolace.sk, synchronizuje ho funkcia sync-web). */
export async function nacitajKatalog(): Promise<Produkt[]> {
  const { data, error } = await supabase
    .from('products')
    .select('id, name, price, unit_price, pack_price, pack_size, variants, allergens, available, weight')
    .order('name')
  if (error) throw error
  return ((data ?? []) as Riadok[]).map((p) => ({
    id: p.id,
    nazov: p.name,
    cena: num(p.unit_price) ?? num(p.price),
    cenaBalenie: num(p.pack_price),
    vBaleni: num(p.pack_size),
    varianty: (p.variants ?? []).map((v) => ({ ...v, cena: v.cena === null ? null : Number(v.cena) })),
    alergeny: p.allergens ?? [],
    dostupny: p.available !== false,
    hmotnost: p.weight ?? '',
  }))
}

export function bezDiakritiky(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}
