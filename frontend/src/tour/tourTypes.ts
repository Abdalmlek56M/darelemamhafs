/** One step of a guided tour. `target` is a `data-tour` value (or several: the first one that is on screen wins). */
export type TourStep = {
  id: string
  title: string
  text: string
  /** No target = a centered card (welcome, goodbye). */
  target?: string | string[]
  /** An optional step is skipped silently when its element is not on screen (permission, phone or desktop only). */
  optional?: boolean
}

export type TourId = 'admin' | 'teacher' | 'supervisor' | 'student' | 'parent' | 'room'

export type TourDefinition = {
  id: TourId
  /** Raise it when the steps change a lot: people who finished an older version see the tour offered again. */
  version: number
  /** True while the real screen for this role does not exist yet: the data is ready, nothing mounts it. */
  placeholder?: boolean
  steps: TourStep[]
}

export type TourOutcome = 'done' | 'skipped'
