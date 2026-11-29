/** Preparing pictures and PDF pages in the browser before they are uploaded. */
export const MAX_SIDE = 2000
export const MAX_UPLOAD_BYTES = 2.8 * 1024 * 1024
export const MAX_PDF_PAGES = 20
/** Width, in board units, a new picture takes. */
export const PLACED_WIDTH = 700

export type Picture = { blob: Blob; width: number; height: number }

const toBlob = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((resolve, reject) =>
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('تعذر تجهيز الصورة.'))), 'image/jpeg', quality))

/** Re-encodes on white as a JPEG small enough to share. */
export async function compress(canvas: HTMLCanvasElement): Promise<Picture> {
  for (const quality of [0.85, 0.7, 0.5, 0.35]) {
    const blob = await toBlob(canvas, quality)
    if (blob.size <= MAX_UPLOAD_BYTES) return { blob, width: canvas.width, height: canvas.height }
  }
  throw new Error('الصورة كبيرة جدًا حتى بعد ضغطها.')
}

function whiteCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width)
  canvas.height = Math.round(height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('متصفحك لا يدعم تجهيز الصور.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return { canvas, ctx }
}

async function fromImage(file: Blob): Promise<Picture> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('تعذر قراءة الصورة.'))
      image.src = url
    })
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
    const { canvas, ctx } = whiteCanvas(image.width * scale, image.height * scale)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await compress(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Each page of a PDF as a picture. The PDF library is loaded only when one is chosen. */
async function fromPdf(file: Blob): Promise<Picture[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false })
  const pdf = await task.promise
  try {
    const pages: Picture[] = []
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PDF_PAGES); n += 1) {
      const page = await pdf.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(2, MAX_SIDE / Math.max(base.width, base.height)) })
      const { canvas, ctx } = whiteCanvas(viewport.width, viewport.height)
      await page.render({ canvasContext: ctx, viewport }).promise
      pages.push(await compress(canvas))
    }
    return pages
  } finally {
    await task.destroy()
  }
}

export async function preparePictures(file: File): Promise<Picture[]> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) return await fromPdf(file)
  if (!file.type.startsWith('image/')) throw new Error('اختر صورة أو ملف PDF.')
  return [await fromImage(file)]
}
