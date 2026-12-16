import { ChevronDown } from 'lucide-react'
import { useLocale } from '../i18n'
import { APPROVED_STATS, faqItems, levels, method, portals, programs, steps, trust } from './homeContent'

type CardsProps = { id: string; title: string; items: { Icon: React.ComponentType<{ size?: number }>; title: string; text: string }[]; note?: string; className?: string }

function Cards({ id, title, items, note, className = '' }: CardsProps) {
  return <section className={`home-cards ${className}`} id={id} aria-labelledby={`${id}-title`}>
    <div className="home-section-head"><h2 id={`${id}-title`}>{title}</h2>{note && <p>{note}</p>}</div>
    <ul className="home-feature-grid">
      {items.map(({ Icon, title: itemTitle, text }, i) => <li key={itemTitle}><span aria-hidden="true"><Icon size={22} /></span><strong>{itemTitle}</strong><p>{text}</p>{className.includes('is-numbered') && <b aria-hidden="true">{i + 1}</b>}</li>)}
    </ul>
  </section>
}

export const TrustStrip = () => {
  const { t } = useLocale()
  return <ul className="home-trust" aria-label={t('home.nav.about')}>{trust().map(({ Icon, title, text }) => <li key={title}><span aria-hidden="true"><Icon size={20} /></span><div><strong>{title}</strong><small>{text}</small></div></li>)}</ul>
}

export function AboutSection() {
  const { t } = useLocale()
  return <section className="home-about" id="about" aria-labelledby="about-title">
    <div className="home-section-head"><h2 id="about-title">{t('home.about.title')}</h2><p>{t('home.about.text')}</p></div>
    <Cards id="method" title={t('home.method.title')} items={method()} className="is-numbered is-inner" />
  </section>
}
export const ProgramsSection = () => { const { t } = useLocale(); return <Cards id="programs" title={t('home.programs.title')} items={programs()} /> }
export const LevelsSection = () => { const { t } = useLocale(); return <Cards id="levels" title={t('home.levels.title')} note={t('home.levels.note')} items={levels()} className="is-numbered" /> }

export function StatsSection() {
  const { t } = useLocale()
  return <section className="home-stats" aria-labelledby="stats-title">
    <h2 id="stats-title">{t('home.stats.title')}</h2>
    {APPROVED_STATS.length > 0
      ? <ul>{APPROVED_STATS.map((s) => <li key={s.label}><strong>{s.value}</strong><span>{s.label}</span></li>)}</ul>
      : <p className="home-placeholder">{t('home.stats.soon')}</p>}
  </section>
}

export function PortalsSection() {
  const { t } = useLocale()
  return <section className="home-portals" id="portals" aria-labelledby="home-portals-title">
    <div className="home-section-head"><h2 id="home-portals-title">{t('home.portals.title')}</h2><p>{t('home.portals.text')}</p></div>
    <ul className="home-portal-grid">
      {portals().map(({ id, title, text, href, Icon }) => (
        <li key={id}><a href={href} className="home-portal-card" data-portal={id}>
          <span aria-hidden="true"><Icon size={24} /></span>
          <strong>{title}</strong><p>{text}</p>
          <em>{t('home.portals.go')}</em>
        </a></li>
      ))}
    </ul>
  </section>
}

export function StepsSection({ contactUrl }: { contactUrl: string | null }) {
  const { t } = useLocale()
  return <section className="home-steps" id="start" aria-labelledby="home-steps-title">
    <div className="home-section-head"><h2 id="home-steps-title">{t('home.start.title')}</h2></div>
    <ol>{steps().map((step, i) => <li key={step.title}><b aria-hidden="true">{i + 1}</b><div><strong>{step.title}</strong><p>{step.text}</p></div></li>)}</ol>
    <div className="home-actions home-steps-cta">
      <a className="home-primary" href="/login?mode=register">{t('home.hero.cta')}</a>
      {contactUrl && <a className="home-secondary" href={contactUrl} target="_blank" rel="noopener noreferrer">{t('home.start.cta')}</a>}
    </div>
  </section>
}

export function EnrolBand({ contactUrl }: { contactUrl: string | null }) {
  const { t } = useLocale()
  return <section className="home-enrol" aria-labelledby="enrol-title">
    <div><h2 id="enrol-title">{t('home.enrol.title')}</h2><p>{t('home.enrol.text')}</p></div>
    <div className="home-actions">
      <a className="home-primary" href="/login?mode=register">{t('home.hero.cta')}</a>
      {contactUrl && <a className="home-secondary" href={contactUrl} target="_blank" rel="noopener noreferrer">{t('home.contact.whatsapp')}</a>}
    </div>
  </section>
}

export function SoonSection({ id, title, text }: { id: string; title: string; text: string }) {
  return <section className="home-soon" id={id} aria-labelledby={`${id}-title`}><h2 id={`${id}-title`}>{title}</h2><p className="home-placeholder">{text}</p></section>
}

export function FaqSection() {
  const { t } = useLocale()
  return <section className="home-faq" id="faq" aria-labelledby="home-faq-title">
    <div className="home-section-head"><h2 id="home-faq-title">{t('home.faq.title')}</h2></div>
    <div>{faqItems().map(({ q, a }) => <details key={q}><summary>{q}<ChevronDown size={18} aria-hidden="true" /></summary><p>{a}</p></details>)}</div>
  </section>
}
