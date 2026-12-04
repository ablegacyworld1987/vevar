/** Receipt photos: shrunk on the phone before they are encrypted and stored. Nothing leaves the device. */

const MAX_SIDE = 1600
const QUALITY = 0.72

/** The size a photo is drawn at so that its longer side is at most `max`. Never enlarges. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) }
}

/**
 * A phone photo (often 3–6 MB) as a JPEG of a few hundred KB, upright and readable.
 * Falls back to the original file if the browser cannot decode it.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const { w, h } = fitWithin(bmp.width, bmp.height)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.fillStyle = '#fff' // transparent PNGs become white, not black
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', QUALITY))
    if (!out) throw new Error('no blob')
    return out.size < file.size || file.type !== 'image/jpeg' ? out : file
  } catch {
    return file
  }
}
