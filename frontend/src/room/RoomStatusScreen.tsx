import { Ban, Clock3, DoorOpen, MonitorSmartphone, PhoneOff, UserMinus, type LucideIcon } from 'lucide-react'
import { useLocale } from '../i18n'
import type { RoomExit } from './useRoomAccess'

export type RoomStatus =
  | RoomExit
  | { kind: 'waiting'; roomTitle: string; removed: boolean }
  | { kind: 'denied' }
  /** The same account opened the room somewhere else. */
  | { kind: 'moved' }

type Content = { icon: LucideIcon; title: string; message: string; leaveLabel: string }

function describe(status: RoomStatus, tr: (ar: string, en: string) => string): Content {
  const portal = tr('العودة للبوابة', 'Back to Portal')
  const leave = tr('مغادرة', 'Leave')
  switch (status.kind) {
    case 'ended':
      return { icon: PhoneOff, title: tr('انتهى الاجتماع', 'Session Ended'), message: status.message, leaveLabel: portal }
    case 'removed':
      return { icon: UserMinus, title: tr('تمت إزالتك من الاجتماع', 'Removed from Session'), message: tr('لا يمكنك العودة إلا بموافقة المعلم أو المشرف.', 'You can only rejoin with approval from the teacher or supervisor.'), leaveLabel: portal }
    case 'banned':
      return { icon: Ban, title: tr('تم حظرك', 'Access Blocked'), message: tr('لا يمكنك دخول هذه الغرفة.', 'You cannot enter this room.'), leaveLabel: portal }
    case 'denied':
      return { icon: DoorOpen, title: tr('لم تتم الموافقة على دخولك', 'Entry Not Approved'), message: tr('إذا سمح لك المعلم أو المشرف ستدخل تلقائيًا من هذه الصفحة.', 'If approved by the teacher or supervisor, you will enter automatically.'), leaveLabel: leave }
    case 'moved':
      return {
        icon: MonitorSmartphone,
        title: tr('انتقل الاجتماع إلى جهاز آخر', 'Session Moved to Another Device'),
        message: tr('فتحت هذه الغرفة بنفس حسابك من جهاز أو نافذة أخرى، فتوقفت هنا.', 'This room was opened with your account on another device or tab.'),
        leaveLabel: leave,
      }
    case 'waiting':
      return {
        icon: Clock3,
        title: tr('غرفة الانتظار', 'Waiting Room'),
        message: status.removed
          ? tr('تمت إزالتك من قبل. انتظر موافقة المعلم أو المشرف للعودة.', 'You were previously removed. Waiting for approval to return.')
          : tr(`في انتظار موافقة المعلم أو المشرف للدخول إلى «${status.roomTitle}»…`, `Waiting for the teacher or supervisor to admit you into "${status.roomTitle}"…`),
        leaveLabel: leave,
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
  const { dir, tr } = useLocale()
  const { icon: Icon, title, message, leaveLabel } = describe(status, tr)
  return (
    <div className="auth-screen" dir={dir}>
      <div className="auth-card glass room-guest-form" role="status">
        <Icon size={28} aria-hidden="true" />
        <h1>{title}</h1>
        <p>{message}</p>
        {status.kind === 'removed' && onRequestReturn && (
          <button type="button" className="primary-button full-width" onClick={onRequestReturn}>{tr('طلب العودة', 'Request Return')}</button>
        )}
        {status.kind === 'moved' && onContinueHere && (
          <button type="button" className="primary-button full-width" onClick={onContinueHere}>{tr('المتابعة هنا', 'Continue Here')}</button>
        )}
        <a className="secondary-button full-width" href={homeHref}>{homeHref === '/login' ? leaveLabel : tr('مغادرة', 'Leave')}</a>
      </div>
    </div>
  )
}
