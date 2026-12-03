export const ALERGENY: { cislo: number; nazov: string }[] = [
  { cislo: 1, nazov: 'Obilniny obsahujúce lepok' },
  { cislo: 2, nazov: 'Kôrovce' },
  { cislo: 3, nazov: 'Vajcia' },
  { cislo: 4, nazov: 'Ryby' },
  { cislo: 5, nazov: 'Arašidy' },
  { cislo: 6, nazov: 'Sójové zrná' },
  { cislo: 7, nazov: 'Mlieko' },
  { cislo: 8, nazov: 'Orechy' },
  { cislo: 9, nazov: 'Zeler' },
  { cislo: 10, nazov: 'Horčica' },
  { cislo: 11, nazov: 'Sezamové semená' },
  { cislo: 12, nazov: 'Oxid siričitý a siričitany' },
  { cislo: 13, nazov: 'Vlčí bôb' },
  { cislo: 14, nazov: 'Mäkkýše' },
]

export type Prevzatie = 'odber' | 'dorucenie'
export type Platba = 'hotovost' | 'karta' | 'prevod' | 'qr'
export type Zdroj = 'telefon' | 'web' | 'web-torta'

export type Stav = 'prijata' | 'skontrolovana' | 'hotova' | 'zrusena'

export const PLATBY: { kod: Platba; nazov: string }[] = [
  { kod: 'hotovost', nazov: 'Hotovosť' },
  { kod: 'karta', nazov: 'Karta' },
  { kod: 'prevod', nazov: 'Prevod' },
  { kod: 'qr', nazov: 'QR kód' },
]

export const STAVY: Record<Stav, string> = {
  prijata: 'Prijatá',
  skontrolovana: 'Skontrolovaná',
  hotova: 'Hotová',
  zrusena: 'Zrušená',
}

export const DOPRAVA_CENA = 5.4
export const DOPRAVA_ZDARMA_OD = 70

export type PolozkaFormular = {
  kluc: string
  /** id existujúcej položky v databáze (pri úprave objednávky) */
  id?: string
  productId: string | null
  nazov: string
  mnozstvo: number
  cena: number | null
  konfiguracia: string
  alergeny: number[]
  /** rozpísaný text v poli (aby sa dala písať desatinná čiarka, napr. „2,“ → „2,5“) */
  cenaText?: string
  mnozstvoText?: string
}

export function suma(polozky: PolozkaFormular[]): number {
  return polozky.reduce((s, p) => s + (p.cena ?? 0) * p.mnozstvo, 0)
}

export function euro(hodnota: number): string {
  return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' }).format(hodnota)
}

/** Platba webovej objednávky (z nakolace.sk). Telefonické objednávky ju nemajú. */
export type WebPlatba = {
  sposob: string | null // cash | online
  stav: string | null // pending | paid | failed | refunded
  kedy: Date | null
}

export type PopisPlatby = { text: string; kratko: string; druh: 'ok' | 'warn' | 'danger' | 'info' }

/** Text a farba štítku platby z webu; null = nič nezobrazovať. */
export function popisWebPlatby(p: WebPlatba | null): PopisPlatby | null {
  if (!p || !p.stav) return null
  const online = p.sposob === 'online'
  switch (p.stav) {
    case 'paid':
      return { text: online ? 'Zaplatené online' : 'Zaplatené', kratko: 'zaplatené', druh: 'ok' }
    case 'refunded':
      return { text: 'Platba vrátená', kratko: 'vrátené', druh: 'danger' }
    case 'failed':
      return { text: 'Online platba zlyhala', kratko: 'nezaplatené', druh: 'danger' }
    case 'pending':
      return online
        ? { text: 'Online – nezaplatené', kratko: 'nezaplatené', druh: 'warn' }
        : { text: 'Platí pri prevzatí', kratko: 'pri prevzatí', druh: 'info' }
    default:
      return null
  }
}
