import { useState } from 'react'
import { Download, Headphones, MonitorPlay } from 'lucide-react'
import Modal from '../../components/common/Modal'
import { cairoDateTime, durationLabel, sizeLabel } from '../format'
import type { LiveKitRecordingDetail } from '../types'

type Props = { detail: LiveKitRecordingDetail; close: () => void }

export default function RecordingPlayer({ detail, close }: Props) {
  const [activeFile, setActiveFile] = useState(() => detail.files.find((file) => file.stream) ?? detail.files[0])
  return (
    <Modal
      title={detail.recording.title || 'تسجيل الحصة'}
      subtitle={`${detail.recording.circleName ?? 'بدون حلقة'} · ${cairoDateTime(detail.recording.startedAt)}`}
      wide
      close={close}
    >
      <div className="meet-recording-modal">
        {detail.files.length > 1 && (
          <div className="meet-file-tabs" role="tablist" aria-label="ملفات التسجيل">
            {detail.files.map((file) => (
              <button
                key={file.id}
                type="button"
                role="tab"
                aria-selected={activeFile?.id === file.id}
                className={`meet-tab${activeFile?.id === file.id ? ' is-active' : ''}`}
                onClick={() => setActiveFile(file)}
              >
                {file.kind === 'screen' ? <MonitorPlay size={15} /> : <Headphones size={15} />}
                {file.label || (file.kind === 'screen' ? 'مشاركة الشاشة' : 'الصوت المدمج')}
                <span className="meet-muted">({sizeLabel(file.sizeBytes)})</span>
              </button>
            ))}
          </div>
        )}

        {activeFile?.stream ? (
          <div className="meet-player-box">
            {activeFile.kind === 'screen' ? (
              <video
                key={activeFile.id}
                className="meet-player"
                src={activeFile.stream}
                controls
                autoPlay
                playsInline
              />
            ) : (
              <div className="meet-audio-stage">
                <div className="meet-audio-icon"><Headphones size={34} /></div>
                <strong>{activeFile.label || 'الصوت المدمج للحصة'}</strong>
                <span className="meet-muted">
                  المدة {durationLabel(activeFile.durationSeconds ?? detail.recording.durationSeconds)} · {sizeLabel(activeFile.sizeBytes)}
                </span>
                <audio
                  key={activeFile.id}
                  className="meet-audio-player"
                  src={activeFile.stream}
                  controls
                  autoPlay
                />
              </div>
            )}

            <div className="meet-player-bar">
              <span className="meet-muted">
                {activeFile.label} · {sizeLabel(activeFile.sizeBytes)}
              </span>
              <a className="primary-button" href={`${activeFile.stream}?download=true`}>
                <Download size={15} /> تحميل الملف
              </a>
            </div>
          </div>
        ) : (
          <p className="meet-muted">الملف غير متاح للتشغيل المباشر حاليًا.</p>
        )}
      </div>
    </Modal>
  )
}
