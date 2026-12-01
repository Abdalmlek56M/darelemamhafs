import { ArchiveRestore, Download, RotateCcw, Trash2 } from 'lucide-react'
import ResponsiveTable, { type ResponsiveColumn } from '../components/common/ResponsiveTable'
import { bytes, displayScopes, entityLabel, formatDate, actionLabel } from './formatting'
import type { AuditRecord, BackupRecord, TrashRecord } from './types'

const backupStatus = (status: string) => status === 'completed' ? ['مكتمل', 'status-active'] : status === 'failed' ? ['فشل', 'status-archived'] : ['جارٍ', 'pay-unpaid']

type TrashProps = {
  rows: TrashRecord[]
  selected: Set<string>
  canManage: (entityType: string) => boolean
  onToggle: (id: string) => void
  onRestore: (item: TrashRecord) => void
  onPurge: (item: TrashRecord) => void
}

/** Recycle bin: a table on big screens, one card per record on phones and tablets. */
export function TrashTable({ rows, selected, canManage, onToggle, onRestore, onPurge }: TrashProps) {
  const columns: ResponsiveColumn<TrashRecord>[] = [
    { key: 'pick', header: 'تحديد', render: (item) => <input type="checkbox" checked={selected.has(item.id)} disabled={!canManage(item.entityType)} onChange={() => onToggle(item.id)} aria-label={`تحديد ${item.displayName}`} /> },
    { key: 'name', header: 'السجل', primary: true, render: (item) => <><strong>{item.displayName}</strong>{item.purgeError && <small className="error-text">تعذر الحذف التلقائي؛ توجد علاقة أو مشكلة تحتاج مراجعة.</small>}</> },
    { key: 'type', header: 'النوع', render: (item) => entityLabel(item.entityType) },
    { key: 'by', header: 'نُقل بواسطة', render: (item) => item.deletedByName },
    { key: 'at', header: 'تاريخ الحذف', render: (item) => formatDate(item.deletedAt) },
    { key: 'exp', header: 'الحذف التلقائي', render: (item) => formatDate(item.expiresAt) },
  ]
  return <ResponsiveTable cardsBelow="laptop" caption="سلة المهملات" rows={rows} columns={columns} rowKey={(item) => item.id} actionsHeader="الإجراء" empty="سلة المهملات فارغة."
    actions={(item) => canManage(item.entityType)
      ? <><button className="secondary-button compact-button" onClick={() => onRestore(item)}><ArchiveRestore size={13} /> استعادة</button><button className="small-icon-button danger-action" title="حذف نهائي" aria-label="حذف نهائي" onClick={() => onPurge(item)}><Trash2 size={14} /></button></>
      : <small className="sub-cell">لا تملك صلاحية إدارة هذا النوع</small>} />
}

/** Backup list: file, scope, state, size, date and the download button. */
export function BackupsTable({ rows }: { rows: BackupRecord[] }) {
  const columns: ResponsiveColumn<BackupRecord>[] = [
    { key: 'file', header: 'الملف', primary: true, render: (row) => <><strong>{row.fileName}</strong><small className="sub-cell">{row.createdByName}</small>{row.errorMessage && <small className="error-text">تعذر إنشاء النسخة؛ أعد المحاولة، وإذا تكرر الخطأ راجع سجل النظام.</small>}</> },
    { key: 'scope', header: 'النطاق', render: (row) => displayScopes(row.scopes) },
    { key: 'state', header: 'الحالة', render: (row) => { const [label, tone] = backupStatus(row.status); return <span className={'status-pill ' + tone}>{label}</span> } },
    { key: 'size', header: 'الحجم', render: (row) => bytes(row.sizeBytes) },
    { key: 'date', header: 'التاريخ', render: (row) => formatDate(row.completedAt ?? row.startedAt) },
  ]
  return <ResponsiveTable cardsBelow="laptop" caption="النسخ الاحتياطية" rows={rows} columns={columns} rowKey={(row) => row.id} actionsHeader="تنزيل"
    empty="لا توجد نسخ مسجلة حتى الآن. يمكنك إنشاء نسخة يدوية من هنا."
    actions={(row) => row.status === 'completed' ? <a className="secondary-button compact-button" href={`/api/admin/backups/${row.id}/download`}><Download size={13} /> تنزيل</a> : null} />
}

type AuditProps = { rows: AuditRecord[]; canRestore: boolean; onDetails: (row: AuditRecord) => void; onRestore: (row: AuditRecord) => void }

/** One day of the activity log. */
export function AuditDayTable({ rows, canRestore, onDetails, onRestore }: AuditProps) {
  const columns: ResponsiveColumn<AuditRecord>[] = [
    { key: 'what', header: 'الإجراء', primary: true, render: (row) => <strong>{actionLabel(row.actionCode, row.entityType)}</strong> },
    { key: 'time', header: 'الوقت', render: (row) => formatDate(row.occurredAt) },
    { key: 'who', header: 'بواسطة', render: (row) => row.actorName || (row.actionCode === 'setup.initial_admin' ? 'تهيئة النظام' : 'حساب غير معروف') },
    { key: 'item', header: 'العنصر', render: (row) => entityLabel(row.entityType) },
    { key: 'undo', header: 'الاسترجاع', render: (row) => row.restoredAt ? <span className="status-pill status-active">تم الاسترجاع</span> : row.canRestore && canRestore ? <button className="secondary-button compact-button" onClick={() => onRestore(row)}><RotateCcw size={13} /> استعادة القيم السابقة</button> : <small className="sub-cell">لا يتوفر استرجاع</small> },
  ]
  return <ResponsiveTable cardsBelow="laptop" caption="عمليات اليوم" rows={rows} columns={columns} rowKey={(row) => String(row.id)} actionsHeader="تفاصيل"
    actions={(row) => <button className="secondary-button compact-button" onClick={() => onDetails(row)}>عرض التفاصيل</button>} />
}
