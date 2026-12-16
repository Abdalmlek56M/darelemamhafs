import { GraduationCap, HeartHandshake, ShieldCheck, UserCog, UserRound, type LucideIcon } from 'lucide-react'
import { useLocale, type MessageKey } from '../i18n'

export const LOGIN_ROLES = ['student', 'guardian', 'teacher', 'supervisor', 'admin'] as const
export type LoginRole = (typeof LOGIN_ROLES)[number]
const ICON: Record<LoginRole, LucideIcon> = { student: GraduationCap, guardian: HeartHandshake, teacher: UserRound, supervisor: ShieldCheck, admin: UserCog }

export const readRole = (search: string): LoginRole | '' => {
  const value = new URLSearchParams(search).get('portal') ?? ''
  return (LOGIN_ROLES as readonly string[]).includes(value) ? (value as LoginRole) : ''
}

/** "Who are you?" The choice only changes the wording and the address (?portal=); the server still decides which portal an account opens. */
export default function RoleSwitch({ value, onChange }: { value: LoginRole | ''; onChange: (role: LoginRole) => void }) {
  const { t, tr } = useLocale()
  return <details className="login-portal-choice">
    <summary>{value ? t(`login.role.${value}` as MessageKey) : tr('اختيار البوابة (اختياري)', 'Choose portal (optional)')}</summary>
    <div className="login-roles" role="radiogroup" aria-label={t('login.pickRole')}>
      {LOGIN_ROLES.map((role) => {
        const Icon = ICON[role]
        const on = value === role
        return <button key={role} type="button" role="radio" aria-checked={on} className={on ? 'is-on' : ''} onClick={() => onChange(role)}>
          <Icon size={20} aria-hidden="true" /><span>{t(`login.role.${role}` as MessageKey)}</span>
        </button>
      })}
    </div>
  </details>
}
