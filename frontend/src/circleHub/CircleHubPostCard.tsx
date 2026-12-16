import { Download, ExternalLink, FileText, Pin, Trash2 } from 'lucide-react'
import { useLocale } from '../i18n'
import { circleHubApi, type CirclePost, type CirclePostKind } from './circleHubApi'

type Props = {
  circleId: string
  post: CirclePost
  canModerate: boolean
  postKindLabel: (kind: CirclePostKind) => string
  roleLabel: (role: string) => string
  formatWhen: (iso: string, isEn: boolean) => string
  formatBytes: (bytes: number | null) => string
  onDelete: (id: string) => void
}

export default function CircleHubPostCard({
  circleId, post, canModerate, postKindLabel, roleLabel, formatWhen, formatBytes, onDelete,
}: Props) {
  const { isEn, tr } = useLocale()
  const isAudio = Boolean(post.attachmentMime?.startsWith('audio/'))
  const isImage = Boolean(post.attachmentMime?.startsWith('image/'))
  return (
    <article className={`ch-post-card${post.isPinned ? ' is-pinned' : ''}`}>
      <div className="ch-post-head">
        <div className="ch-meta-pills">
          <span className="ch-pill is-gold">{postKindLabel(post.kind)}</span>
          {post.isPinned && <span className="ch-pill"><Pin size={13} /> {tr('مثبّت', 'Pinned')}</span>}
          <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            {post.authorName} ({roleLabel(post.authorRole)}) · {formatWhen(post.createdAt, isEn)}
          </span>
        </div>
        {canModerate && (
          <button type="button" className="ch-btn ch-btn-sm ch-btn-danger" onClick={() => onDelete(post.id)} aria-label={tr('حذف المنشور', 'Delete post')}>
            <Trash2 size={14} />
          </button>
        )}
      </div>

      <h3 className="ch-post-title">{post.title}</h3>
      {post.body && <p className="ch-post-body">{post.body}</p>}

      {post.linkUrl && /^https?:\/\//i.test(post.linkUrl.trim()) && (
        <a className="ch-btn ch-btn-sm ch-btn-ghost" href={post.linkUrl.trim()} target="_blank" rel="noopener noreferrer" style={{ justifySelf: 'start' }}>
          <ExternalLink size={15} /> {tr('فتح الرابط المرفق', 'Open Attached Link')}
        </a>
      )}

      {post.hasAttachment && (
        <div className="ch-att-box">
          <div style={{ display: 'grid', gap: 6, flex: 1 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13.5 }}>
              <FileText size={16} /> {post.attachmentName} {post.attachmentSize ? `(${formatBytes(post.attachmentSize)})` : ''}
            </span>
            {isAudio && <audio controls preload="none" src={circleHubApi.postFileUrl(circleId, post.id)} style={{ width: '100%' }} />}
            {isImage && (
              <img
                src={circleHubApi.postFileUrl(circleId, post.id)}
                alt={post.attachmentName ?? post.title}
                style={{ maxWidth: '100%', maxHeight: 320, borderRadius: 10, objectFit: 'contain' }}
              />
            )}
          </div>
          <a className="ch-btn ch-btn-sm ch-btn-primary" href={circleHubApi.postFileUrl(circleId, post.id, true)}>
            <Download size={15} /> {tr('تحميل', 'Download')}
          </a>
        </div>
      )}
    </article>
  )
}
