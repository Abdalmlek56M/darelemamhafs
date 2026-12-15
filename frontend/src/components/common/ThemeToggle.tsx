import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useLocale } from '../../i18n'

const KEY = 'dar-theme'

function readTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light'
  const current = document.documentElement.dataset.theme
  if (current === 'dark' || current === 'light') return current
  try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light' } catch { return 'light' }
}

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const { t } = useLocale()
  const [theme, setTheme] = useState<'light' | 'dark'>(readTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem(KEY, theme) } catch { /* private mode */ }
  }, [theme])

  const next = theme === 'dark' ? 'light' : 'dark'
  const label = theme === 'dark' ? t('common.themeLight') : t('common.themeDark')

  const toggle = () => {
    document.documentElement.dataset.theme = next
    try { localStorage.setItem(KEY, next) } catch { /* private mode */ }
    setTheme(next)
  }

  return (
    <button
      type="button"
      className={`dar-theme-toggle ${className}`.trim()}
      aria-label={label}
      title={label}
      aria-pressed={theme === 'dark'}
      onClick={toggle}
    >
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}
