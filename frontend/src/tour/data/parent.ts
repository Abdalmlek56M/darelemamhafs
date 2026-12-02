import type { TourDefinition } from '../tourTypes'

/** Placeholder: the parent screen is not built yet. Nothing mounts this. */
export const parentTour: TourDefinition = {
  id: 'parent',
  version: 1,
  placeholder: true,
  steps: [
    { id: 'welcome', title: 'أهلًا بكم في دار الإمام حفص', text: 'هنا هتتابعوا مستوى أبنائكم وحضورهم. هنضيف خطوات الجولة لما الصفحة تجهز.' },
    { id: 'end', title: 'جاهزين', text: 'تقدروا ترجعوا للجولة من زر الجولة التعريفية.' },
  ],
}
