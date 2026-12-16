import { Bot } from 'lucide-react'
import { useLocale } from '../../i18n'

export default function AssistantButton() {
  const { tr } = useLocale()
  const label = tr('اسأل مساعد الدار', 'Ask Dar Assistant')
  return <button className="icon-button assistant-trigger" type="button" data-member-assistant=""
    aria-label={label} title={label} onClick={() => window.dispatchEvent(new Event('dar:assistant-open'))}>
    <Bot size={19} aria-hidden="true" />
  </button>
}
