import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import type { TourDefinition, TourOutcome } from './tourTypes'
import { readProgress, writeProgress } from './tourProgress'
import './tourHelp.css'

const TourEngine = lazy(() => import('./TourEngine'))

type Props = {
  tour: TourDefinition
  /** Whose progress this is (the signed-in account id). Without it nothing is shown or remembered. */
  userId: string | null | undefined
  /** Offer the tour once, the first time this person opens the screen. Never for the room (a class may be running). */
  auto?: boolean
  className?: string
}

const AUTO_DELAY_MS = 900

/**
 * The help button plus the tour it starts. First visit: opens by itself once (when `auto`). Afterwards only the
 * button opens it, and it resumes at the step where the person stopped.
 */
export default function TourLauncher({ tour, userId, auto = false, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const [startAt, setStartAt] = useState(0)

  const begin = useCallback(() => {
    if (!userId) return
    const saved = readProgress(tour.id, userId, tour.version)
    const resume = saved?.status === 'inprogress' && saved.step < tour.steps.length ? saved.step : 0
    setStartAt(resume)
    writeProgress(tour.id, userId, { version: tour.version, status: 'inprogress', step: resume })
    setOpen(true)
  }, [tour, userId])

  useEffect(() => {
    if (!auto || !userId || tour.placeholder) return
    if (readProgress(tour.id, userId, tour.version)) return
    const timer = window.setTimeout(begin, AUTO_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [auto, userId, tour, begin])

  const onStep = useCallback((step: number) => {
    if (userId) writeProgress(tour.id, userId, { version: tour.version, status: 'inprogress', step })
  }, [tour, userId])

  const onFinish = useCallback((outcome: TourOutcome) => {
    if (userId) writeProgress(tour.id, userId, { version: tour.version, status: outcome, step: 0 })
    setOpen(false)
  }, [tour, userId])

  if (!userId || tour.placeholder) return null
  return <>
    <button type="button" className={'tour-help ' + className} data-tour="tour.help" title="جولة تعريفية قصيرة" aria-label="جولة تعريفية قصيرة" aria-haspopup="dialog" onClick={begin}>
      <CircleHelp size={18} aria-hidden="true" /><span className="tour-help-label">جولة تعريفية</span>
    </button>
    {open && <Suspense fallback={null}><TourEngine tour={tour} startAt={startAt} onStep={onStep} onFinish={onFinish} /></Suspense>}
  </>
}
