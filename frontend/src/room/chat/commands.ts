/**
 * The "/" commands of the chat. Adding one here (and on the server) is enough: the input
 * does not know any of them.
 */
export type ChatCommand = {
  name: string
  description: string
  hostOnly: boolean
  /** Asked before running something that affects everyone. */
  confirm?: { title: string; message: string; label: string }
}

export const CHAT_COMMANDS: ChatCommand[] = [
  {
    name: 'clear',
    description: 'مسح المحادثة عند الجميع',
    hostOnly: true,
    confirm: { title: 'مسح المحادثة؟', message: 'ستُمسح كل الرسائل عند جميع الموجودين.', label: 'تأكيد المسح' },
  },
  { name: 'lock-chat', description: 'إغلاق المحادثة (قراءة فقط للمشاركين)', hostOnly: true },
  { name: 'unlock-chat', description: 'فتح المحادثة للمشاركين', hostOnly: true },
]

export const availableCommands = (isHost: boolean, commands = CHAT_COMMANDS) =>
  commands.filter((command) => isHost || !command.hostOnly)

/** The commands to offer while the user is typing "/...". */
export function matchingCommands(text: string, isHost: boolean, commands = CHAT_COMMANDS): ChatCommand[] {
  if (!/^\/[a-z-]*$/i.test(text)) return []
  const typed = text.slice(1).toLowerCase()
  return availableCommands(isHost, commands).filter((command) => command.name.startsWith(typed))
}

export const findCommand = (text: string, isHost: boolean, commands = CHAT_COMMANDS) =>
  availableCommands(isHost, commands).find((command) => `/${command.name}` === text.trim().toLowerCase()) ?? null
