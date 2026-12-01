import TeacherAppView from './TeacherAppView'
import { useTeacherAppState } from './useTeacherAppState'
import MotionRoot from '../components/common/MotionRoot'

type Props = { mode: 'teacher' | 'supervisor' }

export default function TeacherApp({ mode }: Props) {
  return <MotionRoot><TeacherAppView {...useTeacherAppState(mode)} /></MotionRoot>
}
