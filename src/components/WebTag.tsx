import type { Zdroj } from '../lib/model'

/** Malý štítok pre objednávky prevzaté z webu nakolace.sk (s číslom webovej objednávky). */
export default function WebTag({ zdroj, cislo, kratko }: { zdroj: Zdroj; cislo?: string; kratko?: boolean }) {
  if (zdroj === 'telefon') return null
  const nazov = zdroj === 'web-torta' ? 'web · torta' : 'web'
  return (
    <span className="tag tag-web" title={cislo ? `Objednávka z nakolace.sk č. ${cislo}` : 'Objednávka z nakolace.sk'}>
      {nazov}
      {!kratko && cislo ? ` ${cislo}` : ''}
    </span>
  )
}
