export type SessionStatus = 'present' | 'absent' | 'cancelled'
export type SessionActionId = 'present' | 'absent' | 'cancelled' | 'substitute' | 'students'

export const sessionActionLabels: Record<SessionActionId, string> = {
  present: 'حضرت المعلمة',
  absent: 'غابت المعلمة',
  cancelled: 'إلغاء الحصة',
  substitute: 'معلمة بديلة',
  students: 'حضور الطلاب',
}

/**
 * One main action per session, the rest go under "المزيد".
 * Teacher not marked yet: the main action is "حضرت المعلمة". Once she is marked: it is the student list.
 */
export function planSessionActions(current: SessionStatus | undefined): { primary: SessionActionId; more: SessionActionId[] } {
  const primary: SessionActionId = current ? 'students' : 'present'
  const teacher: SessionStatus[] = ['present', 'absent', 'cancelled']
  const more: SessionActionId[] = [
    ...(primary === 'present' ? ['students' as const] : []),
    ...teacher.filter((status) => status !== current && status !== primary),
    'substitute',
  ]
  return { primary, more }
}
