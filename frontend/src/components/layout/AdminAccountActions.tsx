import { KeyRound, LogOut, Moon, Sun } from 'lucide-react'

type Props = {
  displayName: string
  username: string
  avatarUrl: string | null
  initial: string
  theme: string
  onPassword: () => void
  onTheme: () => void
  onLogout: () => void
  onAvatarError?: () => void
}

/** Account block of the phone "more" sheet: who is signed in, password, theme, sign out. */
export default function AdminAccountActions({ displayName, username, avatarUrl, initial, theme, onPassword, onTheme, onLogout, onAvatarError }: Props) {
  return <div className="admin-more-account">
    <div className="admin-drawer-account"><span className="avatar">{avatarUrl ? <img src={avatarUrl} alt="" onError={onAvatarError} /> : initial}</span><div><strong>{displayName}</strong><small>@{username}</small></div></div>
    <div className="admin-drawer-actions">
      <button type="button" className="secondary-button" onClick={onPassword}><KeyRound size={16} /> كلمة المرور</button>
      <button type="button" className="secondary-button" onClick={onTheme}>{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />} المظهر</button>
      <button type="button" className="secondary-button admin-drawer-logout" onClick={onLogout}><LogOut size={16} /> تسجيل الخروج</button>
    </div>
  </div>
}
