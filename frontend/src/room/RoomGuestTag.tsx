import './room-guest.css'

/** Marks someone who joined by link without an account. */
export default function RoomGuestTag({ guest }: { guest?: boolean }) {
  return guest ? <span className="room-guest-tag">ضيف</span> : null
}
