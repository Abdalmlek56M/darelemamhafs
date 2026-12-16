/** Today at a glance for the teacher: how many circles are done, running, waiting for attendance, still to come. */
export type ProgressSlot = { sessionStatus: string | null }
export type DayProgress = { total: number; done: number; running: number; awaiting: number; remaining: number; percent: number }

export function dayProgress(slots: readonly ProgressSlot[]): DayProgress {
  const total = slots.filter((s) => s.sessionStatus !== 'cancelled').length
  const done = slots.filter((s) => s.sessionStatus === 'completed').length
  const running = slots.filter((s) => s.sessionStatus === 'in_progress').length
  const awaiting = slots.filter((s) => s.sessionStatus === 'awaiting_attendance').length
  return { total, done, running, awaiting, remaining: total - done - running - awaiting, percent: total === 0 ? 0 : Math.round((done / total) * 100) }
}
