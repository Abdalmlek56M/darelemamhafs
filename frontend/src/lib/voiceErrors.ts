/** Plain Egyptian-Arabic reasons for why the microphone did not work, and what to do about each. */
export type VoiceProblemKind = 'denied' | 'policy' | 'no-device' | 'busy' | 'no-speech' | 'unavailable' | 'insecure'

export const VOICE_MESSAGES: Record<VoiceProblemKind, string> = {
  denied: 'المايك مقفول للموقع. اضغط أيقونة القفل جنب العنوان واسمح بالميكروفون، وجرّب تاني.',
  policy: 'الموقع نفسه مانع المايك (إعداد في السيرفر). بلّغ الإدارة، وفي الوقت ده اكتب سؤالك.',
  'no-device': 'مش لاقي ميكروفون على الجهاز ده. وصّل واحد أو اكتب سؤالك.',
  busy: 'المايك مشغول في تطبيق تاني. اقفله وجرّب تاني.',
  'no-speech': 'ما سمعتش كلام واضح، قرّب من المايك وجرّب تاني.',
  unavailable: 'الكتابة بالصوت مش شغالة دلوقتي، اكتب سؤالك.',
  insecure: 'المايك بيشتغل بس على اتصال آمن (https).',
}

/** True when the page's own Permissions-Policy forbids the microphone (the server header), not the person. */
export function microphoneBlockedByPolicy(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): boolean {
  const policy = (doc as unknown as { permissionsPolicy?: { allowsFeature(name: string): boolean }; featurePolicy?: { allowsFeature(name: string): boolean } } | undefined)
  const api = policy?.permissionsPolicy ?? policy?.featurePolicy
  try { return api ? !api.allowsFeature('microphone') : false } catch { return false }
}

/** Maps a getUserMedia rejection (or a SpeechRecognition error code) to a problem kind. */
export function classifyVoiceError(error: unknown, doc?: Document): VoiceProblemKind {
  const name = typeof error === 'string' ? error : (error as { name?: string; error?: string } | null)?.name ?? (error as { error?: string } | null)?.error ?? ''
  if (name === 'NotAllowedError' || name === 'not-allowed' || name === 'service-not-allowed' || name === 'SecurityError') return microphoneBlockedByPolicy(doc) ? 'policy' : 'denied'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'audio-capture') return 'no-device'
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy'
  if (name === 'no-speech') return 'no-speech'
  return 'unavailable'
}
