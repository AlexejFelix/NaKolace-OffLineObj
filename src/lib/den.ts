import { supabase } from './supabase'
import type { Prevzatie, Stav, WebPlatba, Zdroj } from './model'

export type DenPolozka = {
  id: string
  nazov: string
  mnozstvo: number
  cena: number | null
  konfiguracia: string
  alergeny: number[]
  stav: Stav | null
  madeBy: string | null
}

export type DenObjednavka = {
  id: string
  cas: Date | null
  meno: string
  telefon: string
  adresaDorucenia: string
  prevzatie: Prevzatie | null
  stav: Stav
  doprava: number
  zlava: number
  completedBy: string | null
  zdroj: Zdroj
  cisloWeb: string
  webPlatba: WebPlatba | null
  polozky: DenPolozka[]
}

type RiadokPolozky = {
  id: string
  position: number
  name: string | null
  quantity: number | string
  unit_price: number | string | null
  configuration: string | null
  allergens: number[] | null
  status: Stav | null
  made_by: string | null
}

type RiadokObjednavky = {
  id: string
  scheduled_at: string | null
  customer_name: string | null
  phone: string | null
  delivery_address: string | null
  fulfillment: Prevzatie | null
  status: Stav
  delivery_fee: number | string
  discount: number | string
  completed_by: string | null
  source: Zdroj | null
  external_number: string | null
  web_payment_method: string | null
  web_payment_status: string | null
  web_paid_at: string | null
  paid_at: string | null
  order_items: RiadokPolozky[] | null
}

/**
 * Stav platby objednávky: ručne označená „Zaplatené“ (paid_at, 0008) má prednosť,
 * inak stav platby z webu (web_payment_*). Telefonická bez označenia → null (nič sa nezobrazí).
 */
export function webPlatba(o: {
  web_payment_method: string | null
  web_payment_status: string | null
  web_paid_at: string | null
  paid_at?: string | null
}): WebPlatba | null {
  if (o.paid_at) return { sposob: o.web_payment_method, stav: 'paid', kedy: new Date(o.paid_at) }
  if (!o.web_payment_status && !o.web_payment_method) return null
  return {
    sposob: o.web_payment_method,
    stav: o.web_payment_status,
    kedy: o.web_paid_at ? new Date(o.web_paid_at) : null,
  }
}

export function zaciatokDna(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function posunDni(d: Date, dni: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dni)
}

export function naKluc(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const den = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${den}`
}

export function zKluca(kluc: string | null): Date | null {
  if (!kluc || !/^\d{4}-\d{2}-\d{2}$/.test(kluc)) return null
  const [r, m, d] = kluc.split('-').map(Number)
  const datum = new Date(r, m - 1, d)
  return datum.getMonth() === m - 1 ? datum : null
}

export async function nacitajDen(den: Date): Promise<DenObjednavka[]> {
  const od = zaciatokDna(den)
  return nacitajRozsah(od, posunDni(od, 1))
}

/** Objednávky s termínom v intervale [od, doDna). */
export async function nacitajRozsah(od: Date, doDna: Date): Promise<DenObjednavka[]> {
  const { data, error } = await supabase
    .from('orders')
    .select(
      'id, scheduled_at, customer_name, phone, delivery_address, fulfillment, status, delivery_fee, discount, completed_by, source, external_number, web_payment_method, web_payment_status, web_paid_at, paid_at, order_items(id, position, name, quantity, unit_price, configuration, allergens, status, made_by)',
    )
    .gte('scheduled_at', od.toISOString())
    .lt('scheduled_at', doDna.toISOString())
    .order('scheduled_at')

  if (error) throw error

  return ((data ?? []) as RiadokObjednavky[])
    .map((o) => ({
    id: o.id,
    cas: o.scheduled_at ? new Date(o.scheduled_at) : null,
    meno: o.customer_name ?? '',
    telefon: o.phone ?? '',
    adresaDorucenia: o.delivery_address ?? '',
    prevzatie: o.fulfillment,
    stav: o.status,
    doprava: Number(o.delivery_fee) || 0,
    zlava: Number(o.discount) || 0,
    completedBy: o.completed_by,
    zdroj: o.source ?? 'telefon',
    cisloWeb: o.external_number ?? '',
    webPlatba: webPlatba(o),
    polozky: [...(o.order_items ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((p) => ({
        id: p.id,
        nazov: p.name ?? '',
        mnozstvo: Number(p.quantity) || 0,
        cena: p.unit_price === null ? null : Number(p.unit_price),
        konfiguracia: p.configuration ?? '',
        alergeny: p.allergens ?? [],
        stav: p.status,
        madeBy: p.made_by,
      })),
    }))
    .sort((a, b) => (a.cas?.getTime() ?? 0) - (b.cas?.getTime() ?? 0))
}

export async function nacitajMena(): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('profiles').select('id, full_name')
  if (error) throw error
  return new Map((data ?? []).map((p) => [p.id as string, (p.full_name as string) ?? '']))
}

/** Hodnota tovaru objednávky bez dopravy: položky − zľava (nie menej ako 0). */
export function sumaTovaru(o: DenObjednavka): number {
  const polozky = o.polozky.reduce((s, p) => s + (p.cena ?? 0) * p.mnozstvo, 0)
  return Math.max(0, polozky - o.zlava)
}

/** Objednávka, pri ktorej chýba cena aspoň jednej položky (alebo nemá žiadnu položku). */
export function chybaCena(o: DenObjednavka): boolean {
  return o.polozky.length === 0 || o.polozky.some((p) => p.cena === null)
}

export function sumaObjednavky(o: DenObjednavka): number {
  const polozky = o.polozky.reduce((s, p) => s + (p.cena ?? 0) * p.mnozstvo, 0)
  return Math.max(0, polozky - o.zlava + o.doprava)
}

export function monogram(meno: string): string {
  const casti = meno.trim().split(/\s+/).filter(Boolean)
  if (casti.length === 0) return '?'
  if (casti.length === 1) return casti[0].slice(0, 2).toUpperCase()
  return (casti[0][0] + casti[1][0]).toUpperCase()
}

/** Slovenské tvary: 1 → jeden, 2–4 → dva, 0 a 5+ → pat */
export function tvar(n: number, jeden: string, dva: string, pat: string): string {
  if (n === 1) return jeden
  if (n >= 2 && n <= 4) return dva
  return pat
}

/** Pondelok týždňa, do ktorého patrí deň. */
export function zaciatokTyzdna(d: Date): Date {
  const z = zaciatokDna(d)
  const posun = (z.getDay() + 6) % 7
  return posunDni(z, -posun)
}

export function rovnakyDen(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}
