// Kóty a měření: SVG překryv nad výkresem. Body jsou v souřadnicích výkresu, velikost textu
// je v pixelech obrazovky, takže se při oddálení nezmenší. Výkres se nemění.
import { AcApRasterImageConvertor } from '@mlightcad/cad-simple-viewer'
import { AcGeBox2d } from '@mlightcad/data-model'

const SVG = 'http://www.w3.org/2000/svg'
const METERS = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 7: 1000 }
const NAMES = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km' }

export function createDimensions({ manager, svg, stage, unitSelect }) {
  const items = []
  let preview = null
  let pointer = null
  let lastKey = ''
  let dirty = true

  const view = () => manager.curView
  const scr = (p) => view().worldToScreen(p)

  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect()
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top }
    if (preview) dirty = true
  }, true)

  // ------------------------------------------------------------ formátování
  const num = (v, d) => v.toLocaleString('cs-CZ', { minimumFractionDigits: d, maximumFractionDigits: d })

  function units() {
    const drawing = manager.curDocument.database.insunits
    const shown = unitSelect.value === 'auto' ? drawing : Number(unitSelect.value)
    if (!METERS[drawing]) return { factor: 1, name: METERS[shown] && unitSelect.value !== 'auto' ? NAMES[shown] : 'j.', known: false }
    return { factor: METERS[drawing] / METERS[shown], name: NAMES[shown], known: true }
  }

  // Ve výkresovém prostoru (layoutu) jsou souřadnice v milimetrech papíru. Leží-li měřené body
  // ve výřezu, přepočte se hodnota jeho měřítkem na skutečný rozměr (výřez 1:50 => ×50).
  function spaceScale(pts) {
    const database = manager.curDocument.database
    const active = view().activeLayoutBtrId
    if (!active || active === database.tables.blockTable.modelSpace.objectId) return { k: 1, paper: false }
    let best = null
    for (const space of database.tables.blockTable.newIterator()) {
      if (space.objectId !== active) continue
      for (const e of space.newIterator()) {
        if (e.type !== 'Viewport' || e.number === 1 || !(e.height > 0 && e.viewHeight > 0)) continue
        const c = e.centerPoint
        const inside = pts.every((p) => Math.abs(p.x - c.x) <= e.width / 2 && Math.abs(p.y - c.y) <= e.height / 2)
        const area = e.width * e.height
        if (inside && (!best || area < best.area)) best = { area, k: e.viewHeight / e.height }
      }
    }
    return best ? { k: best.k, paper: false, viewport: true } : { k: 1, paper: true }
  }

  const paperNote = (s) => (s.paper ? ' (na papíře)' : '')

  function fmtLength(raw) {
    const u = units()
    const value = raw * u.factor
    const decimals = u.name === 'mm' ? 0 : u.name === 'cm' ? 1 : 2
    return `${num(value, decimals)} ${u.name}`
  }

  function fmtArea(raw) {
    const u = units()
    if (!u.known) return `${num(raw, 2)} j.²`
    const m2 = raw * METERS[manager.curDocument.database.insunits] ** 2
    return `${num(m2, 2)} m²`
  }

  // ------------------------------------------------------------ kreslení
  function el(name, attrs, parent) {
    const node = document.createElementNS(SVG, name)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    parent?.append(node)
    return node
  }

  const line = (g, a, b) => el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, g)

  function arrow(g, tip, angle) {
    const size = 12
    const p = (a, r) => `${tip.x + Math.cos(a) * r},${tip.y + Math.sin(a) * r}`
    el('polygon', { class: 'arrow', points: `${p(0, 0)} ${p(angle + 0.3, size)} ${p(angle - 0.3, size)}` }, g)
  }

  function label(g, at, text, angle = 0) {
    let deg = (angle * 180) / Math.PI
    if (deg > 90) deg -= 180
    if (deg < -90) deg += 180 // text nikdy vzhůru nohama
    const wrap = el('g', { class: 'label', transform: `translate(${at.x} ${at.y}) rotate(${deg})` }, g)
    const rect = el('rect', { rx: 5 }, wrap)
    const t = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, wrap)
    t.textContent = text
    const box = t.getBBox()
    rect.setAttribute('x', box.x - 7)
    rect.setAttribute('y', box.y - 3)
    rect.setAttribute('width', box.width + 14)
    rect.setAttribute('height', box.height + 6)
    return wrap
  }

  // Zarovnaná kóta: vynášecí čáry, kótovací čára odsazená do bodu "place", šipky a hodnota.
  function drawDim(g, [a, b], place) {
    const A = scr(a)
    const B = scr(b)
    const length = Math.hypot(B.x - A.x, B.y - A.y) || 1
    const nx = -(B.y - A.y) / length
    const ny = (B.x - A.x) / length
    const P = place
    const offset = (P.x - A.x) * nx + (P.y - A.y) * ny
    const A2 = { x: A.x + nx * offset, y: A.y + ny * offset }
    const B2 = { x: B.x + nx * offset, y: B.y + ny * offset }
    const over = offset >= 0 ? 8 : -8
    line(g, A, { x: A2.x + nx * over, y: A2.y + ny * over })
    line(g, B, { x: B2.x + nx * over, y: B2.y + ny * over })
    line(g, A2, B2)
    const angle = Math.atan2(B2.y - A2.y, B2.x - A2.x)
    arrow(g, A2, angle)
    arrow(g, B2, angle + Math.PI)
    const space = spaceScale([a, b])
    const value = fmtLength(Math.hypot(b.x - a.x, b.y - a.y) * space.k) + paperNote(space)
    const mid = { x: (A2.x + B2.x) / 2, y: (A2.y + B2.y) / 2 }
    // krátká kóta: text vedle čáry, aby nezakryl šipky
    if (length < value.length * 10 + 40) label(g, { x: mid.x + nx * (over >= 0 ? 18 : -18), y: mid.y + ny * (over >= 0 ? 18 : -18) }, value, angle)
    else label(g, mid, value, angle)
  }

  function drawArea(g, pts, closed) {
    const s = pts.map(scr)
    const points = s.map((p) => `${p.x},${p.y}`).join(' ')
    if (s.length > 2) el('polygon', { class: 'area', points }, g)
    else el('polyline', { points }, g)
    if (pts.length < 3) return
    let area = 0
    let perimeter = 0
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      const q = pts[(i + 1) % pts.length]
      area += (p.x - pts[0].x) * (q.y - pts[0].y) - (q.x - pts[0].x) * (p.y - pts[0].y)
      perimeter += Math.hypot(q.x - p.x, q.y - p.y)
    }
    const c = s.reduce((acc, p) => ({ x: acc.x + p.x / s.length, y: acc.y + p.y / s.length }), { x: 0, y: 0 })
    const space = spaceScale(pts)
    label(g, c, fmtArea((Math.abs(area) / 2) * space.k ** 2) + paperNote(space))
    if (closed) label(g, { x: c.x, y: c.y + 28 }, `obvod ${fmtLength(perimeter * space.k)}`)
  }

  function drawAngle(g, [a, v, b]) {
    const [A, V, B] = [a, v, b].map(scr)
    line(g, V, A)
    line(g, V, B)
    const u = { x: a.x - v.x, y: a.y - v.y }
    const w = { x: b.x - v.x, y: b.y - v.y }
    const deg = (Math.atan2(Math.abs(u.x * w.y - u.y * w.x), u.x * w.x + u.y * w.y) * 180) / Math.PI
    const a1 = Math.atan2(A.y - V.y, A.x - V.x)
    const a2 = Math.atan2(B.y - V.y, B.x - V.x)
    let sweep = a2 - a1
    while (sweep <= -Math.PI) sweep += 2 * Math.PI
    while (sweep > Math.PI) sweep -= 2 * Math.PI
    const r = Math.min(50, Math.hypot(A.x - V.x, A.y - V.y), Math.hypot(B.x - V.x, B.y - V.y))
    const at = (ang, rad) => ({ x: V.x + Math.cos(ang) * rad, y: V.y + Math.sin(ang) * rad })
    const points = Array.from({ length: 25 }, (_, i) => at(a1 + (sweep * i) / 24, r))
    el('polyline', { points: points.map((p) => `${p.x},${p.y}`).join(' ') }, g)
    label(g, at(a1 + sweep / 2, r + 26), `${num(deg, 1)}°`)
  }

  function draw(item, isPreview) {
    const g = el('g', { class: isPreview ? 'dim preview' : 'dim', 'data-type': item.type }, svg)
    const cursor = isPreview && pointer
    if (item.type === 'dim') {
      const place = item.place ? scr(item.place) : pointer
      if (place) drawDim(g, item.pts, place)
    } else if (item.type === 'line') {
      const s = item.pts.map(scr)
      if (cursor) s.push(pointer)
      el('polyline', { points: s.map((p) => `${p.x},${p.y}`).join(' ') }, g)
    } else if (item.type === 'area') {
      const pts = cursor ? [...item.pts, view().screenToWorld(pointer)] : item.pts
      drawArea(g, pts, !isPreview)
    } else drawAngle(g, item.pts)
  }

  function render() {
    svg.textContent = ''
    for (const item of items) draw(item, false)
    if (preview) draw(preview, true)
  }

  // Překreslit jen při změně pohledu nebo měření.
  function loop() {
    try {
      const o = scr({ x: 0, y: 0 })
      const e = scr({ x: 1000, y: 1000 })
      const key = `${o.x.toFixed(2)},${o.y.toFixed(2)},${e.x.toFixed(2)},${e.y.toFixed(2)}`
      if (dirty || key !== lastKey) { lastKey = key; dirty = false; render() }
    } catch { /* výkres se právě načítá */ }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)

  // ------------------------------------------------------------ export
  const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('obrázek nelze sestavit'))
    img.src = src
  })

  // Aktuální pohled = výkres (snímek z jádra) + kóty (SVG překryv).
  async function capturePng() {
    const width = svg.clientWidth
    const height = svg.clientHeight
    const a = view().screenToWorld({ x: 0, y: 0 })
    const b = view().screenToWorld({ x: width, y: height })
    const bounds = new AcGeBox2d().expandByPoint(a).expandByPoint(b)
    const scale = window.devicePixelRatio || 1
    const drawing = await new AcApRasterImageConvertor('png').captureToDataUrl(bounds, Math.round(Math.max(width, height) * scale))
    if (!drawing) throw new Error('snímek výkresu se nepodařil')
    const out = document.createElement('canvas')
    out.width = Math.round(width * scale)
    out.height = Math.round(height * scale)
    const ctx = out.getContext('2d')
    ctx.drawImage(await loadImage(drawing), 0, 0, out.width, out.height)
    const clone = svg.cloneNode(true)
    clone.setAttribute('width', width)
    clone.setAttribute('height', height)
    const style = el('style', {}, clone)
    style.textContent = '.dim line,.dim polyline,.dim polygon{stroke:#EE7F22;stroke-width:2;fill:none}' +
      '.dim .arrow{fill:#EE7F22;stroke:none}.dim .area{fill:rgba(238,127,34,.18)}' +
      '.dim .label rect{fill:#fff;stroke:#EE7F22;stroke-width:1.5}.dim .label text{fill:#111;font:700 16px Segoe UI,sans-serif}'
    const markup = new XMLSerializer().serializeToString(clone)
    ctx.drawImage(await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)), 0, 0, out.width, out.height)
    return out.toDataURL('image/png')
  }

  async function savePng() {
    const link = document.createElement('a')
    link.href = await capturePng()
    link.download = 'vykres.png'
    link.click()
  }

  return {
    spaceScale,
    items,
    add(item) { items.push(item); dirty = true },
    undo() { items.pop(); dirty = true },
    clear() { items.length = 0; preview = null; dirty = true },
    setPreview(item) { preview = item; dirty = true },
    refresh() { dirty = true },
    savePng,
    capturePng,
  }
}
