import { BookOpen, CalendarCheck, GraduationCap, HeartHandshake, Smartphone, Users, UserRound, ShieldCheck, ClipboardCheck, Repeat, Mic, LineChart, type LucideIcon } from 'lucide-react'
import { t, type MessageKey } from '../i18n'

/** Home page content. Text comes from the i18n catalog; only general facts about the platform (no fees, times, counts or promises the administration has not published). */
export type Portal = { id: string; title: string; text: string; href: string; Icon: LucideIcon }
type Entry = { Icon: LucideIcon; title: string; text: string }

const entries = (prefix: string, icons: LucideIcon[]): Entry[] => icons.map((Icon, i) => ({ Icon, title: t(`${prefix}.${i + 1}.title` as MessageKey), text: t(`${prefix}.${i + 1}.text` as MessageKey) }))

export const portals = (): Portal[] => ([
  ['student', GraduationCap], ['guardian', HeartHandshake], ['teacher', UserRound], ['supervisor', ShieldCheck],
] as const).map(([id, Icon]) => ({ id, Icon, href: `/login?portal=${id}`, title: t(`home.portals.${id}.title` as MessageKey), text: t(`home.portals.${id}.text` as MessageKey) }))

export const trust = () => entries('home.trust', [ClipboardCheck, Users, GraduationCap, Smartphone])
export const method = () => entries('home.method', [Mic, BookOpen, Repeat, LineChart])
export const programs = () => entries('home.programs', [BookOpen, Users, GraduationCap, CalendarCheck, Smartphone])
export const levels = () => entries('home.levels', [BookOpen, Repeat, ShieldCheck])
export const steps = () => [1, 2, 3, 4].map((n) => ({ title: t(`home.start.${n}.title` as MessageKey), text: t(`home.start.${n}.text` as MessageKey) }))

/** Numbers the owner has approved for publication. Empty until then: the section shows a "coming soon" line instead of invented figures. */
export const APPROVED_STATS: { value: string; label: string }[] = []

export const faqItems = () => [1, 2, 3, 4, 5].map((n) => ({
  q: t(`home.faq.${n}.q` as MessageKey),
  a: t(`home.faq.${n}.a` as MessageKey),
}))

export const FAQ = [
  { q: 'هل البوابة للأطفال فقط؟', a: 'لا. بوابة الطالب لكل المشتركين من أي عمر، وولي الأمر اختياري لمن لديه أبناء مسجلون.' },
  { q: 'إزاي أحصل على حساب؟', a: 'الحسابات بتنشئها إدارة الدار بعد التسجيل. تواصل معنا وهنرسل لك بيانات الدخول.' },
  { q: 'نسيت كلمة المرور، أعمل إيه؟', a: 'تواصل مع الإدارة وهتساعدك في استرجاع الدخول. لا نطلب كلمة المرور منك عبر المحادثة أبدًا.' },
  { q: 'أقدر أدخل الحلقة من الموبايل؟', a: 'أيوه. افتح الموقع من متصفح الموبايل وثبّته من رسالة «تثبيت» أو من قائمة المتصفح، وهيفتح زي أي تطبيق.' },
  { q: 'مين يشوف بيانات الطالب؟', a: 'الطالب وولي أمره المربوط بحسابه، والمعلم والمشرف والإدارة في نطاق عملهم فقط.' },
] as const
