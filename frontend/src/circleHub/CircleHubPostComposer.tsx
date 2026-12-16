import type { FormEvent } from 'react'
import { Paperclip, Plus, RefreshCw, Send, X } from 'lucide-react'
import { useLocale } from '../i18n'
import type { CirclePostKind } from './circleHubApi'

type Props = {
  open: boolean
  onToggleOpen: () => void
  postKind: CirclePostKind
  setPostKind: (v: CirclePostKind) => void
  postTitle: string
  setPostTitle: (v: string) => void
  postBody: string
  setPostBody: (v: string) => void
  postLink: string
  setPostLink: (v: string) => void
  postFile: File | null
  setPostFile: (v: File | null) => void
  postPinned: boolean
  setPostPinned: (v: boolean) => void
  posting: boolean
  onSubmit: (e: FormEvent) => void
}

export default function CircleHubPostComposer({
  open, onToggleOpen, postKind, setPostKind, postTitle, setPostTitle,
  postBody, setPostBody, postLink, setPostLink, postFile, setPostFile,
  postPinned, setPostPinned, posting, onSubmit,
}: Props) {
  const { tr } = useLocale()
  return (
    <section className="ch-card ch-composer-card">
      <div className="ch-post-head">
        <h2>{tr('نشر محتوى للحلقة', 'Publish to Circle')}</h2>
        <button
          type="button"
          className={`ch-btn ch-btn-sm ${open ? 'ch-btn-ghost' : 'ch-btn-primary'}`}
          onClick={onToggleOpen}
        >
          {open ? <><X size={15} /> {tr('إغلاق', 'Close')}</> : <><Plus size={15} /> {tr('منشور جديد', 'New Post')}</>}
        </button>
      </div>
      {open && (
        <form className="ch-post-form" onSubmit={onSubmit}>
          <div className="ch-post-grid">
            <select className="ch-select" value={postKind} onChange={(e) => setPostKind(e.target.value as CirclePostKind)}>
              <option value="lesson">{tr('درس / مقرر', 'Lesson / Curriculum')}</option>
              <option value="announcement">{tr('إعلان', 'Announcement')}</option>
              <option value="assignment">{tr('واجب', 'Assignment')}</option>
              <option value="resource">{tr('ملف / مرجع', 'Resource / File')}</option>
            </select>
            <input
              className="ch-input"
              required
              minLength={2}
              maxLength={200}
              placeholder={tr('عنوان المنشور (مثال: مقرر حفظ الأسبوع الثاني — سورة آل عمران)', 'Post title (e.g., Week 2 Memorization — Surah Aal-Imran)')}
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
            />
          </div>
          <textarea
            className="ch-textarea"
            maxLength={6000}
            placeholder={tr('التفاصيل، التعليمات، أو نص الواجب…', 'Details, instructions, or assignment notes…')}
            value={postBody}
            onChange={(e) => setPostBody(e.target.value)}
          />
          <div className="ch-post-grid">
            <label className="ch-btn ch-btn-ghost ch-btn-sm" style={{ justifyContent: 'flex-start' }}>
              <Paperclip size={15} />
              <span>{postFile ? postFile.name : tr('إرفاق ملف (PDF / صورة / صوت)', 'Attach file (PDF / Image / Audio)')}</span>
              <input
                type="file"
                hidden
                accept=".pdf,.png,.jpg,.jpeg,.webp,.mp3,.m4a,.wav,.ogg,.webm,.doc,.docx,.txt"
                onChange={(e) => setPostFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <input
              className="ch-input"
              type="url"
              dir="ltr"
              placeholder={tr('رابط خارجي اختياري (https://...)', 'Optional external link (https://...)')}
              value={postLink}
              onChange={(e) => setPostLink(e.target.value)}
            />
          </div>
          <div className="ch-post-head">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13.5 }}>
              <input type="checkbox" checked={postPinned} onChange={(e) => setPostPinned(e.target.checked)} />
              <span>{tr('تثبيت في أعلى المحتوى', 'Pin to top')}</span>
            </label>
            <button type="submit" className="ch-btn ch-btn-primary ch-btn-sm" disabled={posting || !postTitle.trim()}>
              {posting ? <RefreshCw className="spin" size={15} /> : <Send size={15} />} {tr('نشر للحلقة', 'Publish to Circle')}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
