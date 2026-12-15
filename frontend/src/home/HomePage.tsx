import { useEffect, useState } from 'react'
import { BookOpen, LogIn, MessageCircle } from 'lucide-react'
import SocialLinks from '../components/common/SocialLinks'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
import HomeLiveNow from './HomeLiveNow'
import { AboutSection, EnrolBand, FaqSection, LevelsSection, PortalsSection, ProgramsSection, SoonSection, StatsSection, StepsSection, TrustStrip } from './HomeSections'
import { portals } from './homeContent'
import './home.css'
import './home-academy.css'

type Branding = {
  brandName: string
  logoDataUrl: string | null
  facebookUrl: string | null
  tiktokUrl: string | null
  whatsappUrl: string | null
}

const fallback: Branding = { brandName: 'دار الإمام حفص للقرآن والتجويد', logoDataUrl: null, facebookUrl: null, tiktokUrl: null, whatsappUrl: null }

export default function HomePage() {
  const { dir, t, tr } = useLocale()
  const [branding, setBranding] = useState<Branding>(fallback)

  useEffect(() => {
    document.title = tr(`${branding.brandName} — الرئيسية`, 'Dar Al-Imam Hafs — Quran & Tajweed Academy')
  }, [branding.brandName, tr])

  useEffect(() => {
    fetch('/api/branding', { credentials: 'include' })
      .then((response) => response.ok ? response.json() : fallback)
      .then((data) => setBranding({ ...fallback, ...data }))
      .catch(() => setBranding(fallback))
  }, [])

  const enrol = branding.whatsappUrl
  return (
    <div className="home-page" dir={dir}>
      <header className="home-nav">
        <a className="home-brand" href="/">
          <span className="home-logo">{branding.logoDataUrl ? <img src={branding.logoDataUrl} alt="" /> : <BookOpen size={24} />}</span>
          <span><strong>{branding.brandName}</strong><small>{t('login.brandTag')}</small></span>
        </a>
        <nav aria-label={t('home.nav.about')}>
          <a href="#about">{t('home.nav.about')}</a>
          <a href="#programs">{t('home.nav.programs')}</a>
          <a href="#levels">{t('home.nav.levels')}</a>
          <a href="#portals">{t('home.nav.portals')}</a>
          <a href="#start">{t('home.nav.start')}</a>
          <a href="#contact">{t('home.nav.contact')}</a>
          <a className="home-login-link" href="/login"><LogIn size={15} aria-hidden="true" /> {t('home.nav.login')}</a>
          <LanguageToggle />
          <ThemeToggle />
        </nav>
      </header>

      <main className="home-main">
        <section className="home-hero">
          <p className="home-verse" dir="rtl">{t('home.hero.verse')}</p>
          <h1>{branding.brandName}<em>{t('home.hero.subtitle')}</em></h1>
          <p>{t('home.hero.text')}</p>
          <div className="home-actions">
            {enrol
              ? <a className="home-primary" href={enrol} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true" /> {t('home.hero.cta')}</a>
              : <a className="home-primary" href="#start">{t('home.hero.cta')}</a>}
            <a className="home-secondary" href="/login"><LogIn size={18} aria-hidden="true" /> {t('home.hero.ctaLogin')}</a>
          </div>
        </section>

        <TrustStrip />
        <AboutSection />
        <ProgramsSection />
        <LevelsSection />
        <StatsSection />
        <PortalsSection />
        <StepsSection contactUrl={enrol} />
        <EnrolBand contactUrl={enrol} />
        <HomeLiveNow />
        <section className="home-two-soon">
          <SoonSection id="voices" title={t('home.voices.title')} text={t('home.voices.soon')} />
          <SoonSection id="gallery" title={t('home.gallery.title')} text={t('home.gallery.soon')} />
        </section>
        <FaqSection />
      </main>

      <footer className="home-footer" id="contact">
        <div className="home-footer-grid">
          <div>
            <strong>{branding.brandName}</strong>
            <p>{t('home.contact.text')}</p>
            {enrol ? <a className="home-primary" href={enrol} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true" /> {t('home.contact.whatsapp')}</a> : <p className="home-placeholder">{t('home.contact.noChannel')}</p>}
            <SocialLinks branding={branding} />
          </div>
          <nav aria-label={t('home.footer.links')}>
            <strong>{t('home.footer.links')}</strong>
            <a href="#about">{t('home.nav.about')}</a><a href="#programs">{t('home.nav.programs')}</a><a href="#levels">{t('home.nav.levels')}</a><a href="#start">{t('home.nav.start')}</a><a href="#faq">{t('home.faq.title')}</a>
          </nav>
          <nav aria-label={t('home.footer.portals')}>
            <strong>{t('home.footer.portals')}</strong>
            {portals().map((p) => <a key={p.id} href={p.href}>{p.title}</a>)}
            <a href="/login">{t('home.nav.login')}</a>
          </nav>
        </div>
        <span className="home-rights">{t('home.footer.rights', { brand: branding.brandName })}</span>
      </footer>
    </div>
  )
}
