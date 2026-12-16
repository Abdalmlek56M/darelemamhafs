import { Check, Copy, RefreshCw, Share2 } from 'lucide-react'
import { useLocale } from '../i18n'
import type { CircleHubSummary } from './circleHubApi'

type Props = {
  hub: CircleHubSummary
  inviteUrl: string
  waShareUrl: string
  copied: boolean
  savingInvite: boolean
  descDraft: string
  setDescDraft: (v: string) => void
  onCopyInvite: () => void
  onUpdateInvite: (patch: { inviteEnabled?: boolean; regenerateCode?: boolean; description?: string }) => void
}

export default function CircleHubInviteTab({
  hub, inviteUrl, waShareUrl, copied, savingInvite, descDraft, setDescDraft, onCopyInvite, onUpdateInvite,
}: Props) {
  const { tr } = useLocale()
  return (
    <section className="ch-card">
      <h2>{tr('رابط الدعوة والانضمام للحلقة', 'Circle Invite Link & Settings')}</h2>
      <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>
        {tr(
          'شارك هذا الرابط مع الطلاب الجدد؛ عند فتحه يُنشئ الطالب حسابه ويرسل طلب انضمام يظهر لك وللمشرفين لقبوله بضغطة واحدة.',
          'Share this link with new students. Opening it lets them register and send a join request for one-click approval.',
        )}
      </p>
      <div className="ch-invite-box">
        <code>{inviteUrl}</code>
        <button type="button" className="ch-btn ch-btn-sm ch-btn-primary" onClick={onCopyInvite}>
          {copied ? <><Check size={14} /> {tr('تم النسخ', 'Copied')}</> : <><Copy size={14} /> {tr('نسخ الرابط', 'Copy Link')}</>}
        </button>
        {waShareUrl && (
          <a className="ch-btn ch-btn-sm ch-btn-gold" href={waShareUrl} target="_blank" rel="noopener noreferrer">
            <Share2 size={14} /> {tr('مشاركة عبر واتساب', 'Share on WhatsApp')}
          </a>
        )}
      </div>

      <div className="ch-req-actions">
        <button
          type="button"
          className="ch-btn ch-btn-sm ch-btn-ghost"
          disabled={savingInvite}
          onClick={() => onUpdateInvite({ inviteEnabled: !hub.inviteEnabled })}
        >
          {hub.inviteEnabled ? tr('إيقاف قبول الطلبات عبر الرابط', 'Pause Invite Link') : tr('تفعيل رابط الدعوة', 'Enable Invite Link')}
        </button>
        <button
          type="button"
          className="ch-btn ch-btn-sm ch-btn-danger"
          disabled={savingInvite}
          onClick={() => onUpdateInvite({ regenerateCode: true })}
        >
          <RefreshCw size={14} /> {tr('توليد رابط جديد (إلغاء القديم)', 'Regenerate Link (Revoke Old)')}
        </button>
      </div>

      <label className="form-field">
        <span>{tr('وصف الحلقة (يظهر للطلاب في صفحة الدعوة ومساحة الحلقة)', 'Circle Description (visible on the invite page & hub)')}</span>
        <textarea
          className="ch-textarea"
          maxLength={1500}
          placeholder={tr('اكتب نبذة عن منهج الحلقة، مستوى الحفظ المطلوب، أو القواعد العامة…', 'Describe the curriculum, level requirements, or general guidelines…')}
          value={descDraft}
          onChange={(e) => setDescDraft(e.target.value)}
        />
      </label>
      <div>
        <button
          type="button"
          className="ch-btn ch-btn-primary ch-btn-sm"
          disabled={savingInvite}
          onClick={() => onUpdateInvite({ description: descDraft })}
        >
          {tr('حفظ وصف الحلقة', 'Save Description')}
        </button>
      </div>
    </section>
  )
}
