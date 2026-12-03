// Supabase Edge Function „sync-web“ – každých 5 minút ju volá plánovač (pg_cron).
// 1) Načíta celý katalóg z nakolace.sk (Payload /api/produkty, verejné čítanie) a uloží ho do products.
// 2) Načíta otvorené objednávky (všetky okrem done a cancelled) od 19. 10. 2026 z /api/objednavky
//    a /api/objednavky-tort (čítanie s API kľúčom) a NOVÉ vloží do orders + order_items.
//    Už importovanú objednávku neprepisuje (úpravy v aplikácii ostanú) – výnimkou je stav platby
//    z webu (web_payment_*), ten sa aktualizuje pri každom behu.
// 3) Ak bola importovaná objednávka na webe zrušená (cancelled), nastaví ju v aplikácii na „zrusena“.
// Na web nikdy nezapisuje. Volať ju smie iba plánovač so secret kľúčom (hlavička apikey).
import { withSupabase } from 'npm:@supabase/server@1'
import {
  mapujObjednavku,
  mapujProdukt,
  mapujTortu,
  platbaZWebu,
  type NovaObjednavkaRiadok,
  type ProduktPreObjednavku,
  type WebObjednavka,
  type WebProdukt,
  type WebTorta,
} from './mapovanie.ts'

const WEB_API = 'https://nakolace.sk/api'
const OBJEDNAVKY_OD = '2026-10-19T00:00:00+02:00'

type Strana<T> = { docs: T[]; hasNextPage: boolean; nextPage: number | null }

/** Čitateľný text chyby (chyby Supabase nie sú vždy inštancie Error). */
function textChyby(e: unknown): string {
  if (e instanceof Error) return e.message
  if (e && typeof e === 'object') {
    const o = e as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown }
    const casti = [o.code, o.message, o.details, o.hint].filter((x) => typeof x === 'string' && x)
    if (casti.length) return casti.join(' | ')
    try {
      return JSON.stringify(e)
    } catch {
      // pokračovať
    }
  }
  return String(e)
}

async function nacitajVsetko<T>(kolekcia: string, parametre: Record<string, string>, hlavicky: HeadersInit): Promise<T[]> {
  const vysledok: T[] = []
  let strana = 1
  for (;;) {
    const q = new URLSearchParams({ limit: '100', depth: '0', page: String(strana), ...parametre })
    const res = await fetch(`${WEB_API}/${kolekcia}?${q}`, { headers: hlavicky })
    if (!res.ok) throw new Error(`${kolekcia}: HTTP ${res.status} ${await res.text().catch(() => '')}`.slice(0, 300))
    const data = (await res.json()) as Strana<T>
    vysledok.push(...data.docs)
    if (!data.hasNextPage || !data.nextPage) break
    strana = data.nextPage
  }
  return vysledok
}

export default {
  fetch: withSupabase({ auth: 'secret:*' }, async (_req, ctx) => {
    const db = ctx.supabaseAdmin
    const teraz = new Date().toISOString()
    const suhrn = {
      produkty: 0,
      objednavky: { najdene: 0, nove: 0, doplnene_polozky: 0, platby: 0, zrusene: 0 },
      torty: { najdene: 0, nove: 0, zrusene: 0 },
      chyby: [] as string[],
    }

    // ---------- 1) Katalóg ----------
    try {
      const produkty = await nacitajVsetko<WebProdukt>('produkty', { locale: 'sk' }, {})
      const riadky = produkty.map((p) => mapujProdukt(p, teraz))
      // Rovnaký slug pri dvoch produktoch by porušil jedinečnosť → druhý dostane slug null.
      const videne = new Set<string>()
      for (const r of riadky) {
        if (!r.slug) continue
        if (videne.has(r.slug)) {
          suhrn.chyby.push(`Katalóg: duplicitný slug „${r.slug}“ (${r.name}) – uložený bez slugu`)
          r.slug = null
        } else videne.add(r.slug)
      }
      let ulozene = 0
      for (let i = 0; i < riadky.length; i += 100) {
        const davka = riadky.slice(i, i + 100)
        const { error } = await db.from('products').upsert(davka, { onConflict: 'payload_id' })
        if (!error) {
          ulozene += davka.length
          continue
        }
        // Dávka zlyhala → po jednom, aby sme vedeli, ktorý produkt robí problém.
        for (const r of davka) {
          const { error: e1 } = await db.from('products').upsert(r, { onConflict: 'payload_id' })
          if (e1) suhrn.chyby.push(`Katalóg „${r.name}“: ${textChyby(e1)}`)
          else ulozene++
        }
      }
      suhrn.produkty = ulozene
    } catch (e) {
      suhrn.chyby.push(`Katalóg: ${textChyby(e)}`)
    }

    // ---------- 2) Objednávky ----------
    const kluc = Deno.env.get('PAYLOAD_API_KEY')
    if (!kluc) {
      suhrn.chyby.push('Chýba nastavenie PAYLOAD_API_KEY')
      return Response.json(suhrn, { status: 500 })
    }
    const hlavicky = { Authorization: `users API-Key ${kluc}` }
    const filter = {
      'where[status][not_in][0]': 'done',
      'where[status][not_in][1]': 'cancelled',
      'where[createdAt][greater_than_equal]': OBJEDNAVKY_OD,
      sort: 'createdAt',
    }
    const filterZrusene = {
      'where[status][equals]': 'cancelled',
      'where[createdAt][greater_than_equal]': OBJEDNAVKY_OD,
    }

    // Webom zrušené objednávky, ktoré sú v aplikácii ešte aktívne → zrusena (iba stav, nič iné).
    async function zrusZrusene(zdroj: 'web' | 'web-torta', kolekcia: string): Promise<number> {
      const zrusene = await nacitajVsetko<{ id: string }>(kolekcia, filterZrusene, hlavicky)
      if (zrusene.length === 0) return 0
      const { data, error } = await db
        .from('orders')
        .update({ status: 'zrusena' })
        .eq('source', zdroj)
        .in('external_id', zrusene.map((o) => o.id))
        .neq('status', 'zrusena')
        .select('id')
      if (error) throw error
      return data?.length ?? 0
    }

    const { data: prodData, error: prodErr } = await db.from('products').select('id, slug, allergens')
    if (prodErr) suhrn.chyby.push(`Katalóg (čítanie): ${textChyby(prodErr)}`)
    const podlaSlugu = new Map<string, ProduktPreObjednavku>(
      (prodData ?? [])
        .filter((p) => p.slug)
        .map((p) => [p.slug as string, { id: p.id as string, allergens: (p.allergens as number[]) ?? [] }]),
    )

    // Už importované webové položky bez produktu (napr. katalóg ešte nebol načítaný):
    // doplní product_id a alergény – iba prázdne polia, nič iné neprepisuje.
    async function doplnProdukty(web: WebObjednavka[]): Promise<number> {
      if (podlaSlugu.size === 0 || web.length === 0) return 0
      const { data: obj, error } = await db
        .from('orders')
        .select('id, external_id, order_items(id, position, product_id, allergens)')
        .eq('source', 'web')
        .in('external_id', web.map((o) => o.id))
      if (error) throw error
      const podlaId = new Map(web.map((o) => [o.id, o]))
      let doplnene = 0
      for (const o of obj ?? []) {
        const zdroj = podlaId.get(o.external_id as string)
        if (!zdroj) continue
        for (const it of (o.order_items ?? []) as { id: string; position: number; product_id: string | null; allergens: number[] | null }[]) {
          if (it.product_id) continue
          const slug = (zdroj.items?.[it.position]?.productSlug ?? '').trim()
          const prod = podlaSlugu.get(slug)
          if (!prod) continue
          const zmena: Record<string, unknown> = { product_id: prod.id }
          if (!it.allergens || it.allergens.length === 0) zmena.allergens = prod.allergens
          const { error: e } = await db.from('order_items').update(zmena).eq('id', it.id)
          if (e) suhrn.chyby.push(`Doplnenie položky ${it.id}: ${textChyby(e)}`)
          else doplnene++
        }
      }
      return doplnene
    }

    // Stav platby z webu pri už importovaných objednávkach (napr. zaplatená neskôr prevodom).
    // Mení iba polia web_payment_*, web_paid_at a external_note – nič, čo sa upravuje v aplikácii.
    async function aktualizujPlatby(web: WebObjednavka[]): Promise<number> {
      if (web.length === 0) return 0
      const { data: obj, error } = await db
        .from('orders')
        .select('id, external_id, web_payment_method, web_payment_status, web_paid_at, external_note')
        .eq('source', 'web')
        .in('external_id', web.map((o) => o.id))
      if (error) throw error
      const podlaId = new Map(web.map((o) => [o.id, o]))
      const cas = (x: unknown) => (x ? new Date(x as string).getTime() : null)
      let zmenene = 0
      for (const o of obj ?? []) {
        const zdroj = podlaId.get(o.external_id as string)
        if (!zdroj) continue
        const nove = platbaZWebu(zdroj)
        const rovnake =
          nove.web_payment_method === o.web_payment_method &&
          nove.web_payment_status === o.web_payment_status &&
          cas(nove.web_paid_at) === cas(o.web_paid_at) &&
          nove.external_note === o.external_note
        if (rovnake) continue
        const { error: e } = await db.from('orders').update(nove).eq('id', o.id)
        if (e) suhrn.chyby.push(`Platba ${o.external_id}: ${textChyby(e)}`)
        else zmenene++
      }
      return zmenene
    }

    async function vlozNove(zdroj: 'web' | 'web-torta', riadky: NovaObjednavkaRiadok[]): Promise<number> {
      if (riadky.length === 0) return 0
      const idcka = riadky.map((r) => r.objednavka.external_id as string)
      const { data: existujuce, error } = await db
        .from('orders')
        .select('external_id')
        .eq('source', zdroj)
        .in('external_id', idcka)
      if (error) throw error
      const uz = new Set((existujuce ?? []).map((r) => r.external_id as string))
      let nove = 0
      for (const r of riadky) {
        if (uz.has(r.objednavka.external_id as string)) continue
        const { data: vlozena, error: e1 } = await db.from('orders').insert(r.objednavka).select('id').single()
        if (e1) {
          suhrn.chyby.push(`${zdroj} ${r.objednavka.external_number ?? r.objednavka.external_id}: ${textChyby(e1)}`)
          continue
        }
        if (r.polozky.length) {
          const { error: e2 } = await db
            .from('order_items')
            .insert(r.polozky.map((p) => ({ ...p, order_id: vlozena.id })))
          if (e2) {
            // bez položiek by objednávka bola zavádzajúca → zmazať a skúsiť pri ďalšom behu
            await db.from('orders').delete().eq('id', vlozena.id)
            suhrn.chyby.push(`${zdroj} ${r.objednavka.external_number ?? r.objednavka.external_id} (položky): ${textChyby(e2)}`)
            continue
          }
        }
        nove++
      }
      return nove
    }

    try {
      const web = await nacitajVsetko<WebObjednavka>('objednavky', filter, hlavicky)
      suhrn.objednavky.najdene = web.length
      suhrn.objednavky.nove = await vlozNove('web', web.map((o) => mapujObjednavku(o, podlaSlugu)))
      suhrn.objednavky.doplnene_polozky = await doplnProdukty(web)
      suhrn.objednavky.platby = await aktualizujPlatby(web)
      suhrn.objednavky.zrusene = await zrusZrusene('web', 'objednavky')
    } catch (e) {
      suhrn.chyby.push(`Objednávky: ${textChyby(e)}`)
    }

    try {
      const torty = await nacitajVsetko<WebTorta>('objednavky-tort', filter, hlavicky)
      suhrn.torty.najdene = torty.length
      suhrn.torty.nove = await vlozNove('web-torta', torty.map(mapujTortu))
      suhrn.torty.zrusene = await zrusZrusene('web-torta', 'objednavky-tort')
    } catch (e) {
      suhrn.chyby.push(`Torty: ${textChyby(e)}`)
    }

    return Response.json(suhrn, { status: suhrn.chyby.length ? 207 : 200 })
  }),
}
