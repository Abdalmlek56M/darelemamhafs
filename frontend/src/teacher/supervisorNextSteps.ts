export type SupervisorSection = 'students' | 'circles' | 'teachers' | 'attendance' | 'absences' | 'unpaid' | 'requests'

export type NextStep = { id: string; section: SupervisorSection; tone: 'bad' | 'warn'; text: string; action: string }

export type NextStepInput = {
  missingTeachers: number
  absentStudents: number
  pendingRequests: number
  unpaid: number
  canAbsences: boolean
  canRequests: boolean
  canUnpaid: boolean
}

/**
 * "Start here" for the supervisor: the few things to do now, most urgent first.
 * A teacher who has not registered a class that already started outranks everything
 * (the class is running without a record); then requests waiting for a decision,
 * then absent students, then open subscriptions. Sections the account cannot open never appear.
 */
export function supervisorNextSteps(input: NextStepInput): NextStep[] {
  const steps: NextStep[] = []
  if (input.canAbsences && input.missingTeachers > 0) {
    steps.push({ id: 'teachers-missing', section: 'absences', tone: 'bad', text: input.missingTeachers === 1 ? 'معلمة لم تسجل حضورها وحلقتها بدأت' : `${input.missingTeachers} معلمات لم يسجلن حضورهن وحلقاتهن بدأت`, action: 'تواصلي معهن' })
  }
  if (input.canRequests && input.pendingRequests > 0) {
    steps.push({ id: 'requests', section: 'requests', tone: 'warn', text: input.pendingRequests === 1 ? 'طلب واحد من معلمة ينتظر قرارك' : `${input.pendingRequests} طلبات من المعلمات تنتظر قرارك`, action: 'راجعي الطلبات' })
  }
  if (input.canAbsences && input.absentStudents > 0) {
    steps.push({ id: 'students-absent', section: 'absences', tone: 'warn', text: input.absentStudents === 1 ? 'طالبة غائبة اليوم' : `${input.absentStudents} طالبات غائبات اليوم`, action: 'افتحي الغياب' })
  }
  if (input.canUnpaid && input.unpaid > 0) {
    steps.push({ id: 'unpaid', section: 'unpaid', tone: 'warn', text: `${input.unpaid} اشتراك مفتوح`, action: 'افتحي المتأخرات' })
  }
  return steps
}
