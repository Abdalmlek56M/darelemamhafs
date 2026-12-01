import { useState } from 'react'
import { filterByName, overridingPermissionNames, scopeSummary, type ScopeMode } from '../../domain/supervisorScope'

type Option = { id: string; name: string }
type Props = {
  mode: ScopeMode
  onModeChange: (mode: ScopeMode) => void
  circles: Option[]
  teachers: Option[]
  circleIds: string[]
  teacherIds: string[]
  permissionCodes: string[]
  error: string | null
  onChange: (patch: { scopeCircleIds?: string[]; scopeTeacherIds?: string[] }) => void
}

function CheckList({ title, options, selected, onToggle }: { title: string; options: Option[]; selected: string[]; onToggle: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const shown = filterByName(options, (option) => option.name, query)
  return (
    <fieldset className="scope-list">
      <legend>{title} ({selected.length})</legend>
      <input type="search" className="scope-search" placeholder="بحث بالاسم" aria-label={`بحث في ${title}`} value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="scope-options">
        {shown.map((option) => (
          <label key={option.id} className="scope-option">
            <input type="checkbox" checked={selected.includes(option.id)} onChange={() => onToggle(option.id)} />
            <span>{option.name}</span>
          </label>
        ))}
        {shown.length === 0 && <small className="sub-cell">لا توجد نتائج.</small>}
      </div>
    </fieldset>
  )
}

export default function SupervisorScopePicker({ mode, onModeChange, circles, teachers, circleIds, teacherIds, permissionCodes, error, onChange }: Props) {
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id])
  const overriding = overridingPermissionNames(permissionCodes)
  return (
    <div className="scope-picker">
      <div className="scope-mode" role="radiogroup" aria-label="نطاق الإشراف">
        <button type="button" role="radio" aria-checked={mode === 'all'} className={mode === 'all' ? 'active' : ''}
          onClick={() => { onModeChange('all'); onChange({ scopeCircleIds: [], scopeTeacherIds: [] }) }}>الكل</button>
        <button type="button" role="radio" aria-checked={mode === 'specific'} className={mode === 'specific' ? 'active' : ''}
          onClick={() => onModeChange('specific')}>محدد</button>
      </div>
      <p className="scope-summary" aria-live="polite">{scopeSummary(mode, circleIds.length, teacherIds.length)}</p>
      {mode === 'specific' && (
        <div className="scope-grid">
          <CheckList title="الحلقات" options={circles} selected={circleIds} onToggle={(id) => onChange({ scopeCircleIds: toggle(circleIds, id) })} />
          <CheckList title="المعلمات" options={teachers} selected={teacherIds} onToggle={(id) => onChange({ scopeTeacherIds: toggle(teacherIds, id) })} />
        </div>
      )}
      {error && <p className="scope-error" role="alert">{error}</p>}
      {mode === 'specific' && overriding.length > 0 && (
        <p className="scope-warning" role="note">تنبيه: صلاحية «{overriding.join('» و«')}» تفتح كل الحلقات والغرف لهذا الحساب حتى مع تحديد النطاق. أزل الصلاحية لو تريد التقييد فعلًا.</p>
      )}
      <small className="sub-cell">«الكل» يعني أن المشرفة ترى كل الحلقات والمعلمات. «محدد» يقصرها على ما تختاره فقط. الحفظ يطبق النطاق فورًا.</small>
    </div>
  )
}
