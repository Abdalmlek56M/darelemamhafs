import { Download, Eye, FileImage, FileText, Trash2 } from 'lucide-react'
import LoadState from '../common/LoadState'
import { formatDateTime } from '../../lib/formatters'
import { safeDownload, toCsv } from '../../lib/reportExports'
import type { DarApplicationContext } from '../../application/useDarApplication'

export default function PaymentsReportsPanel({ ctx }: { ctx: DarApplicationContext }) {
  return <>
      <div className="report-toolbar">
        <div><strong>كشف التحصيل الشهري</strong><small>تقدر تحفظ نسخة من البيانات الحالية وتفتحها لاحقًا دون أن تتغير بتغير السجلات الجديدة.</small></div>
        <div className="toolbar-actions">
          {ctx.has('finance.create') && <button className="primary-button" onClick={() => void ctx.createReport()} disabled={ctx.saving}><FileText size={16}/>{ctx.saving ? 'جارٍ الحفظ…' : 'حفظ تقرير التحصيل'}</button>}
          <button className="secondary-button" onClick={() => safeDownload(`تحصيل-${ctx.currentMonthValue}.csv`, toCsv(ctx.collections), 'text/csv;charset=utf-8')}><Download size={16}/> تنزيل CSV</button>
          <button className="secondary-button" onClick={ctx.downloadCollectionSvg}><FileImage size={16}/> تنزيل صورة التقرير</button>
        </div>
      </div>

      <div className="table-card glass saved-reports">
        <div className="table-heading"><div><h3>التقارير المحفوظة</h3><span>لقطات ثابتة قابلة للعرض والتنزيل</span></div></div>
        <LoadState what="التقارير المحفوظة" loading={ctx.loadStatus.reports.loading} error={ctx.loadStatus.reports.error} hasData={ctx.reports.length > 0} onRetry={() => void ctx.loadReports(ctx.currentMonthValue).catch(() => undefined)}>
        <div className="saved-report-list">
          {ctx.reports.map((report) => <div className="saved-report-row" key={report.id}>
            <span className="report-file-icon"><FileText size={18}/></span>
            <div className="saved-report-copy"><strong>{report.title}</strong><small>الشهر {report.billingMonth.slice(0, 7)} · حُفظ في {formatDateTime(report.createdAt)}</small></div>
            <button className="secondary-button" onClick={() => void ctx.openSavedReport(report)}><Eye size={15}/> عرض</button>
            {ctx.has('finance.delete') && ctx.has('trash.manage') && <button className="small-icon-button danger-action" title="نقل التقرير إلى سلة المهملات" onClick={() => void ctx.deleteReport(report)}><Trash2 size={14}/></button>}
          </div>)}
          {ctx.reports.length === 0 && <div className="empty-inline">لم يتم حفظ تقارير لهذا الشهر بعد. اضغط «حفظ تقرير التحصيل» في الأعلى لحفظ أول تقرير.</div>}
        </div>
        </LoadState>
      </div>
  </>
}
