import { LayoutGrid, MonitorUp, PencilLine, Pin, Users, type LucideIcon } from 'lucide-react'
import type { RoomStageState } from './useRoomStage'

type Choice = { key: string; label: string; icon: LucideIcon; active: boolean; select: () => void }

function stageChoices(stage: RoomStageState, boardOpen: boolean): Choice[] {
  const many = stage.screens.length > 1
  const choices: Choice[] = stage.screens.map((tile) => ({
    key: `screen-${tile.identity}`,
    label: !many ? 'الشاشة المشتركة' : tile.isLocal ? 'شاشتك' : `شاشة ${tile.name}`,
    icon: MonitorUp,
    active: stage.mode === 'screen' && stage.screenTile?.identity === tile.identity,
    select: () => stage.showScreen(tile.identity),
  }))
  if (boardOpen) {
    choices.push({ key: 'board', label: 'السبورة', icon: PencilLine, active: stage.mode === 'whiteboard', select: () => stage.showView('whiteboard') })
  }
  if (stage.roomPinTile) {
    choices.unshift({ key: 'room', label: `مثبّت للجميع: ${stage.roomPinTile.name}`, icon: Users, active: stage.mode === 'room', select: () => stage.showView('room') })
  }
  if (stage.pinnedTile) {
    choices.push({ key: 'pinned', label: `تركيزي: ${stage.pinnedTile.name}`, icon: Pin, active: stage.mode === 'pinned', select: () => stage.showView('pinned') })
  }
  // Keep "عرض المشاركين" available whenever any stage content (board, screen share, or pin) is active,
  // so switching to Participants never hides the bar or makes the open Whiteboard/Screen disappear.
  if (boardOpen || stage.screens.length > 0 || stage.roomPinTile || stage.pinnedTile) {
    choices.push({ key: 'grid', label: 'عرض المشاركين', icon: LayoutGrid, active: stage.mode === 'grid', select: () => stage.showView('grid') })
  }
  return choices
}

/** Shown only when there is a real choice: shares, the board, a pin or my own focus. */
export default function RoomViewSwitch({ stage, boardOpen }: { stage: RoomStageState; boardOpen: boolean }) {
  const choices = stageChoices(stage, boardOpen)
  if (choices.length < 2) return null
  return (
    <div className="room-view-switch is-multi" role="tablist" aria-label="عرض المحتوى">
      <span className="room-view-switch-badge" aria-hidden="true">
        مفتوح ({choices.length})
      </span>
      {choices.map(({ key, label, icon: Icon, active, select }) => (
        <button key={key} type="button" role="tab" aria-selected={active} className={active ? 'active' : 'has-other'} onClick={select}>
          {!active && (key === 'board' || key.startsWith('screen-')) && <span className="room-view-live-dot" aria-hidden="true" />}
          <Icon size={15} /> <span>{label}</span>
        </button>
      ))}
    </div>
  )
}
