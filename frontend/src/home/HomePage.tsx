import { useEffect, useState } from 'react'
import { BookOpen, CalendarCheck, GraduationCap, LogIn, Users } from 'lucide-react'
import SocialLinks from '../components/common/SocialLinks'
import HomeLiveNow from './HomeLiveNow'
import './home.css'

type Branding = {
  brandName: string
  logoDataUrl: string | null
  facebookUrl: string | null
  tiktokUrl: string | null
  whatsappUrl: string | null
}

const fallback: Branding = { brandName: 'دار الإمام حفص للقرآن والتجويد', logoDataUrl: null, facebookUrl: null, tiktokUrl: null, whatsappUrl: null }

const FEATURES = [
  { Icon: Users, title: 'حلقات فردية وجماعية', text: 'برامج للأطفال والكبار وفق جدول أسبوعي واضح.' },
  { Icon: CalendarCheck, title: 'متابعة يومية', text: 'تسجيل حضور الحلقات وتوثيق التقدم باستمرار.' },
  { Icon: GraduationCap, title: 'دخول موحد', text: 'صفحة دخول واحدة توجّه كل مستخدم إلى بوابته.' },
]

export default function HomePage() {
  const [branding, setBranding] = useState<Branding>(fallback)

  useEffect(() => {
    fetch('/api/branding', { credentials: 'include' })
      .then((response) => response.ok ? response.json() : fallback)
      .then((data) => setBranding({ ...fallback, ...data }))
      .catch(() => setBranding(fallback))
  }, [])

  return (
    <div className="home-page" dir="rtl">
      <header className="home-nav">
        <a className="home-brand" href="/">
          <span className="home-logo">{branding.logoDataUrl ? <img src={branding.logoDataUrl} alt="" /> : <BookOpen size={24} />}</span>
          <span><strong>{branding.brandName}</strong><small>دار تحفيظ القرآن الكريم</small></span>
        </a>
        <nav aria-label="التنقل الرئيسي">
          <a href="#live">مباشر الآن</a>
          <a href="#about">عن الدار</a>
          <a className="home-login-link" href="/login"><LogIn size={15} aria-hidden="true" /> تسجيل الدخول</a>
        </nav>
      </header>

      <main className="home-main">
        <section className="home-hero">
          <p className="home-verse">﴿ وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا ﴾</p>
          <h1>{branding.brandName}<em>لتعليم القرآن الكريم والتجويد</em></h1>
          <p>بيئة تعليمية منظمة تجمع حلقات التحفيظ الفردية والجماعية، ومتابعة الحضور والالتزام اليومي للطلاب والمعلمات والمشرفات.</p>
          <div className="home-actions">
            <a className="home-primary" href="/login"><LogIn size={18} aria-hidden="true" /> تسجيل الدخول</a>
            <a className="home-secondary" href="#live">الحلقات المباشرة</a>
          </div>
        </section>

        <HomeLiveNow />

        <section className="home-about" id="about" aria-labelledby="home-about-title">
          <div className="home-section-head"><h2 id="home-about-title">عن الدار</h2></div>
          <ul className="home-features">
            {FEATURES.map(({ Icon, title, text }) => (
              <li key={title}>
                <span aria-hidden="true"><Icon size={20} /></span>
                <strong>{title}</strong>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="home-footer">
        <SocialLinks branding={branding} />
        <span>© 2026 {branding.brandName} — جميع الحقوق محفوظة</span>
      </footer>
    </div>
  )
}
