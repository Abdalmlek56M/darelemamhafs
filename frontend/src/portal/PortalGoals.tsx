import { useEffect, useId, useState, type FormEvent } from 'react'
import { Check, Flame, Plus, Trash2 } from 'lucide-react'
import { cairoToday } from '../lib/cairoDate'
import { addGoal, doneOn, goalsMessage, loadGoals, MAX_GOALS, MAX_GOAL_LENGTH, removeGoal, saveGoals, streak, toggleGoal, type GoalsState } from './personalGoals'

/** "ورد اليوم": the member's own daily checklist. Saved on this device only, and it says so. */
export default function PortalGoals({ userKey }: { userKey: string }) {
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
  return <section className="portal-card portal-goals" aria-labelledby="portal-goals-title" data-portal-section="goals">
    <h2 id="portal-goals-title"><Check size={20} aria-hidden="true" /> ورد اليوم</h2>
    <p className="portal-muted" aria-live="polite">{goalsMessage(state, today)}</p>
    {days > 0 && <p className="portal-streak"><Flame size={16} aria-hidden="true" /> {days === 1 ? 'يوم واحد متتالي' : `${days} أيام متتالية`}</p>}
    {state.goals.length > 0 && <ul className="portal-goal-list" aria-label="ورد اليوم">
      {state.goals.map((goal) => {
        const checked = (state.done[today] ?? []).includes(goal.id)
        return <li key={goal.id}>
          <label className={checked ? 'is-done' : ''}>
            <input type="checkbox" checked={checked} onChange={() => setState((current) => toggleGoal(current, goal.id, today))} />
            <span>{goal.text}</span>
          </label>
          <button type="button" className="portal-icon-sm" aria-label={`حذف: ${goal.text}`} onClick={() => setState((current) => removeGoal(current, goal.id))}><Trash2 size={16} aria-hidden="true" /></button>
        </li>
      })}
    </ul>}
    {state.goals.length > 0 && <p className="portal-muted" aria-live="polite">{doneOn(state, today)} من {state.goals.length} اليوم</p>}
    <form className="portal-goal-add" onSubmit={submit}>
      <label htmlFor={inputId}>ورد جديد</label>
      <div>
        <input id={inputId} value={text} maxLength={MAX_GOAL_LENGTH} disabled={full} enterKeyHint="done" placeholder={full ? 'وصلت للحد الأقصى' : 'مثلًا: مراجعة صفحة'} onChange={(event) => setText(event.target.value)} />
        <button type="submit" className="portal-btn" disabled={full || !text.trim()}><Plus size={18} aria-hidden="true" /> إضافة</button>
      </div>
    </form>
    <p className="portal-fine">محفوظ على جهازك فقط، ومش بيتبعت للدار.</p>
  </section>
}
