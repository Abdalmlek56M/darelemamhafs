import { useEffect, useId, useState, type FormEvent } from 'react'
import { Check, Flame, Plus, Trash2 } from 'lucide-react'
import { cairoToday } from '../lib/cairoDate'
import { useLocale } from '../i18n'
import { addGoal, doneOn, goalsMessage, loadGoals, MAX_GOALS, MAX_GOAL_LENGTH, removeGoal, saveGoals, streak, toggleGoal, type GoalsState } from './personalGoals'

/** "ورد اليوم": the member's own daily checklist. Saved on this device only. */
export default function PortalGoals({ userKey }: { userKey: string }) {
  const { isEn, tr } = useLocale()
  const [state, setState] = useState<GoalsState>(() => loadGoals(window.localStorage, userKey))
  const [text, setText] = useState('')
  const inputId = useId()
  const today = cairoToday()
  useEffect(() => { saveGoals(window.localStorage, userKey, state) }, [state, userKey])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setState((current) => addGoal(current, text, () => crypto.randomUUID()))
    setText('')
  }
  const days = streak(state, today)
  const full = state.goals.length >= MAX_GOALS
  const completedCount = doneOn(state, today)
  const summaryMsg = isEn
    ? (state.goals.length === 0
      ? 'Add a small daily Quran goal (e.g., review one page) to keep your habit steady.'
      : completedCount === state.goals.length
        ? 'Ma sha Allah! You completed every goal for today.'
        : `${completedCount} of ${state.goals.length} completed today. Keep going!`)
    : goalsMessage(state, today)

  return <section id="personal-wird" tabIndex={-1} className="portal-card portal-goals" aria-labelledby="portal-goals-title" data-portal-section="goals">
    <div className="portal-overview-head">
      <h2 id="portal-goals-title"><Check size={20} aria-hidden="true" /> {tr('ورد اليوم', 'Daily Quran Goals')}</h2>
      {state.goals.length > 0 && (
        <span className="portal-pill" aria-live="polite">
          {completedCount}/{state.goals.length}
        </span>
      )}
    </div>
    <p className="portal-muted" aria-live="polite">{summaryMsg}</p>
    {days > 0 && <p className="portal-streak"><Flame size={16} aria-hidden="true" /> {isEn ? (days === 1 ? '1 day streak' : `${days} day streak`) : (days === 1 ? 'يوم واحد متتالي' : `${days} أيام متتالية`)}</p>}
    {state.goals.length > 0 && <ul className="portal-goal-list" aria-label={tr('ورد اليوم', 'Daily Goals')}>
      {state.goals.map((goal) => {
        const checked = (state.done[today] ?? []).includes(goal.id)
        return <li key={goal.id}>
          <label className={checked ? 'is-done' : ''}>
            <input type="checkbox" checked={checked} onChange={() => setState((current) => toggleGoal(current, goal.id, today))} />
            <span>{goal.text}</span>
          </label>
          <button type="button" className="portal-icon-sm" aria-label={tr(`حذف: ${goal.text}`, `Delete: ${goal.text}`)} onClick={() => setState((current) => removeGoal(current, goal.id))}><Trash2 size={16} aria-hidden="true" /></button>
        </li>
      })}
    </ul>}
    <form className="portal-goal-add" onSubmit={submit}>
      <label htmlFor={inputId}>{tr('ورد جديد', 'New Goal')}</label>
      <div>
        <input id={inputId} value={text} maxLength={MAX_GOAL_LENGTH} disabled={full} enterKeyHint="done" placeholder={full ? tr('وصلت للحد الأقصى', 'Maximum reached') : tr('مثلًا: مراجعة صفحة', 'e.g. Review one page')} onChange={(event) => setText(event.target.value)} />
        <button type="submit" className="portal-btn" disabled={full || !text.trim()}><Plus size={18} aria-hidden="true" /> {tr('إضافة', 'Add')}</button>
      </div>
    </form>
    <p className="portal-fine">{tr('محفوظ على جهازك فقط.', 'Saved on this device only.')}</p>
  </section>
}
