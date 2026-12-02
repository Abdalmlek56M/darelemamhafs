import type { TourDefinition } from '../tourTypes'

/** Supervisor workspace (feminine). The desktop side menu and the phone bottom bar carry different hooks for the same pages. */
export const supervisorTour: TourDefinition = {
  id: 'supervisor',
  version: 1,
  steps: [
    { id: 'welcome', title: 'أهلًا بكِ في مساحة الإشراف', text: 'جولة قصيرة تعرّفك على الأماكن المهمة. تقدري تتخطيها في أي وقت.' },
    { id: 'overview', title: 'الرئيسية', text: 'ملخص اليوم: الغياب والمتأخرات وأهم الحاجات اللي محتاجة متابعة.', target: ['supervisor.nav.overview', 'supervisor.bottomnav.overview'], optional: true },
    { id: 'attendance', title: 'الحضور', text: 'حضور المعلمات والحلقات اليوم.', target: ['supervisor.nav.attendance', 'supervisor.bottomnav.attendance'], optional: true },
    { id: 'requests', title: 'الطلبات', text: 'طلبات المعلمات بتستنى ردك هنا: قبول أو رفض.', target: ['supervisor.nav.requests', 'supervisor.bottomnav.requests'], optional: true },
    { id: 'students', title: 'الطالبات', text: 'متابعة الطالبات وكتابة الملاحظات والتواصل مع أولياء الأمور.', target: ['supervisor.nav.students', 'supervisor.bottomnav.students'], optional: true },
    { id: 'more', title: 'المزيد', text: 'باقي الأقسام والتنبيهات وحسابي هنا.', target: 'supervisor.bottomnav.more', optional: true },
    { id: 'notifications', title: 'التنبيهات', text: 'الإشعارات الجديدة بتظهر هنا برقم أحمر.', target: 'supervisor.topbar.notifications', optional: true },
    { id: 'help', title: 'الجولة متاحة دايمًا', text: 'لو عايزة تشوفيها تاني، اضغطي على زر الجولة التعريفية.', target: 'tour.help', optional: true },
  ],
}
