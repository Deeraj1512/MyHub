// Produce the final MyHub profile pic from the AI-generated icon.
// The source is a rounded-square icon on a white canvas. Instead of guessing
// the icon's geometry, flood-fill white pixels connected to the canvas border
// and turn them transparent -> exact silhouette, zero white residue.
const sharp = require('sharp')

const SRC = '/home/z/my-project/scripts/hub-icon-v2-raw.png'
const DST = '/home/z/my-project/public/hub-icon-default.png'
const W = 1024
const H = 1024

async function main() {
  const { data, info } = await sharp(SRC)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const px = data // RGBA
  const idx = (x, y) => (y * info.width + x) * 4
  const isWhiteish = (i) => px[i] > 228 && px[i + 1] > 228 && px[i + 2] > 228

  // BFS flood fill from every border pixel that is white-ish
  const visited = new Uint8Array(info.width * info.height)
  const stack = []
  const tryPush = (x, y) => {
    if (x < 0 || y < 0 || x >= info.width || y >= info.height) return
    const p = y * info.width + x
    if (visited[p]) return
    const i = p * 4
    if (!isWhiteish(i)) return
    visited[p] = 1
    stack.push(x, y)
  }
  for (let x = 0; x < info.width; x++) {
    tryPush(x, 0)
    tryPush(x, info.height - 1)
  }
  for (let y = 0; y < info.height; y++) {
    tryPush(0, y)
    tryPush(info.width - 1, y)
  }
  while (stack.length) {
    const y = stack.pop()
    const x = stack.pop()
    tryPush(x + 1, y)
    tryPush(x - 1, y)
    tryPush(x, y + 1)
    tryPush(x, y - 1)
  }

  // Soften the cut: any pixel adjacent to a removed one that is still fairly
  // bright gets partial alpha (kills the anti-aliasing halo).
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const p = y * info.width + x
      if (visited[p]) {
        px[p * 4 + 3] = 0
        continue
      }
      const i = p * 4
      const nearRemoved =
        (x > 0 && visited[p - 1]) ||
        (x < info.width - 1 && visited[p + 1]) ||
        (y > 0 && visited[p - info.width]) ||
        (y < info.height - 1 && visited[p + info.width])
      if (nearRemoved && px[i] > 190 && px[i + 1] > 190 && px[i + 2] > 190) {
        const lum = (px[i] + px[i + 1] + px[i + 2]) / 3
        px[i + 3] = Math.max(0, Math.min(255, Math.round((255 - lum) * 4)))
      }
    }
  }

  const cut = await sharp(px, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toBuffer()

  // Trim transparent margins so the artwork fills the 512 canvas edge-to-edge
  const trimmed = await sharp(cut).trim({ threshold: 8 }).toBuffer()

  await sharp(trimmed)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(DST)

  const out = await sharp(DST).metadata()
  const fs = require('fs')
  const kb = (fs.statSync(DST).size / 1024).toFixed(1)
  console.log(`OK ${out.width}x${out.height} ${out.format} alpha=${out.hasAlpha}, ${kb} KB -> ${DST}`)
}

main().catch((e) => {
  console.error('FAILED:', e.message)
  process.exit(1)
})
