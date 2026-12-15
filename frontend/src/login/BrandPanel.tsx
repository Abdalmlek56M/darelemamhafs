import { BookOpen, CalendarCheck, Smartphone, TrendingUp } from 'lucide-react'
import { useLocale } from '../i18n'
import TutorialVideoCard from './TutorialVideoCard'

/** Side brand panel on wide screens: who the Dar is and what the login opens. Hidden on phones. */
export default function BrandPanel({ brandName, logoDataUrl }: { brandName: string; logoDataUrl?: string | null }) {
  const { t } = useLocale()
  const points = [[CalendarCheck, 'login.points.1'], [TrendingUp, 'login.points.2'], [Smartphone, 'login.points.3']] as const
  return <aside className="login-brand" aria-hidden="false">
    <span className="login-brand-mark">{logoDataUrl ? <img src={logoDataUrl} alt="" /> : <BookOpen size={34} aria-hidden="true" />}</span>
    <p className="login-brand-verse" dir="rtl">﴿ وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا ﴾</p>
    <h2>{brandName}</h2>
    <p>{t('login.brandTag')}</p>
    <h3>{t('login.points.title')}</h3>
    <ul>{points.map(([Icon, key]) => <li key={key}><Icon size={18} aria-hidden="true" />{t(key)}</li>)}</ul>
    <TutorialVideoCard variant="card" />
    <a href="/">{t('login.backHome')}</a>
  </aside>
}
