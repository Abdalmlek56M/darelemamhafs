import { useCallback, useMemo, useState } from 'react'
import { m as motion } from 'framer-motion'
import { Ban, CalendarDays, CheckCircle2, Eye, Pencil, Plus, Search, Wallet, CircleDollarSign, Megaphone } from 'lucide-react'
import Stat from '../components/common/Stat'
import { money } from '../lib/formatters'
import { payLabels } from '../domain/labels'
import Empty from '../components/common/EmptyState'
import SubTabs from '../components/common/SubTabs'
import PaymentsAdsPanel from '../components/payments/PaymentsAdsPanel'
import PaymentsExpensesPanel from '../components/payments/PaymentsExpensesPanel'
import PaymentsReportsPanel from '../components/payments/PaymentsReportsPanel'
import MonthPicker from '../components/common/MonthPicker'
import ResponsiveTable, { type ResponsiveColumn } from '../components/common/ResponsiveTable'
import type { DarApplicationContext } from '../application/useDarApplication'
import type { CollectionRow } from '../domain/types'
import FinanceEntryCreateOnlyPanel from '../components/FinanceEntryCreateOnlyPanel'
import ChargeAuditPanel from '../components/ChargeAuditPanel'
import Pager from '../components/common/Pager'
import LoadState, { LoadFailure } from '../components/common/LoadState'
import { useReloadOnChange } from '../hooks/useReloadOnChange'
import { requestPage } from '../services/apiClient'
import { usePagedResource } from '../hooks/usePagedResource'
import { ADMIN_PAGE_SIZE } from '../lib/pagination'
import { buildListQuery } from '../lib/listQuery'


type Props = { ctx: DarApplicationContext }

export default function PaymentsPage({ ctx }: Props) {
  const canReadFinance = ctx.has('finance.read')
  const [view, setView] = useState<'collect' | 'ads' | 'expenses' | 'reports'>('collect')
  const [search, setSearch] = useState('')
  const [payFilter, setPayFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid' | 'not_set'>('all')
  // Month totals come from the server calculation; a dash (never 0) while it loads or failed.
  const totals = ctx.serverProfit?.dashboard
  const totalOrDash = (value: number | undefined) => value === undefined ? '—' : money(value)
  const totalsNote = (note: string) => totals ? note : ctx.profitState.error ? 'تعذر تحميل المبلغ' : 'جارٍ التحميل…'

  const fetchCollections = useCallback(async (page: number, pageSize: number) => {
    const response = await requestPage<CollectionRow[]>(`/api/collections${buildListQuery({ page, pageSize, month: ctx.currentMonthValue })}`, undefined, ADMIN_PAGE_SIZE)
    return { items: response.data, meta: response.meta }
  }, [ctx.currentMonthValue])
  const collectionsPage = usePagedResource<CollectionRow>({ fetcher: fetchCollections, deps: [ctx.currentMonthValue], pageSize: ADMIN_PAGE_SIZE, enabled: canReadFinance })
  useReloadOnChange(ctx.listVersions.collections, collectionsPage.reload)

  const filteredCollections = useMemo(() => {
    const q = search.trim().toLowerCase()
    return collectionsPage.items.filter((row) => {
      if (payFilter !== 'all' && row.paymentStatus !== payFilter) return false
      if (!q) return true
      return (
        row.studentName.toLowerCase().includes(q)
        || row.studentCode.toLowerCase().includes(q)
        || row.circleName.toLowerCase().includes(q)
        || (row.teacherName ?? '').toLowerCase().includes(q)
      )
    })
  }, [collectionsPage.items, payFilter, search])

  const collectionColumns: ResponsiveColumn<CollectionRow>[] = [
    {
      key: 'student', header: 'الطالب', primary: true,
      render: (row) => ctx.has('students.read')
        ? <button className="text-link" onClick={() => void ctx.openHistory(row.studentId)}><strong>{row.studentName}</strong><small>{row.studentCode}</small></button>
        : <><strong>{row.studentName}</strong><small className="sub-cell">{row.studentCode}</small></>,
    },
    {
      key: 'circle', header: 'الحلقة / المعلم',
      render: (row) => <>{ctx.has('circles.read')
        ? <button className="text-link" onClick={() => { const circle = ctx.circles.find((item) => item.id === row.circleId); if (circle) void ctx.openCircleDetails(circle) }}>{row.circleName}</button>
        : <span>{row.circleName}</span>}
        <small className="sub-cell">{row.teacherName || 'لم يُحدد معلم'}</small></>,
    },
    {
      key: 'due', header: 'الاستحقاق',
      render: (row) => <>{row.chargeId && ctx.has('finance.edit')
        ? <button className="text-link amount-button" onClick={() => {
          ctx.setEditingChargeId(row.chargeId)
          ctx.setChargeForm({ enrollmentId: row.enrollmentId, billingMonth: ctx.currentMonthValue, amountDue: String(row.amountDue), note: row.note ?? '' })
          ctx.setChargeModal(true)
        }}>{money(row.amountDue)} <Pencil size={12}/></button>
        : money(row.amountDue)}
        {!row.chargeId && <small className="sub-cell">رسوم الاتفاق: {money(row.agreedMonthlyFee)}</small>}</>,
    },
    { key: 'paid', header: 'المدفوع', render: (row) => money(row.paidAmount) },
    { key: 'balance', header: 'المتبقي', render: (row) => <strong className={row.balance > 0 ? 'warn-text' : 'good-text'}>{money(row.balance)}</strong> },
    { key: 'status', header: 'الحالة', render: (row) => <span className={`status-pill pay-${row.paymentStatus}`}>{payLabels[row.paymentStatus]}</span> },
  ]

  return <motion.section key="payments" className="students-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}>
    <div className="page-toolbar">
      <div className="toolbar-copy">
        <h2>الاشتراكات والتحصيل</h2>
        <p>{canReadFinance ? 'حدد استحقاق كل طالب في كل حلقة، سجّل الدفعات الجزئية، واحفظ لقطة ثابتة للتقرير.' : 'يمكنك تسجيل الحركات المالية المصرح بها دون كشف الدفاتر. عرض الأرصدة والتفاصيل التاريخية يتطلب صلاحية قراءة المالية.'}</p>
      </div>
      <div className="toolbar-actions">
        <label className="month-picker"><CalendarDays size={16}/><MonthPicker value={ctx.currentMonthValue} onChange={ctx.setCurrentMonthValue} ariaLabel="شهر التحصيل"/></label>
      </div>
    </div>

    {canReadFinance && ctx.profitState.error && <LoadFailure what="ملخص الشهر" message={ctx.profitState.error} onRetry={ctx.profitState.reload}/>}
    {canReadFinance && <section className="stats-grid compact-stats finance-stats">
      <Stat icon={<CircleDollarSign size={19}/>} label="إجمالي الاستحقاق" value={totalOrDash(totals?.billed)} note={totalsNote('حسب الاستحقاقات المحددة')}/>
      <Stat icon={<CheckCircle2 size={19}/>} label="إجمالي المحصل" value={totalOrDash(totals?.collected)} note={totalsNote('كل الدفعات المسجلة')}/>
      <Stat icon={<Wallet size={19}/>} label="المتبقي" value={totalOrDash(totals?.balance)} note={totalsNote('المستحق ناقص المدفوع')}/>
      <Stat icon={<Megaphone size={19}/>} label="تكلفة إعلانات الشهر" value={totalOrDash(totals?.advertising)} note={totalsNote('إجمالي الحملات المرتبطة بالحلقات')}/>
    </section>}

    <SubTabs label="أقسام التحصيل" value={view} onChange={setView} tabs={[{ id: 'collect', label: 'التحصيل' }, { id: 'ads', label: 'الإعلانات' }, { id: 'expenses', label: 'المصروفات' }, ...(canReadFinance ? [{ id: 'reports' as const, label: 'التقارير' }] : [])]} />

    {view === 'collect' && <>
    {canReadFinance && <ChargeAuditPanel ctx={ctx} />}

    {canReadFinance
      ? <div className="table-card glass">
        <div className="table-heading">
          <div>
            <h3>الاستحقاقات والدفعات</h3>
            <span>{collectionsPage.error || (collectionsPage.loading && collectionsPage.items.length === 0) ? 'شهر ' + ctx.currentMonthValue : collectionsPage.meta.total + ' التحاق في شهر ' + ctx.currentMonthValue}</span>
          </div>
        </div>
        <div className="student-filters" style={{ margin: '0 0 12px', padding: '8px 12px' }}>
          <label className="search-field">
            <Search size={15} />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ابحث بالطالب أو الحلقة أو المعلم…"
            />
          </label>
          <div className="status-filters">
            {([
              ['all', 'الكل'],
              ['unpaid', 'غير مسدد'],
              ['partial', 'جزئي'],
              ['paid', 'مسدد'],
              ['not_set', 'غير محدد'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={payFilter === value ? 'filter-chip selected' : 'filter-chip'}
                onClick={() => setPayFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <LoadState what="الاستحقاقات والدفعات" loading={collectionsPage.loading} error={collectionsPage.error} hasData={collectionsPage.items.length > 0} onRetry={collectionsPage.reload}>
        <ResponsiveTable cardsBelow="laptop"
          caption="الاستحقاقات والدفعات"
          rows={filteredCollections}
          columns={collectionColumns}
          rowKey={(row) => row.enrollmentId}
          empty={<Empty icon={<Wallet size={25}/>} title="لا توجد التحاقات نشطة لهذا الشهر" text="ألحق الطلاب بالحلقات من صفحة الطلاب، أو اختر شهرًا آخر من الأعلى."/>}
          actions={(row) => <>
            {!row.chargeId && ctx.has('finance.create') && <button className="secondary-button compact-button" onClick={() => ctx.openChargeCreate(row)}><Plus size={13}/> تحديد الاستحقاق</button>}
            {row.chargeId && row.balance > 0 && ctx.has('finance.create') && <button className="primary-button compact-button" onClick={() => ctx.openPaymentCreate(row)}><Wallet size={13}/> تسجيل تحصيل</button>}
            {row.chargeId && ctx.has('students.read') && <button className="small-icon-button" title="تفاصيل الطالب والمدفوعات" onClick={() => void ctx.openHistory(row.studentId)}><Eye size={14}/></button>}
            {row.chargeId && ctx.has('finance.void') && <button className="small-icon-button" title="إلغاء الاستحقاق مع الاحتفاظ بالسجل" aria-label="إلغاء الاستحقاق" onClick={() => ctx.openVoidCharge(row.chargeId!, 'استحقاق ' + row.studentName + ' · ' + row.circleName + ' · ' + ctx.currentMonthValue, row.studentId)}><Ban size={14}/></button>}
          </>}
        />
        </LoadState>
        <Pager page={collectionsPage.page} pageSize={collectionsPage.pageSize} total={collectionsPage.meta.total} onPageChange={collectionsPage.setPage} label="التحاق" />
      </div>
      : !ctx.has('finance.create') ? <div className="panel glass permission-note"><p>عرض الاستحقاقات والدفعات والتقارير المحفوظة يتطلب صلاحية «عرض الماليات».</p></div>
        : null}

    {!canReadFinance && ctx.has('finance.create') && <FinanceEntryCreateOnlyPanel ctx={ctx}/>}
    </>}

    {view === 'ads' && <PaymentsAdsPanel ctx={ctx}/>}
    {view === 'expenses' && <PaymentsExpensesPanel ctx={ctx}/>}
    {view === 'reports' && canReadFinance && <PaymentsReportsPanel ctx={ctx}/>}

  </motion.section>
}
