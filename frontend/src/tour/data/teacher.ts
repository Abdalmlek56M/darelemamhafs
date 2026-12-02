import type { TourDefinition } from '../tourTypes'

/** Teacher portal (feminine, like the rest of the portal). */
export const teacherTour: TourDefinition = {
  id: 'teacher',
  version: 1,
  steps: [
    { id: 'welcome', title: 'أهلًا بكِ في بوابة المعلمة', text: 'جولة قصيرة في خطوات بسيطة. تقدري تتخطيها في أي وقت.' },
    { id: 'today', title: 'اليوم', text: 'حلقاتك النهاردة، ومن هنا تبدئي الحلقة وتسجلي الحضور.', target: 'teacher.nav.home', optional: true },
    { id: 'current', title: 'الحلقة الحالية', text: 'الحلقة اللي وقتها دلوقتي بتظهر هنا، وفيها زر البدء أو إكمال الحضور.', target: 'teacher.home.current', optional: true },
    { id: 'notifications', title: 'التنبيهات', text: 'أي رسالة أو تنبيه من الإدارة بيوصلك هنا، والرقم الأحمر معناه فيه جديد.', target: 'teacher.nav.notifications' },
    { id: 'requests', title: 'الطلبات', text: 'لو عايزة تطلبي تعديل في حضور أو موعد، ابعتي الطلب من هنا.', target: 'teacher.nav.requests', optional: true },
    { id: 'account', title: 'حسابي', text: 'بياناتك وتغيير كلمة المرور وتسجيل الخروج.', target: 'teacher.nav.account' },
    { id: 'help', title: 'الجولة متاحة دايمًا', text: 'لو عايزة تشوفيها تاني، اضغطي على زر الجولة التعريفية.', target: 'tour.help', optional: true },
  ],
}
