import type { TourDefinition } from '../tourTypes'

/** The meeting room. Never opens by itself (a class may be running). Buttons that exist on one screen size only are optional. */
export const roomTour: TourDefinition = {
  id: 'room',
  version: 1,
  steps: [
    { id: 'welcome', title: 'أهلًا بك في غرفة الحلقة', text: 'تعريف سريع بالأزرار. تقدر تتخطاه في أي وقت.' },
    { id: 'mic', title: 'الميكروفون', text: 'افتح الميكروفون وانت بتتكلم، واقفله لما تخلص. ممكن المعلمة تكون مانعة الصوت عن الكل.', target: 'room.mic' },
    { id: 'camera', title: 'الكاميرا', text: 'تشغيل أو إيقاف الكاميرا.', target: 'room.camera' },
    { id: 'hand', title: 'رفع اليد', text: 'لو عايز تتكلم أو تسأل، ارفع إيدك والمعلمة تسمح لك.', target: 'room.hand' },
    { id: 'chat', title: 'المحادثة', text: 'اكتب هنا رسالة يشوفها الجميع. الرقم معناه رسائل لسه ما اتقراتش.', target: 'room.chat' },
    { id: 'people', title: 'المشاركون', text: 'مين موجود في الغرفة دلوقتي.', target: 'room.people', optional: true },
    { id: 'more', title: 'المزيد', text: 'هنا نسخ رابط الدعوة، وردود الفعل، ومشاركة الشاشة، وإعدادات المعلمة.', target: 'room.more' },
    { id: 'leave', title: 'المغادرة', text: 'تقدر تخرج وترجع لنفس الرابط تاني. الغرفة ما بتتقفلش بخروجك.', target: 'room.leave' },
    { id: 'end', title: 'إنهاء للجميع', text: 'للمعلمة فقط: بيقفل الغرفة على الكل.', target: 'room.end', optional: true },
  ],
}
