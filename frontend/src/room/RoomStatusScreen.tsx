import { Ban, Clock3, DoorOpen, MonitorSmartphone, PhoneOff, UserMinus, type LucideIcon } from 'lucide-react'
import type { RoomExit } from './useRoomAccess'

export type RoomStatus =
  | RoomExit
  | { kind: 'waiting'; roomTitle: string; removed: boolean }
  | { kind: 'denied' }
  /** The same account opened the room somewhere else. */
  | { kind: 'moved' }

type Content = { icon: LucideIcon; title: string; message: string; leaveLabel: string }

function describe(status: RoomStatus): Content {
  const portal = 'العودة للبوابة'
  switch (status.kind) {
    case 'ended':
      return { icon: PhoneOff, title: 'انتهى الاجتماع', message: status.message, leaveLabel: portal }
    case 'removed':
      return { icon: UserMinus, title: 'تمت إزالتك من الاجتماع', message: 'لا يمكنك العودة إلا بموافقة المعلمة أو المشرفة.', leaveLabel: portal }
    case 'banned':
      return { icon: Ban, title: 'تم حظرك', message: 'لا يمكنك دخول هذه الغرفة.', leaveLabel: portal }
    case 'denied':
      return { icon: DoorOpen, title: 'لم تتم الموافقة على دخولك', message: 'إذا سمحت لك المعلمة أو المشرفة ستدخل تلقائيًا من هذه الصفحة.', leaveLabel: 'مغادرة' }
    case 'moved':
      return {
        icon: MonitorSmartphone,
        title: 'انتقل الاجتماع إلى جهاز آخر',
        message: 'فتحت هذه الغرفة بنفس حسابك من جهاز أو نافذة أخرى، فتوقفت هنا.',
        leaveLabel: 'مغادرة',
      }
    case 'waiting':
      return {
        icon: Clock3,
        title: 'غرفة الانتظار',
        message: status.removed
          ? 'تمت إزالتك من قبل. انتظر موافقة المعلمة أو المشرفة للعودة.'
          : `في انتظار موافقة المعلمة أو المشرفة للدخول إلى «${status.roomTitle}»…`,
        leaveLabel: 'مغادرة',
      }
  }
}

/** Every full-page state outside the meeting itself. */
type Props = {
  status: RoomStatus
  onRequestReturn?: () => void
  onContinueHere?: () => void
  /** Where "leave" goes: the login page, or the public page for a guest. */
  homeHref?: string
}

export default function RoomStatusScreen({ status, onRequestReturn, onContinueHere, homeHref = '/login' }: Props) {
  const { icon: Icon, title, message, leaveLabel } = describe(status)
  return (
    <div className="auth-screen" dir="rtl">
      <div className="auth-card glass room-guest-form" role="status">
        <Icon size={28} aria-hidden="true" />
        <h1>{title}</h1>
        <p>{message}</p>
        {status.kind === 'removed' && onRequestReturn && (
          <button type="button" className="primary-button full-width" onClick={onRequestReturn}>طلب العودة</button>
        )}
        {status.kind === 'moved' && onContinueHere && (
          <button type="button" className="primary-button full-width" onClick={onContinueHere}>المتابعة هنا</button>
        )}
        <a className="secondary-button full-width" href={homeHref}>{homeHref === '/login' ? leaveLabel : 'مغادرة'}</a>
      </div>
    </div>
  )
}
