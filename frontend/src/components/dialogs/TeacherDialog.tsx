import Modal from '../common/Modal'
import Field from '../common/Field'
import { sanitizePhoneInput } from '../../lib/phone'
import type { Gender, TeacherStatus } from '../../domain/types'
import { genderLabels, teacherStatusLabels } from '../../domain/labels'
import ModalActions from '../common/ModalActions'
import type { DarApplicationContext } from '../../application/useDarApplication'
import { MIN_PASSWORD_LENGTH, passwordHint } from '../../lib/passwordRules'


type Props = { ctx: DarApplicationContext }

export default function TeacherDialog({ ctx }: Props) {
  const canReadFinance = ctx.has('finance.read')
  const canEditFinancials = canReadFinance && ctx.has('finance.edit')
  const canCreateAccount = !ctx.editingTeacher && ctx.has('users.manage')
  return <Modal title={ctx.editingTeacher?'تعديل بيانات المعلمة':'إضافة معلمة'} subtitle="تعيين الحلقات يتم من شاشة الحلقة، وتُدار بيانات الأجر بصلاحية المالية." close={()=>!ctx.saving&&ctx.setTeacherModal(false)}>
    <form onSubmit={ctx.saveTeacher}>
      <div className="form-grid">
        <Field label="اسم المعلمة *" wide><input required maxLength={180} value={ctx.teacherForm.fullName} onChange={e=>ctx.setTeacherForm(f=>({...f,fullName:e.target.value}))}/></Field>
        <Field label="كود المعلمة"><input maxLength={40} value={ctx.teacherForm.teacherCode} onChange={e=>ctx.setTeacherForm(f=>({...f,teacherCode:e.target.value}))} placeholder="يتولد تلقائيًا"/></Field>
        <Field label="الجنس"><select value={ctx.teacherForm.gender} onChange={e=>ctx.setTeacherForm(f=>({...f,gender:e.target.value as '' | Gender}))}><option value="">غير محدد</option>{Object.entries(genderLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="رقم الهاتف"><input type="tel" inputMode="tel" autoComplete="tel" dir="ltr" maxLength={40} value={ctx.teacherForm.phone} onChange={e=>ctx.setTeacherForm(f=>({...f,phone:sanitizePhoneInput(e.target.value)}))}/></Field>
        {canEditFinancials ? <Field label="أجر الساعة بالجنيه *"><input type="number" min="0" step="0.01" required value={ctx.teacherForm.hourlyRate} onChange={e=>ctx.setTeacherForm(f=>({...f,hourlyRate:e.target.value}))}/></Field> : canReadFinance ? <Field label="أجر الساعة بالجنيه"><input disabled value={ctx.teacherForm.hourlyRate || 'غير محدد'} /><small>التعديل يحتاج صلاحية تعديل البيانات المالية.</small></Field> : <p className="muted-text wide">بيانات أجر المعلمة محجوبة. عند إنشاء المعلمة سيظل الأجر الابتدائي صفرًا حتى يسجله حساب لديه صلاحية المالية.</p>}
        <Field label="الحالة"><select value={ctx.teacherForm.status} onChange={e=>ctx.setTeacherForm(f=>({...f,status:e.target.value as TeacherStatus}))}>{Object.entries(teacherStatusLabels).map(([k,v])=><option key={k} value={k}>{String(v)}</option>)}</select></Field>
        {canCreateAccount && <>
          <Field label="اسم المستخدم (حساب المعلمة)"><input minLength={3} maxLength={100} autoComplete="off" value={ctx.teacherForm.username ?? ''} onChange={e=>ctx.setTeacherForm(f=>({...f,username:e.target.value}))} placeholder="اختياري — يُنشئ حسابًا مربوطًا بالمعلمة"/></Field>
          <Field label={`كلمة المرور (${passwordHint()})`}><input type="password" minLength={MIN_PASSWORD_LENGTH} maxLength={200} autoComplete="new-password" required={Boolean(ctx.teacherForm.username?.trim())} value={ctx.teacherForm.password ?? ''} onChange={e=>ctx.setTeacherForm(f=>({...f,password:e.target.value}))}/></Field>
        </>}
        <Field label="ملاحظات" wide><textarea rows={3} value={ctx.teacherForm.notes} onChange={e=>ctx.setTeacherForm(f=>({...f,notes:e.target.value}))}/></Field>
      </div>
      <ModalActions saving={ctx.saving} onCancel={()=>ctx.setTeacherModal(false)} saveLabel={ctx.editingTeacher?'حفظ التعديلات':'حفظ المعلمة'}/>
    </form>
  </Modal>
}