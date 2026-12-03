// Supabase Edge Function „sync-web“ – každých 5 minút ju volá plánovač (pg_cron).
// 1) Načíta celý katalóg z nakolace.sk (Payload /api/produkty, verejné čítanie) a uloží ho do products.
// 2) Načíta potvrdené objednávky (status = confirmed) od 19. 10. 2026 z /api/objednavky
//    a /api/objednavky-tort (čítanie s API kľúčom) a NOVÉ vloží do orders + order_items.
//    Už importovanú objednávku neprepisuje (úpravy v aplikácii ostanú).
// Na web nikdy nezapisuje. Volať ju smie iba plánovač so secret kľúčom (hlavička apikey).
import { withSupabase } from 'npm:@supabase/server@1'
import {
  mapujObjednavku,
  mapujProdukt,
  mapujTortu,
  type NovaObjednavkaRiadok,
  type ProduktPreObjednavku,
  type WebObjednavka,
  type WebProdukt,
  type WebTorta,
} from './mapovanie.ts'

const WEB_API = 'https://nakolace.sk/api'
const OBJEDNAVKY_OD = '2026-10-19T00:00:00+02:00'

type Strana<T> = { docs: T[]; hasNextPage: boolean; nextPage: number | null }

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
      objednavky: { najdene: 0, nove: 0 },
      torty: { najdene: 0, nove: 0 },
      chyby: [] as string[],
    }

    // ---------- 1) Katalóg ----------
    try {
      const produkty = await nacitajVsetko<WebProdukt>('produkty', { locale: 'sk' }, {})
      const riadky = produkty.map((p) => mapujProdukt(p, teraz))
      for (let i = 0; i < riadky.length; i += 100) {
        const { error } = await db.from('products').upsert(riadky.slice(i, i + 100), { onConflict: 'payload_id' })
        if (error) throw error
      }
      suhrn.produkty = riadky.length
    } catch (e) {
      suhrn.chyby.push(`Katalóg: ${e instanceof Error ? e.message : String(e)}`)
    }

    // ---------- 2) Objednávky ----------
    const kluc = Deno.env.get('PAYLOAD_API_KEY')
    if (!kluc) {
      suhrn.chyby.push('Chýba nastavenie PAYLOAD_API_KEY')
      return Response.json(suhrn, { status: 500 })
    }
    const hlavicky = { Authorization: `users API-Key ${kluc}` }
    const filter = {
      'where[status][equals]': 'confirmed',
      'where[createdAt][greater_than_equal]': OBJEDNAVKY_OD,
      sort: 'createdAt',
    }

    const { data: prodData, error: prodErr } = await db.from('products').select('id, slug, allergens')
    if (prodErr) suhrn.chyby.push(`Katalóg (čítanie): ${prodErr.message}`)
    const podlaSlugu = new Map<string, ProduktPreObjednavku>(
      (prodData ?? [])
        .filter((p) => p.slug)
        .map((p) => [p.slug as string, { id: p.id as string, allergens: (p.allergens as number[]) ?? [] }]),
    )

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
          suhrn.chyby.push(`${zdroj} ${r.objednavka.external_number ?? r.objednavka.external_id}: ${e1.message}`)
          continue
        }
        if (r.polozky.length) {
          const { error: e2 } = await db
            .from('order_items')
            .insert(r.polozky.map((p) => ({ ...p, order_id: vlozena.id })))
          if (e2) {
            // bez položiek by objednávka bola zavádzajúca → zmazať a skúsiť pri ďalšom behu
            await db.from('orders').delete().eq('id', vlozena.id)
            suhrn.chyby.push(`${zdroj} ${r.objednavka.external_number ?? r.objednavka.external_id} (položky): ${e2.message}`)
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
    } catch (e) {
      suhrn.chyby.push(`Objednávky: ${e instanceof Error ? e.message : String(e)}`)
    }

    try {
      const torty = await nacitajVsetko<WebTorta>('objednavky-tort', filter, hlavicky)
      suhrn.torty.najdene = torty.length
      suhrn.torty.nove = await vlozNove('web-torta', torty.map(mapujTortu))
    } catch (e) {
      suhrn.chyby.push(`Torty: ${e instanceof Error ? e.message : String(e)}`)
    }

    return Response.json(suhrn, { status: suhrn.chyby.length ? 207 : 200 })
  }),
}
