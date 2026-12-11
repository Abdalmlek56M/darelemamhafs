import { BookOpen, CalendarCheck, GraduationCap, HeartHandshake, Smartphone, Users, UserRound, ShieldCheck, type LucideIcon } from 'lucide-react'

/** Home page copy. Only general facts about how the platform works: no fees, times or promises the administration has not published. */
export type Portal = { id: string; title: string; text: string; href: string; Icon: LucideIcon }

export const PORTALS: Portal[] = [
  { id: 'student', title: 'بوابة الطالب', text: 'للطلاب من كل الأعمار: حلقاتك ومواعيدك والدخول للحلقة المباشرة.', href: '/login?portal=student', Icon: GraduationCap },
  { id: 'guardian', title: 'بوابة ولي الأمر', text: 'تابع أبناءك: الحضور والمواعيد والإشعارات في مكان واحد.', href: '/login?portal=guardian', Icon: HeartHandshake },
  { id: 'teacher', title: 'بوابة المعلمة', text: 'حلقات اليوم وتسجيل الحضور والمستحقات من الموبايل.', href: '/login?portal=teacher', Icon: UserRound },
  { id: 'supervisor', title: 'بوابة المشرفة', text: 'متابعة الحلقات والغياب والمعلمات لحظة بلحظة.', href: '/login?portal=supervisor', Icon: ShieldCheck },
]

export const PROGRAMS = [
  { Icon: BookOpen, title: 'حفظ وتجويد ومراجعة', text: 'حلقات لتصحيح التلاوة وإتقان الأحكام وتثبيت الحفظ بالمراجعة المنتظمة.' },
  { Icon: Users, title: 'فردي وجماعي', text: 'اختر الحلقة الفردية لمتابعة أدق، أو الجماعية لجو من التنافس والتشجيع.' },
  { Icon: GraduationCap, title: 'للصغار والكبار', text: 'برامج للأطفال، وللكبار والمبتدئين الذين يبدؤون بلا ولي أمر.' },
  { Icon: CalendarCheck, title: 'جدول أسبوعي واضح', text: 'مواعيد ثابتة، وتنبيه قبل الحلقة، وتسجيل حضور يومي.' },
  { Icon: Smartphone, title: 'من الموبايل مباشرة', text: 'ثبّت التطبيق على جهازك وادخل حلقتك بضغطة واحدة.' },
] as const

export const STEPS = [
  { title: 'تواصل مع الإدارة', text: 'عبر واتساب أو صفحاتنا، وعرّفنا بمستواك وعمرك.' },
  { title: 'نحدّد الحلقة المناسبة', text: 'مستوى ومعلمة ومواعيد تناسبك.' },
  { title: 'نفعّل حسابك', text: 'الإدارة تنشئ لك حسابًا، وتربط حساب ولي الأمر لو لزم.' },
  { title: 'ابدأ وتابع', text: 'ادخل بوابتك، شوف جدولك، وانضم لحلقتك.' },
] as const

export const FAQ = [
  { q: 'هل البوابة للأطفال فقط؟', a: 'لا. بوابة الطالب لكل المشتركين من أي عمر، وولي الأمر اختياري لمن لديه أبناء مسجلون.' },
  { q: 'إزاي أحصل على حساب؟', a: 'الحسابات بتنشئها إدارة الدار بعد التسجيل. تواصل معنا وهنرسل لك بيانات الدخول.' },
  { q: 'نسيت كلمة المرور، أعمل إيه؟', a: 'تواصل مع الإدارة وهتساعدك في استرجاع الدخول. لا نطلب كلمة المرور منك عبر المحادثة أبدًا.' },
  { q: 'أقدر أدخل الحلقة من الموبايل؟', a: 'أيوه. افتح الموقع من متصفح الموبايل وثبّته من رسالة «تثبيت» أو من قائمة المتصفح، وهيفتح زي أي تطبيق.' },
  { q: 'مين يشوف بيانات الطالب؟', a: 'الطالب وولي أمره المربوط بحسابه، والمعلمة والمشرفة والإدارة في نطاق عملهم فقط.' },
] as const
