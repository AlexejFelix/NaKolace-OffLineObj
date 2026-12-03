import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import './Prihlasenie.css'

/** Používatelia s PIN-om majú v Supabase e-mail <meno>@pin.nakolace.sk a heslo = 6-miestny PIN. */
const PIN_DOMENA = 'pin.nakolace.sk'
const KLUC_MENO = 'nk-posledne-meno'

type Rezim = 'pin' | 'email'

function nacitajMeno(): string {
  try {
    return localStorage.getItem(KLUC_MENO) ?? ''
  } catch {
    return ''
  }
}

function ulozMeno(meno: string) {
  try {
    localStorage.setItem(KLUC_MENO, meno)
  } catch {
    // úložisko nie je dostupné – nevadí
  }
}

export default function Prihlasenie() {
  const { session, loading } = useAuth()
  const [rezim, setRezim] = useState<Rezim>('email')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [meno, setMeno] = useState(nacitajMeno)
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && session) return <Navigate to="/" replace />

  const menoOk = /^[a-z0-9]+$/.test(meno)
  const pinOk = /^\d{6}$/.test(pin)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    if (rezim === 'email') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setError('Nesprávny e-mail alebo heslo.')
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email: `${meno}@${PIN_DOMENA}`, password: pin })
      if (error) {
        setError('Nesprávne meno alebo PIN.')
        setPin('')
      } else {
        ulozMeno(meno)
      }
    }
    setBusy(false)
  }

  function prepni(r: Rezim) {
    setRezim(r)
    setError(null)
  }

  return (
    <main className="pr-wrap">
      <div className="pr-card card">
        <div className="pr-logo">Nk</div>
        <h1 className="pr-title">Na Koláče</h1>
        <p className="pr-sub">Telefonické objednávky</p>

        <div className="seg pr-seg" role="tablist" aria-label="Spôsob prihlásenia">
          <button type="button" role="tab" aria-selected={rezim === 'email'} aria-pressed={rezim === 'email'} onClick={() => prepni('email')}>
            E-mail a heslo
          </button>
          <button type="button" role="tab" aria-selected={rezim === 'pin'} aria-pressed={rezim === 'pin'} onClick={() => prepni('pin')}>
            Prihlásenie PIN-om
          </button>
        </div>

        <form onSubmit={onSubmit} className="pr-form">
          {rezim === 'email' ? (
            <>
              <label className="field">
                E-mail
                <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <label className="field">
                Heslo
                <input
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </label>
            </>
          ) : (
            <>
              <label className="field">
                Prihlasovacie meno
                <input
                  className="input"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="napr. jana"
                  value={meno}
                  onChange={(e) => setMeno(e.target.value.trim().toLowerCase())}
                  required
                />
              </label>
              <label className="field">
                PIN (6 číslic)
                <input
                  className="input pr-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{6}"
                  autoComplete="current-password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />
              </label>
              {meno && !menoOk && <p className="pr-hint">Meno môže obsahovať len malé písmená bez diakritiky a číslice.</p>}
            </>
          )}

          {error && (
            <div className="notice notice-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="btn btn-primary pr-submit" disabled={busy || (rezim === 'pin' && (!menoOk || !pinOk))}>
            {busy ? 'Prihlasovanie…' : 'Prihlásiť sa'}
          </button>
        </form>
      </div>
    </main>
  )
}
