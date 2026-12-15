import { Globe } from 'lucide-react'
import { useLocale } from '../../i18n'

/** Global AR / EN language switcher. Flips `lang`, `dir` (`rtl`/`ltr`), and re-renders every subscribed component immediately. */
export default function LanguageToggle({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const { isEn, toggleLocale, t } = useLocale()
  const nextShort = isEn ? 'عربي' : 'EN'
  const ariaLabel = t('common.switchLang')

  return (
    <button
      type="button"
      className={`dar-lang-toggle${compact ? ' is-compact' : ''} ${className}`.trim()}
      aria-label={ariaLabel}
      title={ariaLabel}
      onClick={() => toggleLocale()}
    >
      <Globe size={16} aria-hidden="true" />
      <span>{nextShort}</span>
    </button>
  )
}
