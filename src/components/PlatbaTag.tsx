import { popisWebPlatby, type WebPlatba } from '../lib/model'

/** Štítok stavu platby webovej objednávky (zelený = zaplatené, oranžový = čaká, červený = problém). */
export default function PlatbaTag({ platba, kratko }: { platba: WebPlatba | null; kratko?: boolean }) {
  const p = popisWebPlatby(platba)
  if (!p) return null
  return (
    <span className={`tag tag-platba tag-platba-${p.druh}`} title={p.text}>
      {kratko ? p.kratko : p.text}
    </span>
  )
}
