import { useMemo } from 'react'
import { useLocale } from '../i18n'

const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
]
const MONTHS_EN = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

type Props = {
  value: string
  onChange: (isoDate: string) => void
}

function daysInMonth(year: number, month: number): number {
  if (!month) return 31
  return new Date(year || 2000, month, 0).getDate()
}

export default function DateOfBirthPicker({ value, onChange }: Props) {
  const { isEn, tr } = useLocale()
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '')
  const year = parts ? parts[1] : ''
  const month = parts ? parts[2] : ''
  const day = parts ? parts[3] : ''

  const currentYear = new Date().getFullYear()
  const maxYear = currentYear - 4
  const minYear = 1930

  const years = useMemo(() => {
    const list: number[] = []
    for (let y = maxYear; y >= minYear; y--) list.push(y)
    return list
  }, [maxYear])

  const maxDay = daysInMonth(Number(year), Number(month))
  const days = useMemo(() => Array.from({ length: maxDay }, (_, i) => i + 1), [maxDay])
  const months = isEn ? MONTHS_EN : MONTHS_AR

  const emit = (nextY: string, nextM: string, nextD: string) => {
    if (!nextY && !nextM && !nextD) {
      onChange('')
      return
    }
    const y = nextY || String(maxYear - 16)
    const m = nextM || '01'
    const cap = daysInMonth(Number(y), Number(m))
    const dNum = Math.min(Number(nextD || '01'), cap)
    const d = String(dNum).padStart(2, '0')
    onChange(`${y}-${m}-${d}`)
  }

  return (
    <div className="dob-picker" role="group" aria-label={tr('تاريخ الميلاد', 'Date of Birth')}>
      <select
        aria-label={tr('اليوم', 'Day')}
        value={day}
        onChange={(e) => emit(year, month, e.target.value)}
      >
        <option value="">{tr('اليوم', 'Day')}</option>
        {days.map((d) => {
          const v = String(d).padStart(2, '0')
          return <option key={v} value={v}>{d}</option>
        })}
      </select>

      <select
        aria-label={tr('الشهر', 'Month')}
        value={month}
        onChange={(e) => emit(year, e.target.value, day)}
      >
        <option value="">{tr('الشهر', 'Month')}</option>
        {months.map((label, idx) => {
          const v = String(idx + 1).padStart(2, '0')
          return <option key={v} value={v}>{label}</option>
        })}
      </select>

      <select
        aria-label={tr('السنة', 'Year')}
        value={year}
        onChange={(e) => emit(e.target.value, month, day)}
      >
        <option value="">{tr('السنة', 'Year')}</option>
        {years.map((y) => (
          <option key={y} value={String(y)}>{y}</option>
        ))}
      </select>
    </div>
  )
}
