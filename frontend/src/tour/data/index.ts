import type { TourDefinition, TourId } from '../tourTypes'
import { adminTour } from './admin'
import { parentTour } from './parent'
import { roomTour } from './room'
import { studentTour } from './student'
import { supervisorTour } from './supervisor'
import { teacherTour } from './teacher'

export const tours: Record<TourId, TourDefinition> = {
  admin: adminTour,
  teacher: teacherTour,
  supervisor: supervisorTour,
  student: studentTour,
  parent: parentTour,
  room: roomTour,
}

export { adminTour, parentTour, roomTour, studentTour, supervisorTour, teacherTour }
