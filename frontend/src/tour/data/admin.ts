import type { TourDefinition } from '../tourTypes'

/** Admin screen. Items the account may not have (permissions) or that exist on one screen size only are optional. */
export const adminTour: TourDefinition = {
  id: 'admin',
  version: 1,
  steps: [
    { id: 'welcome', title: 'أهلًا بك في لوحة الإدارة', text: 'جولة قصيرة تعرّفك على أهم الأماكن. تقدر تتخطاها في أي وقت وترجع لها من زر الجولة.' },
    { id: 'home', title: 'الرئيسية', text: 'هنا أرقام اليوم وأهم الحاجات اللي محتاجة متابعة.', target: ['admin.nav.dashboard', 'admin.bottomnav.dashboard'], optional: true },
    { id: 'schedule', title: 'الحضور والمواعيد', text: 'مواعيد الحلقات، وتسجيل حضور المعلمات ومتابعته.', target: ['admin.nav.schedule', 'admin.bottomnav.schedule'], optional: true },
    { id: 'students', title: 'الطلاب', text: 'تسجيل الطلاب الجدد ومتابعة بياناتهم وحلقاتهم.', target: ['admin.nav.students', 'admin.bottomnav.students'], optional: true },
    { id: 'payments', title: 'التحصيل', text: 'الاشتراكات اللي اتدفعت واللي لسه مستحقة، والمصروفات.', target: ['admin.nav.payments', 'admin.bottomnav.payments'], optional: true },
    { id: 'more', title: 'المزيد', text: 'باقي الصفحات هنا، وكمان تغيير كلمة المرور والمظهر وتسجيل الخروج.', target: 'admin.bottomnav.more', optional: true },
    { id: 'refresh', title: 'تحديث البيانات', text: 'لو حسيت إن الأرقام قديمة، اضغط هنا وهتتحدث كل القوائم.', target: 'admin.topbar.refresh' },
    { id: 'help', title: 'الجولة متاحة دايمًا', text: 'أي وقت تحب تشوف الجولة تاني، اضغط على زر الجولة التعريفية.', target: 'tour.help' },
  ],
}
