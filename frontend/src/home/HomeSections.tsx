import { ChevronDown } from 'lucide-react'
import { FAQ, PORTALS, PROGRAMS, STEPS } from './homeContent'

export function PortalsSection() {
  return <section className="home-portals" id="portals" aria-labelledby="home-portals-title">
    <div className="home-section-head"><h2 id="home-portals-title">ادخل بوابتك</h2><p>اختر ما يناسبك، وصفحة الدخول موحّدة وتوجّهك تلقائيًا.</p></div>
    <ul className="home-portal-grid">
      {PORTALS.map(({ id, title, text, href, Icon }) => (
        <li key={id}><a href={href} className="home-portal-card" data-portal={id}>
          <span aria-hidden="true"><Icon size={24} /></span>
          <strong>{title}</strong><p>{text}</p>
          <em>دخول ←</em>
        </a></li>
      ))}
    </ul>
  </section>
}

export function ProgramsSection() {
  return <section className="home-about" id="about" aria-labelledby="home-about-title">
    <div className="home-section-head"><h2 id="home-about-title">عن الدار وبرامجها</h2></div>
    <ul className="home-features">
      {PROGRAMS.map(({ Icon, title, text }) => (
        <li key={title}><span aria-hidden="true"><Icon size={20} /></span><strong>{title}</strong><p>{text}</p></li>
      ))}
    </ul>
  </section>
}

export function StepsSection({ contactUrl }: { contactUrl: string | null }) {
  return <section className="home-steps" id="start" aria-labelledby="home-steps-title">
    <div className="home-section-head"><h2 id="home-steps-title">إزاي تبدأ؟</h2></div>
    <ol>{STEPS.map((step, i) => <li key={step.title}><b aria-hidden="true">{i + 1}</b><div><strong>{step.title}</strong><p>{step.text}</p></div></li>)}</ol>
    {contactUrl && <a className="home-primary home-steps-cta" href={contactUrl} target="_blank" rel="noopener noreferrer">ابدأ بالتواصل معنا</a>}
  </section>
}

export function FaqSection() {
  return <section className="home-faq" id="faq" aria-labelledby="home-faq-title">
    <div className="home-section-head"><h2 id="home-faq-title">أسئلة شائعة</h2></div>
    <div>{FAQ.map(({ q, a }) => <details key={q}><summary>{q}<ChevronDown size={18} aria-hidden="true" /></summary><p>{a}</p></details>)}</div>
  </section>
}
