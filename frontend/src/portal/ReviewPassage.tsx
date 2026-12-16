import { useLocale } from '../i18n'
import type { HifzLogItem } from './StudentHifzPanel'

// The API orders records newest first. An assessment in another circle or of
// another passage must not mark this passage as reviewed.
function reviewPassage(logs: HifzLogItem[], circleId?: string | null) {
  const seen = new Set<string>()
  for (const log of logs) {
    if (circleId !== undefined && (log.circleId ?? null) !== circleId) continue
    const key = JSON.stringify([log.circleId ?? log.circleName, log.surahName.trim(), log.ayahFrom, log.ayahTo])
    if (seen.has(key)) continue
    seen.add(key)
    if (log.grade === 'needs_review') return log
  }
  return null
}

type Props = {
  logs: HifzLogItem[]
  circleId?: string | null
  onAssess?: (log: HifzLogItem) => void
}

export default function ReviewPassage({ logs, circleId, onAssess }: Props) {
  const { tr } = useLocale()
  const log = reviewPassage(logs, circleId)
  if (!log) return null
  return <section className="review-passage">
    <div>
      <small>{tr('موضع يحتاج مراجعة', 'Passage to revisit')}</small>
      <strong>{tr('سورة', 'Surah')} {log.surahName}
        {log.ayahFrom != null && <> · {tr('الآيات', 'Verses')} <bdi>{log.ayahFrom}{log.ayahTo && log.ayahTo !== log.ayahFrom ? ' – ' + log.ayahTo : ''}</bdi></>}
      </strong>
      {log.tajweedNotes && <p>{log.tajweedNotes}</p>}
      <small>{log.circleName && log.circleName + ' · '}<bdi>{log.logDate}</bdi></small>
    </div>
    {onAssess && <button type="button" className="hifz-btn primary" onClick={() => onAssess(log)}>
      {tr('تقييم المراجعة', 'Assess review')}
    </button>}
  </section>
}
