import type { ReactNode } from 'react'
import { CheckCircle2, UsersRound, UserRoundCog, X, Archive } from 'lucide-react'
import MoreMenu, { type MoreMenuItem } from '../common/MoreMenu'
import { planSessionActions, sessionActionLabels, type SessionActionId, type SessionStatus } from '../../domain/sessionActions'

type Props = {
  title: string
  current?: SessionStatus
  onMark: (status: SessionStatus) => void
  onSubstitute: () => void
  onStudents: () => void
}

const icons: Record<SessionActionId, ReactNode> = {
  present: <CheckCircle2 size={16}/>, absent: <X size={16}/>, cancelled: <Archive size={16}/>, substitute: <UserRoundCog size={16}/>, students: <UsersRound size={16}/>,
}

/** One labelled main button per session plus a "المزيد" menu (it used to be five icon buttons). */
export default function SessionActions({ title, current, onMark, onSubstitute, onStudents }: Props) {
  const plan = planSessionActions(current)
  const run = (id: SessionActionId) => id === 'substitute' ? onSubstitute() : id === 'students' ? onStudents() : onMark(id)
  const items: MoreMenuItem[] = plan.more.map((id) => ({ id, label: sessionActionLabels[id], icon: icons[id], danger: id === 'absent', onSelect: () => run(id) }))
  return <>
    <button type="button" className="primary-button compact-button" onClick={() => run(plan.primary)}>{icons[plan.primary]} {sessionActionLabels[plan.primary]}</button>
    <MoreMenu title={title} items={items} />
  </>
}
