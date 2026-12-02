import { useEffect, useState } from 'react'

/** 책에 지정된 표지 그림 파일을 받아 온다. 다 받기 전이나 지정이 없으면 null. */
export function usePicture(url?: string) {
  const [loaded, setLoaded] = useState<{ url: string; image: HTMLImageElement } | null>(null)
  useEffect(() => {
    if (!url) return
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (!cancelled) setLoaded({ url, image })
    }
    image.src = url
    return () => {
      cancelled = true
    }
  }, [url])
  return loaded && loaded.url === url ? loaded.image : null
}
