import { useId, useState, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff } from 'lucide-react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  /** Visible label above the box (never a placeholder only). */
  label: string
  /** Short help under the box, wired to the input for screen readers. */
  hint?: string
}

/** Password box with a visible label and a show/hide button (44px, keyboard reachable). Shared by sign-in and change-password forms. */
export default function PasswordField({ label, hint, className, ...input }: Props) {
  const [shown, setShown] = useState(false)
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  return <div className={`form-field password-field ${className ?? ''}`}>
    <label htmlFor={id}>{label}</label>
    <div className="password-field-box">
      <input {...input} id={id} type={shown ? 'text' : 'password'} aria-describedby={hintId} />
      <button type="button" className="password-field-toggle" aria-pressed={shown} aria-label={shown ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShown((value) => !value)}>
        {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
    {hint && <small id={hintId} className="field-hint">{hint}</small>}
  </div>
}
