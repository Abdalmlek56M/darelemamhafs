import { useEffect, useRef, useState } from 'react'
import { BookOpen, LogIn, Menu, MessageCircle, UserPlus, X } from 'lucide-react'
import SocialLinks from '../components/common/SocialLinks'
import ThemeToggle from '../components/common/ThemeToggle'
import LanguageToggle from '../components/common/LanguageToggle'
import { useLocale } from '../i18n'
import HomeLiveNow from './HomeLiveNow'
import { AboutSection, EnrolBand, FaqSection, LevelsSection, PortalsSection, ProgramsSection, StatsSection, StepsSection, TrustStrip } from './HomeSections'
import { APPROVED_STATS, portals } from './homeContent'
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
  const menuButton = useRef<HTMLButtonElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)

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
      <header onKeyDown={(event) => {
        if (menuOpen && event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus() }
      }} className={`home-nav${menuOpen ? ' is-open' : ''}`}>
        <a className="home-brand" href="/">
          <span className="home-logo">{branding.logoDataUrl ? <img src={branding.logoDataUrl} alt="" /> : <BookOpen size={22} />}</span>
          <span><strong>{branding.brandName}</strong><small>{t('login.brandTag')}</small></span>
        </a>
        <div className="home-nav-actions">
          <a className="home-login-link" href="/login"><LogIn size={15} aria-hidden="true" /> <span>{t('home.nav.login')}</span></a>
          <button
            ref={menuButton}
            aria-controls="home-navigation"
            type="button"
            className="home-menu-btn"
            aria-label={menuOpen ? tr('إغلاق القائمة', 'Close menu') : tr('فتح القائمة', 'Open menu')}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        <nav id="home-navigation" className="home-nav-links" aria-label={tr('القائمة الرئيسية', 'Main navigation')}>
          <a href="#about" onClick={() => setMenuOpen(false)}>{t('home.nav.about')}</a>
          <a href="#programs" onClick={() => setMenuOpen(false)}>{t('home.nav.programs')}</a>
          <a href="#levels" onClick={() => setMenuOpen(false)}>{t('home.nav.levels')}</a>
          <a href="#portals" onClick={() => setMenuOpen(false)}>{t('home.nav.portals')}</a>
          <a href="#start" onClick={() => setMenuOpen(false)}>{t('home.nav.start')}</a>
          <a href="#contact" onClick={() => setMenuOpen(false)}>{t('home.nav.contact')}</a>
          <div className="home-preferences"><LanguageToggle compact /><ThemeToggle /></div>
        </nav>
      </header>

      <main className="home-main">
        <section className="home-hero">
          <p className="home-verse" dir="rtl">{t('home.hero.verse')}</p>
          <h1>{branding.brandName}<em>{t('home.hero.subtitle')}</em></h1>
          <p>{t('home.hero.text')}</p>
          <div className="home-actions">
            <a className="home-primary" href="/login?mode=register"><UserPlus size={18} aria-hidden="true" /> {t('home.hero.cta')}</a>
            <a className="home-secondary" href="/login"><LogIn size={18} aria-hidden="true" /> {t('home.hero.ctaLogin')}</a>
          </div>
        </section>

        <TrustStrip />
        <AboutSection />
        <ProgramsSection />
        <LevelsSection />
        {APPROVED_STATS.length > 0 && <StatsSection />}
        <PortalsSection />
        <StepsSection contactUrl={enrol} />
        <EnrolBand contactUrl={enrol} />
        <HomeLiveNow />
        <FaqSection />
      </main>

      <footer className="home-footer" id="contact">
        <div className="home-footer-grid">
          <div>
            <strong>{branding.brandName}</strong>
            <p>{t('home.contact.text')}</p>
            {enrol && <a className="home-primary" href={enrol} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true" /> {t('home.contact.whatsapp')}</a>}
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
