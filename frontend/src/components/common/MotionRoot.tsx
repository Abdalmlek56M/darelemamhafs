import type { ReactNode } from 'react'
import { LazyMotion, domAnimation } from 'framer-motion'

/**
 * One animation feature set (enter/exit/hover) for the whole app. Components use `m as motion`
 * instead of the full `motion`, which saves most of the animation library in the bundle (10.3).
 * Put it at the root of every route that renders animated components.
 */
export default function MotionRoot({ children }: { children: ReactNode }) {
  return <LazyMotion features={domAnimation}>{children}</LazyMotion>
}
