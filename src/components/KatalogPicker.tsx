import { useEffect, useMemo, useRef, useState } from 'react'
import { euro } from '../lib/model'
import { bezDiakritiky, nacitajKatalog, type Produkt } from '../lib/katalog'
import './KatalogPicker.css'

export type VybranaPolozka = {
  productId: string
  nazov: string
  cena: number | null
  alergeny: number[]
}

type Props = { onVyber: (p: VybranaPolozka) => void; onClose: () => void }

type Stav = { produkty: Produkt[]; chyba: string | null } | null

export default function KatalogPicker({ onVyber, onClose }: Props) {
  const [stav, setStav] = useState<Stav>(null)
  const [hladanie, setHladanie] = useState('')
  const [aj, setAj] = useState(false)
  const pole = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let aktivne = true
    nacitajKatalog()
      .then((produkty) => {
        if (aktivne) setStav({ produkty, chyba: null })
      })
      .catch((e: unknown) => {
        if (aktivne) setStav({ produkty: [], chyba: e instanceof Error ? e.message : String(e) })
      })
    pole.current?.focus()
    const naKlaves = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', naKlaves)
    return () => {
      aktivne = false
      window.removeEventListener('keydown', naKlaves)
    }
  }, [onClose])

  const zoznam = useMemo(() => {
    const q = bezDiakritiky(hladanie.trim())
    return (stav?.produkty ?? [])
      .filter((p) => aj || p.dostupny)
      .filter((p) => !q || bezDiakritiky(p.nazov).includes(q))
  }, [stav, hladanie, aj])

  function vyber(p: Produkt, varianta?: { nazov: string; cena: number | null }) {
    onVyber({
      productId: p.id,
      nazov: varianta ? `${p.nazov} – ${varianta.nazov}` : p.nazov,
      cena: varianta ? varianta.cena : p.cena ?? p.cenaBalenie,
      alergeny: [...p.alergeny],
    })
  }

  return (
    <div className="kp-root">
      <div className="kp-overlay" onClick={onClose} aria-hidden="true" />
      <div className="kp-dialog" role="dialog" aria-modal="true" aria-label="Katalóg nakolace.sk">
        <div className="kp-head">
          <h3>Katalóg nakolace.sk</h3>
          <button type="button" className="dp-close" aria-label="Zavrieť" onClick={onClose}>
            ×
          </button>
        </div>
        <input
          ref={pole}
          className="input"
          type="search"
          placeholder="Hľadať produkt…"
          value={hladanie}
          onChange={(e) => setHladanie(e.target.value)}
        />
        <label className="kp-check">
          <input type="checkbox" checked={aj} onChange={(e) => setAj(e.target.checked)} />
          Zobraziť aj nedostupné
        </label>

        <div className="kp-list">
          {stav === null && <div className="kp-empty">Načítava sa…</div>}
          {stav?.chyba && <div className="notice notice-error">Katalóg sa nepodarilo načítať: {stav.chyba}</div>}
          {stav && !stav.chyba && stav.produkty.length === 0 && (
            <div className="kp-empty">Katalóg je prázdny – synchronizácia s nakolace.sk ešte neprebehla.</div>
          )}
          {stav && stav.produkty.length > 0 && zoznam.length === 0 && <div className="kp-empty">Nič sa nenašlo.</div>}
          {zoznam.map((p) => {
            const varianty = p.varianty.filter((v) => aj || v.dostupny)
            return (
              <div key={p.id} className={`kp-item${p.dostupny ? '' : ' is-off'}`}>
                <div className="kp-item-main">
                  <div className="kp-name">{p.nazov}</div>
                  <div className="kp-meta">
                    {p.hmotnost && <span>{p.hmotnost}</span>}
                    {p.vBaleni && p.vBaleni > 1 ? <span>{p.vBaleni} ks v balení</span> : null}
                    {p.alergeny.length > 0 && <span>Alergény {p.alergeny.join(', ')}</span>}
                  </div>
                </div>
                <div className="kp-actions">
                  {varianty.length > 0 ? (
                    varianty.map((v) => (
                      <button key={v.kod || v.nazov} type="button" className="kp-btn" onClick={() => vyber(p, v)}>
                        {v.nazov} · {v.cena === null ? '—' : euro(v.cena)}
                      </button>
                    ))
                  ) : (
                    <button type="button" className="kp-btn" onClick={() => vyber(p)}>
                      Pridať · {p.cena ?? p.cenaBalenie ? euro((p.cena ?? p.cenaBalenie) as number) : '—'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
