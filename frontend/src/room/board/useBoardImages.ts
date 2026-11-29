import { useCallback, useEffect, useRef, useState } from 'react'
import type { LiveApi } from '../live/liveApi'
import type { ImageSource } from './render'

/** Loads the board's pictures once; `loaded` changes whenever another one is ready to draw. */
export function useBoardImages(api: LiveApi) {
  const cache = useRef(new Map<string, HTMLImageElement | 'loading' | 'failed'>())
  const urls = useRef<string[]>([])
  const [loaded, setLoaded] = useState(0)

  useEffect(() => () => { for (const url of urls.current) URL.revokeObjectURL(url) }, [])

  const load = useCallback((assetId: string) => {
    cache.current.set(assetId, 'loading')
    void api.readImage(assetId).then((blob) => {
      const url = URL.createObjectURL(blob)
      urls.current.push(url)
      const image = new Image()
      image.onload = () => { cache.current.set(assetId, image); setLoaded((n) => n + 1) }
      image.onerror = () => cache.current.set(assetId, 'failed')
      image.src = url
    }).catch(() => cache.current.set(assetId, 'failed'))
  }, [api])

  const source: ImageSource = useCallback((assetId) => {
    const known = cache.current.get(assetId)
    if (known === undefined) load(assetId)
    return typeof known === 'object' ? known : null
  }, [load])

  return { source, loaded }
}
