import { AnimatePresence } from 'framer-motion'
import ToastView from '../common/ToastView'
import type { DarApplicationContext } from '../../application/useDarApplication'
import StudentDialog from './StudentDialog'
import TeacherDialog from './TeacherDialog'
import TeacherHistoryDialog from './TeacherHistoryDialog'
import CircleDialog from './CircleDialog'
import EnrollmentDialog from './EnrollmentDialog'
import ChargeDialog from './ChargeDialog'
import PaymentDialog from './PaymentDialog'
import UserDialog from './UserDialog'
import StudentHistoryDialog from './StudentHistoryDialog'
import CircleDetailsDialog from './CircleDetailsDialog'
import SavedReportDialog from './SavedReportDialog'
import EndEnrollmentDialog from './EndEnrollmentDialog'
import VoidDialog from './VoidDialog'
import ConfirmSheetHost from '../common/ConfirmSheet'

type Props = { ctx: DarApplicationContext }

export default function ApplicationDialogs({ ctx }: Props) {
  return <>
    <AnimatePresence>
      {ctx.studentModal && <StudentDialog key="student" ctx={ctx} />}
      {ctx.teacherModal && <TeacherDialog key="teacher" ctx={ctx} />}
      {ctx.circleModal && <CircleDialog key="circle" ctx={ctx} />}
      {ctx.enrollmentModal && <EnrollmentDialog key="enrollment" ctx={ctx} />}
      {ctx.endingEnrollment && <EndEnrollmentDialog key="end-enrollment" ctx={ctx} />}
      {ctx.chargeModal && <ChargeDialog key="charge" ctx={ctx} />}
      {ctx.paymentModal && <PaymentDialog key="payment" ctx={ctx} />}
      {ctx.voidTarget && <VoidDialog key="void" ctx={ctx} level={ctx.history ? 1 : 0} />}
      {ctx.userModal && <UserDialog key="user" ctx={ctx} />}
      {(ctx.history !== null || (ctx.historyLoading && ctx.selectedStudentPreview !== null)) && <StudentHistoryDialog key="student-history" ctx={ctx} />}
      {ctx.selectedTeacherDetails !== null && <TeacherHistoryDialog key="teacher-history" ctx={ctx} />}
      {ctx.selectedCircle && <CircleDetailsDialog key="circle-details" ctx={ctx} />}
      {ctx.reportView && <SavedReportDialog key="saved-report" ctx={ctx} />}
    </AnimatePresence>
    <ConfirmSheetHost />
    <ToastView toast={ctx.toast} clear={() => ctx.setToast(null)} />
  </>
}