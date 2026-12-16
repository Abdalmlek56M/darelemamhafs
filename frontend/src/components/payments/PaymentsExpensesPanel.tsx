import { Pencil, Plus, Trash2, Wallet } from 'lucide-react'
import Empty from '../common/EmptyState'
import Field from '../common/Field'
import LoadState from '../common/LoadState'
import ResponsiveTable, { type ResponsiveColumn } from '../common/ResponsiveTable'
import { formatDate, money } from '../../lib/formatters'
import type { OperatingExpense } from '../../domain/types'
import type { DarApplicationContext } from '../../application/useDarApplication'

export default function PaymentsExpensesPanel({ ctx }: { ctx: DarApplicationContext }) {
  const canReadFinance = ctx.has('finance.read')
  const expenseColumns: ResponsiveColumn<OperatingExpense>[] = [
    { key: 'date', header: 'التاريخ', render: (expense) => formatDate(expense.expenseDate) },
    { key: 'category', header: 'التصنيف', render: (expense) => expense.category },
    { key: 'description', header: 'الوصف', primary: true, render: (expense) => <strong>{expense.description}</strong> },
    { key: 'circle', header: 'الحلقة', render: (expense) => expense.circleName || 'مصروف عام' },
    { key: 'amount', header: 'المبلغ', render: (expense) => <strong>{money(expense.amount)}</strong> },
    { key: 'note', header: 'ملاحظات', render: (expense) => expense.note || '—' },
  ]

  return <div className="panel glass operating-expenses-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">مصاريف الدار</span>
          <h3>المصروفات التشغيلية الأخرى</h3>
          <p className="muted-text">سجّل أي تكلفة غير الإعلانات، مثل الإنترنت أو الأدوات أو الطباعة. لا تسجل الحملة الإعلانية نفسها هنا مرة ثانية. هذه السجلات تخص نتيجة الشهر ولا تنشئ حركة نقدية تلقائيًا.</p>
        </div>
        <span className="step-number"><Wallet size={17}/></span>
      </div>
      {(ctx.has('finance.create') || (ctx.has('finance.edit') && Boolean(ctx.editingOperatingExpenseId))) && <form onSubmit={ctx.saveOperatingExpense} className="form-grid ad-expense-form">
        <Field label="تاريخ المصروف *"><input type="date" required value={ctx.operatingExpenseForm.expenseDate} onChange={(event) => ctx.setOperatingExpenseForm((form) => ({ ...form, expenseDate: event.target.value }))}/></Field>
        <Field label="التصنيف *"><input required maxLength={100} value={ctx.operatingExpenseForm.category} onChange={(event) => ctx.setOperatingExpenseForm((form) => ({ ...form, category: event.target.value }))} placeholder="مثال: إنترنت، أدوات، طباعة"/></Field>
        <Field label="وصف المصروف *" wide><input required maxLength={240} value={ctx.operatingExpenseForm.description} onChange={(event) => ctx.setOperatingExpenseForm((form) => ({ ...form, description: event.target.value }))} placeholder="اكتب ما تم دفعه أو تسجيله"/></Field>
        <Field label="المبلغ بالجنيه *"><input type="number" min="0.01" step="0.01" required value={ctx.operatingExpenseForm.amount} onChange={(event) => ctx.setOperatingExpenseForm((form) => ({ ...form, amount: event.target.value }))}/></Field>
        <Field label="الحلقة المرتبطة (اختياري)"><select value={ctx.operatingExpenseForm.circleId} onChange={(event) => ctx.setOperatingExpenseForm((form) => ({ ...form, circleId: event.target.value }))}><option value="">مصروف عام للدار</option>{ctx.circles.map((circle) => <option key={circle.id} value={circle.id}>{circle.name}</option>)}</select></Field>
        <Field label="ملاحظات" wide><textarea rows={2} maxLength={5000} value={ctx.operatingExpenseForm.note} onChange={(event) => ctx.setOperatingExpenseForm((form) => ({ ...form, note: event.target.value }))}/></Field>
        <div className="schedule-save-row">
          <button className="primary-button" type="submit" disabled={ctx.saving}><Plus size={15}/>{ctx.saving ? 'جارٍ الحفظ…' : ctx.editingOperatingExpenseId ? 'حفظ تعديل المصروف' : 'تسجيل المصروف'}</button>
          {ctx.editingOperatingExpenseId && <button className="secondary-button" type="button" onClick={ctx.resetOperatingExpenseForm}>إلغاء التعديل</button>}
        </div>
      </form>}
      {canReadFinance && <LoadState what="المصروفات" loading={ctx.loadStatus.operatingExpenses.loading} error={ctx.loadStatus.operatingExpenses.error} hasData={ctx.operatingExpenses.length > 0} onRetry={() => void ctx.loadOperatingExpenses(ctx.currentMonthValue).catch(() => undefined)}><ResponsiveTable cardsBelow="laptop"
        caption="المصروفات التشغيلية"
        className="ad-expenses-list"
        rows={ctx.operatingExpenses}
        columns={expenseColumns}
        rowKey={(expense) => expense.id}
        empty={<Empty icon={<Wallet size={20}/>} title="لا توجد مصروفات تشغيلية أخرى" text="أضف المصروفات العامة لتظهر في صافي نتيجة الشهر."/>}
        actions={(expense) => <>
          {ctx.has('finance.edit') && <button className="small-icon-button" title="تعديل المصروف" onClick={() => ctx.editOperatingExpense(expense)}><Pencil size={14}/></button>}
          {ctx.has('finance.delete') && ctx.has('trash.manage') && <button className="small-icon-button danger-action" title="نقل المصروف إلى سلة المهملات" onClick={() => void ctx.deleteOperatingExpense(expense)}><Trash2 size={14}/></button>}
        </>}
      /></LoadState>}
    </div>
}
