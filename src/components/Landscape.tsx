import { memo, useLayoutEffect, useRef } from 'react'
import type { SceneId } from '../model.ts'

// Miniature screen prints for the six field recordings. All geometry is seeded
// and drawn once, independently of the audio clock.
function landscape(canvas: HTMLCanvasElement, id: SceneId) {
  const g = canvas.getContext('2d')!
  const w = 960,
    h = 430
  canvas.width = w
  canvas.height = h
  let seed = 47 + id.charCodeAt(0) * 73 + id.charCodeAt(2)
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const rand = (a: number, b: number) => a + (b - a) * random()
  const { PI, floor, abs, pow } = Math
  function gradient(stops: string[], high = h) {
    const c = g.createLinearGradient(0, 0, 0, high)
    stops.forEach((color, i) => c.addColorStop(i / (stops.length - 1), color))
    return c
  }
  function sky(colors: string[], high = h) {
    g.fillStyle = gradient(colors, high)
    g.fillRect(0, 0, w, h)
  }
  function dot(x: number, y: number, r: number, color: string) {
    g.fillStyle = color
    g.beginPath()
    g.arc(x, y, r, 0, 2 * PI)
    g.fill()
  }
  function sun(x: number, y: number, r: number, color: string, glow: string) {
    const halo = g.createRadialGradient(x, y, r * 0.15, x, y, r * 2.8)
    halo.addColorStop(0, glow)
    halo.addColorStop(1, 'transparent')
    g.save()
    g.globalCompositeOperation = 'screen'
    g.fillStyle = halo
    g.fillRect(0, 0, w, h)
    g.restore()
    dot(x, y, r, color)
  }
  function stroke(x: number, y: number, x2: number, y2: number, color: string, size = 1) {
    g.lineWidth = size
    g.strokeStyle = color
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x2, y2)
    g.stroke()
  }
  function polygon(coords: number[][], color: string) {
    g.fillStyle = color
    g.beginPath()
    for (const [x, y] of coords) g.lineTo(x, y)
    g.closePath()
    g.fill()
  }
  function pine(x: number, y: number, size: number, color: string) {
    g.save()
    g.translate(x, y)
    g.rotate(rand(-0.03, 0.03))
    const wide = rand(0.088, 0.167)
    g.fillStyle = color
    g.fillRect(-size * 0.009, -size, size * 0.018, size * 1.04)
    const branches = Math.max(9, floor(size * 0.16))
    for (let i = 0; i < branches; i++) {
      const scale = i / branches
      const top = -size * (1 - 0.86 * scale)
      const reach = size * wide * pow(scale, 0.64)
      polygon(
        [
          [0, top - size * 0.09],
          [rand(0.62, 1.18) * reach, top + rand(0, 0.052) * size],
          [reach * 0.24, top],
          [0, top + size * 0.09],
          [-reach * 0.48, top + 0.009 * size],
          [-rand(0.5, 1.16) * reach, top + rand(0, 0.062) * size],
        ],
        color
      )
    }
    g.restore()
  }
  function profile(bases: number[], rough: number, spacing = 1) {
    const values: number[] = []
    const levels = Array.from({ length: 9 }, (_, l) => {
      const freq = 2 ** l
      const row = Array.from({ length: freq * 5 + 1 }, () => rand(-1, 1))
      return { freq, row }
    })
    for (let x = 0; x <= w; x += spacing) {
      const p = ((bases.length - 1) * x) / w,
        i = Math.min(bases.length - 2, Math.floor(p)),
        f = p - i
      let y = bases[i] * (1 - f) + bases[i + 1] * f
      for (const { freq, row } of levels) {
        const q = (x / w) * freq * 4,
          k = Math.floor(q),
          z = q - k
        y += (rough * (row[k] * (1 - z) + row[k + 1] * z)) / freq ** 0.82
      }
      values.push(y)
    }
    return values
  }
  function ridge(bases: number[], color: string, rough = 20, trees = 0) {
    const points = profile(bases, rough)
    polygon([[0, h], ...points.map((y, x) => [x, y]), [w, h]], color)
    if (trees > 0)
      for (let x = 0; x < w; x += Math.max(1, floor(rand(0.027, 0.11) * trees)))
        pine(x, points[x] + 4, trees * rand(0.23, 1.05), color)
    return points
  }
  function flock(x: number, y: number, n: number, color: string) {
    for (let i = 0; i < n; i++) {
      const sx = x + rand(-115, 115),
        sy = y + rand(-47, 47)
      const span = rand(6, 18)
      g.save()
      g.translate(sx, sy)
      g.rotate(rand(-0.52, 0.46))
      g.fillStyle = color
      g.beginPath()
      g.moveTo(-span, -0.42 * span)
      g.quadraticCurveTo(-0.35 * span, -0.67 * span, 0, -0.1 * span)
      g.quadraticCurveTo(0.41 * span, -0.66 * span, span, -0.46 * span)
      g.quadraticCurveTo(0.38 * span, -0.33 * span, 0, 0.1 * span)
      g.quadraticCurveTo(-0.37 * span, -0.35 * span, -span, -0.42 * span)
      g.fill()
      g.restore()
    }
  }
  function haze(x: number, y: number, r: number, col: string, flat = 0.23) {
    g.save()
    g.translate(x, y)
    g.scale(1, flat)
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, r)
    halo.addColorStop(0, col)
    halo.addColorStop(1, 'transparent')
    g.globalCompositeOperation = 'screen'
    g.fillStyle = halo
    g.fillRect(-r, -r, r * 2, r * 2)
    g.restore()
  }
  function stars(count: number) {
    for (let i = 0; i < count; i++) {
      const x = random() * w,
        y = random() * h * 0.7
      const r = rand(0.2, 1.48)
      dot(x, y, r, 'rgba(255,247,207,' + rand(0.25, 0.9) + ')')
      if (r > 1.4 && random() > 0.49) {
        stroke(x - 4, y, x + 4, y, '#fff9dd92', 1)
        stroke(x, y - 5, x, y + 5, '#fff9dd92', 1)
      }
    }
  }
  if (id === 'rain') {
    sky(['#41596d', '#809aa9', '#c5cfc9', '#537480'])
    ridge([155, 123, 98, 170, 215, 154, 96, 140], '#708997', 21, 16)
    haze(620, 176, 460, '#c9d4d9ab', 0.38)
    ridge([115, 143, 191, 236, 172, 186, 162], '#506f79', 18, 39)
    haze(429, 215, 540, '#b9cfd5bd', 0.25)
    ridge([274, 239, 288, 225, 239, 198, 154], '#2b4b57', 19, 60)
    haze(193, 280, 495, '#b7c8d1ac', 0.3)
    ridge([225, 300, 344, 333, 287, 292, 233], '#172e3a', 16, 92)
    for (let i = 0; i < 18; i++) pine(rand(669, 989), rand(376, 440), rand(118, 318), '#0f2832')
    for (let i = 0; i < 1500; i++) {
      const x = random() * w,
        y = random() * h,
        len = rand(5, 58)
      stroke(x, y, x - len * 0.24, y + len, 'rgba(207,233,241,' + rand(0.05, 0.4) + ')', rand(0.4, 1.54))
    }
  }
  if (id === 'ocean') {
    const horizon = 224
    sky(['#8098a0', '#ebbc98', '#ffcf99'], horizon)
    sun(564, 143, 62, '#fff3c4', '#ffba6399')
    for (let i = 0; i < 68; i++) {
      const x = rand(-100, 960),
        y = rand(79, 191)
      stroke(x, y, x + rand(14, 179), y, 'rgba(255,223,185,' + rand(0.13, 0.37) + ')', rand(0.8, 3.4))
    }
    ridge([172, 162, 177, 199, 212, 240, 220, 199, 167, 161, 141], '#727f80', 5)
    ridge([182, 203, 211, 224, 242, 240, 233, 224, 202, 193, 163], '#37535c', 4)
    const sea = g.createLinearGradient(0, horizon, 0, h)
    sea.addColorStop(0, '#6d9da1')
    sea.addColorStop(1, '#173f4c')
    g.fillStyle = sea
    g.fillRect(0, horizon, w, h - horizon)
    for (let i = 0; i < 4000; i++) {
      const x = rand(-48, w),
        y = rand(horizon, h),
        z = (y - horizon) / (h - horizon)
      const bright = abs(x + 17 - 564) < (random() + 0.12) * (59 + z * 46)
      stroke(
        x,
        y,
        x + rand(4, 59) * (z + 0.34),
        y,
        bright
          ? 'rgba(255,213,154,' + rand(0.25, 0.84) + ')'
          : random() < 0.5
            ? '#b9e0d652'
            : '#16384569',
        rand(0.4, 2.2) * (0.71 + z * 1.6)
      )
    }
    flock(348, 112, 7, '#403939')
    polygon(
      [
        [563, 430],
        [763, 371],
        [805, 318],
        [823, 333],
        [871, 303],
        [929, 341],
        [970, 292],
        [970, 430],
      ],
      '#162d35'
    )
  }
  if (id === 'forest') {
    sky(['#b2bb80', '#ffdeb0', '#e5be80', '#697950'])
    sun(614, 156, 66, '#fff1bb', '#ffe2998e')
    ridge([107, 129, 200, 196, 185, 133, 108], '#9fa36e', 17, 34)
    ridge([174, 195, 199, 244, 269, 256, 190, 162], '#818e61', 12, 58)
    haze(597, 251, 439, '#f6d8a0aa')
    ridge([218, 280, 273, 306, 326, 294, 206], '#475f49', 24, 70)
    ridge([304, 354, 333, 385, 351, 295, 310], '#30483d', 19, 136)
    for (let i = 0; i < 47; i++) {
      const x = rand(-40, 980)
      if (x > 452 && x < 755) continue
      pine(x, rand(403, 483), rand(110, 405), '#213a31')
    }
    for (let i = 0; i < 13; i++) {
      const x = rand(542, 687),
        width = rand(6, 26)
      polygon(
        [
          [x, 134],
          [x + width, 145],
          [x - rand(100, 260), 430],
          [x - rand(160, 380), 430],
        ],
        '#ffe2ab0a'
      )
    }
    flock(487, 116, 5, '#475644')
  }
  if (id === 'night') {
    sky(['#151b3d', '#464369', '#9a7291', '#e99776', '#634e69'])
    stars(440)
    sun(633, 117, 47, '#fff2c7', '#ffd4844d')
    ridge([156, 191, 232, 189, 169, 240, 224, 171, 184], '#574e74', 14)
    ridge([177, 216, 256, 295, 257, 256, 214, 167], '#353553', 16, 17)
    ridge([286, 298, 306, 331, 307, 284, 236], '#20243e', 15, 43)
    ridge([329, 378, 338, 399, 384, 345, 284], '#11192c', 14, 49)
    for (let i = 0; i < 17; i++) pine(rand(725, 1010), rand(408, 451), rand(177, 340), '#101627')
    for (let i = 0; i < 44; i++) {
      const x = rand(249, 775),
        y = rand(268, 432)
      dot(x, y, rand(0.8, 2.1), '#f9d98d')
      haze(x, y, rand(4, 15), '#f1b64075', 1)
    }
  }
  if (id === 'wind') {
    sky(['#63849e', '#b3c6ce', '#f7dec5', '#f1c4a8'])
    for (let i = 0; i < 128; i++) {
      const y = rand(18, 202),
        x = rand(-250, 976),
        d = rand(25, 460)
      stroke(x, y, x + d, y - d * 0.064, 'rgba(255,240,225,' + rand(0.03, 0.23) + ')', rand(0.7, 4))
    }
    const far = profile([179, 109, 155, 91, 163, 122, 211, 221, 114, 183, 172, 109, 210], 31)
    polygon([[0, h], ...far.map((y, x) => [x, y]), [w, h]], '#a4adba')
    const high = [218, 204, 139, 183, 232, 135, 61, 185, 162, 214, 172]
    const mountains = ridge(high, '#566c85', 23)
    for (let x = 0; x < w; x += 3) {
      const gap = mountains[x] - mountains[Math.min(w, x + 23)]
      const extent = rand(4, 23) + Math.max(0, gap) * 2.7 + 12
      polygon(
        [
          [x, mountains[x]],
          [x + 5, mountains[x + 3] ?? mountains[x]],
          [x - extent * 0.61, mountains[x] + extent],
        ],
        gap > 0 ? '#f9ede5df' : '#c2cad5af'
      )
    }
    haze(604, 260, 475, '#bed2e1ae', 0.17)
    ridge([256, 231, 265, 310, 237, 294, 251, 238, 202], '#344961', 23)
    ridge([244, 276, 303, 337, 345, 301, 332, 252], '#172c3f', 20, 35)
    flock(284, 167, 4, '#273040')
  }
  if (id === 'fire') {
    sky(['#3e2938', '#a04135', '#ed753d', '#ffc771'])
    stars(174)
    ridge([163, 208, 196, 239, 206, 198, 146], '#8d3930', 20, 47)
    ridge([185, 258, 281, 309, 292, 229, 208], '#572127', 18, 71)
    ridge([280, 289, 339, 327, 304, 311, 260], '#331c21', 14, 90)
    for (let i = 0; i < 22; i++) {
      const x = rand(-20, 996)
      if (!(x > 408 && x < 765)) pine(x, rand(413, 475), rand(150, 390), '#25191d')
    }
    const x = 585
    haze(x, 332, 297, '#ff5517ca', 0.9)
    const tongue = (x: number, y: number, width: number, tall: number, col: string) => {
      g.fillStyle = col
      g.beginPath()
      g.moveTo(x - width, y)
      g.bezierCurveTo(
        x - width * 1.6,
        y - 0.34 * tall,
        x + 0.34 * width,
        y - 0.4 * tall,
        x - 0.32 * width,
        y - tall
      )
      g.bezierCurveTo(x + width, y - 0.62 * tall, x + 0.18 * width, y - 0.46 * tall, x + width, y)
      g.closePath()
      g.fill()
    }
    for (let i = 0; i < 21; i++) {
      const xx = rand(-84, 84)
      tongue(
        x + xx,
        351,
        rand(15, 46),
        rand(115, 294) * (1 - abs(xx) / 122),
        i < 7 ? '#ed4817' : '#ff8a23'
      )
    }
    for (let i = 0; i < 18; i++) tongue(x + rand(-44, 44), 349, rand(14, 36), rand(62, 164), '#ffd053')
    tongue(x, 352, 42, 125, '#fff4a9')
    ridge([368, 340, 375, 351, 363, 342, 369, 310], '#24171a', 17)
    stroke(x - 136, 393, x + 117, 329, '#381a12', 30)
    stroke(x + 115, 390, x - 108, 318, '#281413', 34)
    stroke(x + 112, 373, x - 104, 301, '#ad401c', 3)
    for (let i = 0; i < 126; i++) {
      const xx = x + rand(-161, 161),
        y = random() * 377
      stroke(
        xx,
        y,
        xx + rand(-3, 3),
        y + rand(1, 11),
        random() > 0.52 ? '#ffc668' : '#ff7026',
        rand(0.8, 3)
      )
    }
  }
  const image = g.getImageData(0, 0, w, h)
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() + random() + random() - 1.5) * 21
    for (let c = 0; c < 3; c++) image.data[i + c] += grain
  }
  g.putImageData(image, 0, 0)
}
export const Landscape = memo(function Landscape({ id }: { id: SceneId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    landscape(ref.current!, id)
  }, [id])
  return <canvas aria-hidden="true" ref={ref} className="landscape" />
})
