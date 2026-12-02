import type { TourDefinition } from '../tourTypes'

/** Placeholder: the student screen is not built yet (the member portal page still says "coming soon"). Nothing mounts this. */
export const studentTour: TourDefinition = {
  id: 'student',
  version: 1,
  placeholder: true,
  steps: [
    { id: 'welcome', title: 'أهلًا بكِ في دار الإمام حفص', text: 'هنا هتلاقي حلقاتك ومواعيدك. هنضيف خطوات الجولة لما الصفحة تجهز.' },
    { id: 'end', title: 'جاهزة', text: 'تقدري ترجعي للجولة من زر الجولة التعريفية.' },
  ],
}
