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
  // Preserve partial choices without inventing a month, day or year.
  const [year = '', month = '', day = ''] = value.split('-')
  const currentYear = new Date().getUTCFullYear()
  const maxYear = currentYear - 4
  const minYear = currentYear - 110

  const years = useMemo(() => {
    const list: number[] = []
    for (let y = maxYear; y >= minYear; y--) list.push(y)
    return list
  }, [maxYear, minYear])

  const maxDay = daysInMonth(Number(year), Number(month))
  const days = useMemo(() => Array.from({ length: maxDay }, (_, i) => i + 1), [maxDay])
  const months = isEn ? MONTHS_EN : MONTHS_AR

  const emit = (nextY: string, nextM: string, nextD: string) => {
    if (!nextY && !nextM && !nextD) {
      onChange('')
      return
    }
    const cap = daysInMonth(Number(nextY), Number(nextM))
    const validDay = Number(nextD) > cap ? '' : nextD
    onChange([nextY, nextM, validDay].join('-'))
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
