import { RefreshCw } from 'lucide-react'
import type { RoomLink } from './useRoomConnection'

const MESSAGES: Record<Exclude<RoomLink, 'online'>, string> = {
  connecting: 'جارٍ الاتصال بالغرفة…',
  reconnecting: 'الاتصال ضعيف. جارٍ إعادة الاتصال…',
  lost: 'انقطع الاتصال بالغرفة.',
  duplicate: 'تم فتح الغرفة بنفس الحساب من جهاز أو صفحة أخرى.',
}

const ACTIONS: Partial<Record<RoomLink, string>> = {
  lost: 'إعادة الاتصال',
  duplicate: 'المتابعة هنا',
}

type Props = { link: RoomLink; onRejoin: () => void }

/** Says why the room looks empty, and offers the way back when it will not fix itself. */
export default function RoomConnectionBanner({ link, onRejoin }: Props) {
  if (link === 'online') return null
  const action = ACTIONS[link]
  return (
    <div className="room-link-banner" role={action ? 'alert' : 'status'}>
      <span>{MESSAGES[link]}</span>
      {action && (
        <button type="button" className="primary-button compact-button" onClick={onRejoin}>
          <RefreshCw size={15} /> {action}
        </button>
      )}
    </div>
  )
}
