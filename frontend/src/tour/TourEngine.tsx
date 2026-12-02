import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { TourDefinition, TourOutcome } from './tourTypes'
import { findTarget } from './tourTarget'
import './tour.css'

type Props = {
  tour: TourDefinition
  /** Step to open on (resume). */
  startAt?: number
  onStep?: (index: number) => void
  onFinish: (outcome: TourOutcome) => void
}

type Box = { top: number; left: number; width: number; height: number }
const PAD = 6

function measure(element: HTMLElement): Box {
  const r = element.getBoundingClientRect()
  return { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
}

/**
 * The one guided-tour engine: a dimmed page with a ring around the real element (found by its `data-tour`
 * hook) and a small card that is a bottom/top sheet on phones. Skippable at any step (button, X, Escape),
 * keyboard friendly (Tab stays in the card, arrows follow the reading direction), announced politely.
 */
export default function TourEngine({ tour, startAt = 0, onStep, onFinish }: Props) {
  const steps = tour.steps
  const [index, setIndex] = useState(() => Math.min(Math.max(startAt, 0), steps.length - 1))
  const [box, setBox] = useState<Box | null>(null)
  const direction = useRef<1 | -1>(1)
  const cardRef = useRef<HTMLDivElement>(null)
  const element = useRef<HTMLElement | null>(null)
  const titleId = useId()
  const textId = useId()
  const step = steps[index]
  const last = index === steps.length - 1

  const go = useCallback((delta: 1 | -1) => {
    direction.current = delta
    const next = index + delta
    if (next < 0) return
    if (next >= steps.length) { onFinish('done'); return }
    setIndex(next)
  }, [index, steps.length, onFinish])

  // Find the element for this step; an optional step with nothing on screen is skipped in the direction of travel.
  useLayoutEffect(() => {
    const found = findTarget(step.target)
    element.current = found
    if (step.target && !found && step.optional) {
      const next = index + direction.current
      if (next >= 0 && next < steps.length) setIndex(next)
      else if (next >= steps.length) onFinish('done')
      else { direction.current = 1; setIndex(index + 1 < steps.length ? index + 1 : index) }
      return
    }
    onStep?.(index)
    if (!found) { setBox(null); return }
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    found.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' })
    setBox(measure(found))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index])

  // Keep the ring on the element while the page scrolls or the phone turns.
  useEffect(() => {
    const update = () => { if (element.current && element.current.isConnected) setBox(measure(element.current)) }
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      window.visualViewport?.removeEventListener('resize', update)
    }
  }, [])

  // Focus moves into the card for each step and returns to the opener at the end.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }) }
  }, [])
  useEffect(() => { cardRef.current?.focus({ preventScroll: true }) }, [index])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onFinish('skipped'); return }
      const rtl = document.documentElement.dir === 'rtl' || getComputedStyle(document.documentElement).direction === 'rtl'
      if (event.key === 'ArrowLeft') { event.preventDefault(); go(rtl ? 1 : -1) }
      if (event.key === 'ArrowRight') { event.preventDefault(); go(rtl ? -1 : 1) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onFinish, go])

  const trapTab = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab' || !cardRef.current) return
    const items = Array.from(cardRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'))
    if (items.length === 0) return
    const first = items[0]
    const lastItem = items[items.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === cardRef.current)) { event.preventDefault(); lastItem.focus() }
    else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); first.focus() }
  }

  const place = !box ? 'center' : box.top + box.height / 2 > window.innerHeight / 2 ? 'top' : 'bottom'
  const total = steps.length

  return createPortal(
    <div className="tour-layer">
      <div className={'tour-shield' + (box ? '' : ' is-dim')} onMouseDown={(e) => e.preventDefault()} aria-hidden="true" />
      {box && <div className="tour-spot" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} aria-hidden="true" />}
      <div ref={cardRef} className={'tour-card tour-' + place} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={textId} tabIndex={-1} onKeyDown={trapTab}>
        <div className="tour-head">
          <span className="tour-count">الخطوة {index + 1} من {total}</span>
          <button type="button" className="tour-close" aria-label="تخطي الجولة وإغلاقها" onClick={() => onFinish('skipped')}><X size={18} /></button>
        </div>
        <div className="tour-progress" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1} aria-label="تقدم الجولة"><span style={{ width: ((index + 1) / total) * 100 + '%' }} /></div>
        <div aria-live="polite" key={step.id}>
          <h2 id={titleId}>{step.title}</h2>
          <p id={textId}>{step.text}</p>
        </div>
        <div className="tour-actions">
          {!last && <button type="button" className="tour-skip" onClick={() => onFinish('skipped')}>تخطي الجولة</button>}
          {index > 0 && <button type="button" className="tour-btn" onClick={() => go(-1)}><ChevronRight size={16} aria-hidden="true" />السابق</button>}
          <button type="button" className="tour-btn tour-primary" onClick={() => go(1)}>{last ? 'تمام' : 'التالي'}{!last && <ChevronLeft size={16} aria-hidden="true" />}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
