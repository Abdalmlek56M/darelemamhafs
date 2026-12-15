import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, Play, PlayCircle, X } from 'lucide-react'
import { useLocale } from '../i18n'

export const REGISTER_TUTORIAL_VIDEO_ID = 'C2unhif6bf0'
const YOUTUBE_WATCH_URL = `https://youtu.be/${REGISTER_TUTORIAL_VIDEO_ID}`
const YOUTUBE_EMBED_URL = `https://www.youtube-nocookie.com/embed/${REGISTER_TUTORIAL_VIDEO_ID}?rel=0&modestbranding=1&playsinline=1&autoplay=1`
const YOUTUBE_THUMB_HD = `https://i.ytimg.com/vi/${REGISTER_TUTORIAL_VIDEO_ID}/maxresdefault.jpg`
const YOUTUBE_THUMB_FALLBACK = `https://i.ytimg.com/vi/${REGISTER_TUTORIAL_VIDEO_ID}/hqdefault.jpg`

type Props = {
  /** 'card' renders the rich glassmorphic preview inside desktop BrandPanel; 'pill' renders a compact mobile trigger. */
  variant: 'card' | 'pill'
}

export default function TutorialVideoCard({ variant }: Props) {
  const { tr } = useLocale()
  const [open, setOpen] = useState(false)
  const [thumbSrc, setThumbSrc] = useState(YOUTUBE_THUMB_HD)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const title = tr('شرح إنشاء الحساب في دقيقة واحدة', '1-Minute Account Sign-Up Guide')
  const subtitle = tr('شاهد خطوات التسجيل والانضمام للحلقات بالفيديو', 'Watch how to register and join your circle')

  return (
    <>
      {variant === 'card' ? (
        <button
          type="button"
          className="login-tutorial-card"
          onClick={() => setOpen(true)}
          aria-label={title}
        >
          <span className="login-tutorial-thumb">
            <img src={thumbSrc} onError={() => setThumbSrc(YOUTUBE_THUMB_FALLBACK)} alt="" loading="eager" />
            <span className="login-tutorial-scrim" aria-hidden="true" />
            <span className="login-tutorial-play" aria-hidden="true">
              <Play size={26} fill="currentColor" />
            </span>
            <span className="login-tutorial-badge">{tr('▶ شاهد الشرح · دقيقة واحدة', '▶ 1-Min Video Guide')}</span>
          </span>
          <span className="login-tutorial-copy">
            <strong>{title}</strong>
            <small>{subtitle}</small>
          </span>
        </button>
      ) : (
        <button
          type="button"
          className="login-tutorial-pill"
          onClick={() => setOpen(true)}
          aria-label={title}
        >
          <span className="login-tutorial-pill-thumb">
            <img src={thumbSrc} onError={() => setThumbSrc(YOUTUBE_THUMB_FALLBACK)} alt="" loading="eager" />
            <span className="login-tutorial-pill-play" aria-hidden="true">
              <Play size={14} fill="currentColor" />
            </span>
          </span>
          <span className="login-tutorial-pill-copy">
            <strong><PlayCircle size={14} aria-hidden="true" /> {tr('شاهد شرح إنشاء الحساب في دقيقة', 'Watch 1-min Sign-Up Video')}</strong>
            <small>{tr('اضغط هنا لمشاهدة خطوات التسجيل بالفيديو', 'Tap to watch the quick step-by-step video')}</small>
          </span>
        </button>
      )}

      {open && createPortal(
        <div
          className="tutorial-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={() => setOpen(false)}
        >
          <div className="tutorial-lightbox-sheet" onClick={(e) => e.stopPropagation()}>
            <header className="tutorial-lightbox-head">
              <div className="tutorial-lightbox-title">
                <strong>{title}</strong>
                <small>{subtitle}</small>
              </div>
              <div className="tutorial-lightbox-actions">
                <a
                  href={YOUTUBE_WATCH_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tutorial-lightbox-ext"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  <span>{tr('يوتيوب', 'YouTube')}</span>
                </a>
                <button
                  type="button"
                  className="tutorial-lightbox-close"
                  onClick={() => setOpen(false)}
                  aria-label={tr('إغلاق الفيديو', 'Close video')}
                >
                  <X size={18} />
                </button>
              </div>
            </header>
            <div className="tutorial-lightbox-frame">
              <iframe
                src={YOUTUBE_EMBED_URL}
                title={title}
                width="100%"
                height="100%"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
