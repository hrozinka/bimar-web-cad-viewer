// BIMař CAD prohlížeč – DWG/DXF přímo v prohlížeči (soubor se nikam neodesílá).
import { AcApDocManager, AcApLayerService, AcEdPromptPointOptions, AcEdPromptStatus } from '@mlightcad/cad-simple-viewer'
import { AcDbDatabaseConverterManager, AcDbFileType, AcGeBox2d } from '@mlightcad/data-model'
import { AcDbLibreDwgConverter } from '@mlightcad/libredwg-converter'
import { createDimensions } from './dims.js'

const $ = (s) => document.querySelector(s)
const workers = new URL('./workers/', document.baseURI).href
const workerUrl = (name) => `${workers}${name}?v=${__BUILD_ID__}`

AcDbDatabaseConverterManager.instance.register(
  AcDbFileType.DWG,
  new AcDbLibreDwgConverter({ convertByEntityType: false, useWorker: true, parserWorkerUrl: workerUrl('libredwg-parser-worker.js') }),
)

let manager = null
let dims = null

function getManager() {
  if (!manager) {
    manager = AcApDocManager.createInstance({
      container: $('#cad'),
      autoResize: true,
      simpleUi: false,
      webworkerFileUrls: { mtextRender: workerUrl('mtext-renderer-worker.js'), dwgParser: workerUrl('libredwg-parser-worker.js') },
    })
    dims = createDimensions({ manager, svg: $('#overlay'), stage: $('#stage'), unitSelect: $('#units') })
    window.__viewer = { manager, dims } // pro ladění a automatické testy
  }
  return manager
}

const database = () => manager.curDocument.database
const status = (text) => { $('#status').textContent = text }

async function openFile(file) {
  if (!file) return
  if (!/\.(dwg|dxf)$/i.test(file.name)) { status('Vyberte soubor DWG nebo DXF.'); return }
  $('#welcome').hidden = true
  $('#busy').hidden = false
  $('#busy-text').textContent = `Načítám ${file.name}…`
  try {
    stopTool()
    const m = getManager()
    const ok = await m.openDocument(file.name, await file.arrayBuffer(), { minimumChunkSize: 1000 })
    if (!ok) throw new Error('soubor se nepodařilo zpracovat')
    dims.clear()
    document.title = `${file.name} · CAD prohlížeč BIMař.cz`
    document.querySelectorAll('header button[disabled]').forEach((b) => { b.disabled = false })
    fillLayers()
    const paper = m.curView.activeLayoutBtrId !== database().tables.blockTable.modelSpace.objectId
    if (paper) setTimeout(fitView, 1200) // až jádro dokončí úvodní nastavení kamery
    status(paper
      ? `Otevřeno: ${file.name} · výkresový prostor (layout): kóty ve výřezu ukazují skutečné rozměry`
      : `Otevřeno: ${file.name}`)
  } catch (error) {
    console.error(error)
    status(`Výkres ${file.name} nelze otevřít: ${error.message || error}. Soubor může být poškozený nebo v nepodporované verzi.`)
    $('#welcome').hidden = false
  } finally {
    $('#busy').hidden = true
  }
}

// Celý výkres. V layoutu jádro neumí pohled samo vycentrovat, proto se přiblíží na výřezy.
function fitView() {
  const active = manager.curView.activeLayoutBtrId
  const table = database().tables.blockTable
  if (active !== table.modelSpace.objectId) {
    const box = new AcGeBox2d()
    let found = false
    for (const space of table.newIterator()) {
      if (space.objectId !== active) continue
      for (const e of space.newIterator()) {
        if (e.type !== 'Viewport' || e.number === 1) continue
        const c = e.centerPoint
        box.expandByPoint({ x: c.x - e.width / 2, y: c.y - e.height / 2 })
        box.expandByPoint({ x: c.x + e.width / 2, y: c.y + e.height / 2 })
        found = true
      }
    }
    if (found) { manager.curView.zoomTo(box, 1.05); return }
  }
  manager.curView.zoomToFitDrawing()
}

// ---------------------------------------------------------------- vrstvy
function layers() {
  return [...database().tables.layerTable.newIterator()].sort((a, b) => a.name.localeCompare(b.name, 'cs'))
}

function fillLayers() {
  const list = $('#layer-list')
  list.textContent = ''
  for (const layer of layers()) {
    const li = document.createElement('li')
    li.dataset.name = layer.name.toLowerCase()
    const label = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = !layer.isOff && !layer.isFrozen
    box.addEventListener('change', () => setLayer(layer, box.checked))
    const swatch = document.createElement('span')
    swatch.className = 'swatch'
    swatch.style.background = layer.color?.cssColor || '#fff'
    const name = document.createElement('span')
    name.textContent = layer.name
    label.append(box, swatch, name)
    li.append(label)
    list.append(li)
  }
}

// Jen zobrazení – soubor se nikdy neukládá.
function setLayer(layer, on) {
  const service = new AcApLayerService(database())
  if (on && layer.isFrozen) service.setLayerFrozen(layer.name, false)
  service.setLayerOn(layer.name, on)
}

function allLayers(on) {
  for (const layer of layers()) setLayer(layer, on)
  fillLayers()
}

// ---------------------------------------------------------------- nástroje
let activeTool = null
let toolRun = 0

function stopTool() {
  toolRun++
  activeTool = null
  if (manager) manager.editor.cancelActiveInput()
  dims?.setPreview(null)
  $('#btn-finish').hidden = true
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.remove('active'))
}

let finishRequested = false

// Dokončení plochy řešíme sami: klávesy Enter/Esc by jinak zachytilo skryté vstupní pole jádra.
function finishArea() {
  if (activeTool !== 'area') return
  finishRequested = true
  manager.editor.cancelActiveInput()
}

async function pick(message, { base, noSnap } = {}) {
  const options = new AcEdPromptPointOptions(message)
  if (base) { options.basePoint = base; options.useBasePoint = true }
  if (noSnap) options.disableOSnap = true
  status(`${message}  (Esc = konec)`)
  const result = await manager.editor.getPoint(options)
  return result.status === AcEdPromptStatus.OK ? result.value : null
}

// je bod p na obrazovce u prvního vrcholu? (klik na první bod uzavře plochu)
function nearFirst(p, first) {
  const a = manager.curView.worldToScreen(p)
  const b = manager.curView.worldToScreen(first)
  return Math.hypot(a.x - b.x, a.y - b.y) < 10
}

const tools = {
  async dim(alive) {
    while (alive()) {
      const a = await pick('Kóta: první bod')
      if (!a || !alive()) return
      dims.setPreview({ type: 'line', pts: [a] })
      const b = await pick('Kóta: druhý bod', { base: a })
      if (!b || !alive()) return
      dims.setPreview({ type: 'dim', pts: [a, b] })
      const c = await pick('Kóta: umístěte kótovací čáru', { noSnap: true })
      if (!c || !alive()) return
      dims.add({ type: 'dim', pts: [a, b], place: c })
      dims.setPreview(null)
    }
  },
  async area(alive) {
    while (alive()) {
      const pts = []
      finishRequested = false
      $('#btn-finish').hidden = true
      for (;;) {
        const p = await pick(pts.length < 3 ? `Plocha: bod ${pts.length + 1}`
          : 'Plocha: další bod; dokončit: Enter, pravé tlačítko nebo klik na první bod', { base: pts.at(-1) })
        if (!alive()) return
        if (!p) {
          if (finishRequested && pts.length >= 3) break
          return
        }
        if (pts.length >= 3 && nearFirst(p, pts[0])) break
        pts.push(p)
        $('#btn-finish').hidden = pts.length < 3
        dims.setPreview({ type: 'area', pts: [...pts] })
      }
      $('#btn-finish').hidden = true
      finishRequested = false
      dims.add({ type: 'area', pts })
      dims.setPreview(null)
    }
  },
  async angle(alive) {
    while (alive()) {
      const a = await pick('Úhel: bod na prvním rameni')
      if (!a || !alive()) return
      const v = await pick('Úhel: vrchol', { base: a })
      if (!v || !alive()) return
      dims.setPreview({ type: 'line', pts: [a, v] })
      const b = await pick('Úhel: bod na druhém rameni', { base: v })
      if (!b || !alive()) return
      dims.add({ type: 'angle', pts: [a, v, b] })
      dims.setPreview(null)
    }
  },
}

async function startTool(name) {
  if (!manager) return
  const again = activeTool === name
  stopTool()
  if (again) { status('Nástroj ukončen.'); return }
  activeTool = name
  const run = ++toolRun
  document.querySelector(`[data-tool="${name}"]`).classList.add('active')
  await new Promise((resolve) => setTimeout(resolve, 0)) // nechat doběhnout zrušený dotaz
  const alive = () => run === toolRun
  try {
    await tools[name](alive)
  } catch (error) {
    console.debug('nástroj ukončen', error)
  }
  if (alive()) { stopTool(); status('Nástroj ukončen.') }
}

// ---------------------------------------------------------------- ovládání
$('#btn-open').addEventListener('click', () => $('#file').click())
$('#btn-upload').addEventListener('click', () => $('#file').click())
$('#file').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = '' })
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => startTool(b.dataset.tool)))
$('#btn-undo').addEventListener('click', () => dims.undo())
$('#btn-clear').addEventListener('click', () => dims.clear())
$('#btn-fit').addEventListener('click', fitView)
$('#btn-layers').addEventListener('click', () => { $('#layers').hidden = !$('#layers').hidden })
$('#btn-png').addEventListener('click', () => dims.savePng())
$('#units').addEventListener('change', () => dims?.refresh())
$('#layers-on').addEventListener('click', () => allLayers(true))
$('#layers-off').addEventListener('click', () => allLayers(false))
$('#layer-search').addEventListener('input', (e) => {
  const q = e.target.value.toLowerCase()
  document.querySelectorAll('#layer-list li').forEach((li) => { li.hidden = !li.dataset.name.includes(q) })
})

// capture fáze: dříve než jádro prohlížeče
window.addEventListener('keydown', (e) => {
  if (!manager || e.target.matches('#layer-search, #units')) return
  const key = e.key.toLowerCase()
  if (activeTool && key === 'escape') { e.stopPropagation(); e.preventDefault(); stopTool(); status('Nástroj ukončen.'); return }
  if (activeTool === 'area' && key === 'enter') { e.stopPropagation(); e.preventDefault(); finishArea(); return }
  if (e.ctrlKey && key === 'z') { e.preventDefault(); dims.undo(); return }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (key === 'd') startTool('dim')
  else if (key === 'a') startTool('area')
  else if (key === 'u') startTool('angle')
  else if (key === 'l') $('#layers').hidden = !$('#layers').hidden
  else if (key === 'home') fitView()
}, true)
$('#btn-finish').addEventListener('click', finishArea)
$('#stage').addEventListener('contextmenu', (e) => {
  if (activeTool !== 'area') return
  e.preventDefault()
  e.stopPropagation()
  finishArea()
}, true)

const stage = $('#stage')
stage.addEventListener('dragover', (e) => { e.preventDefault(); $('#welcome').classList.add('drag') })
stage.addEventListener('dragleave', () => $('#welcome').classList.remove('drag'))
stage.addEventListener('drop', (e) => {
  e.preventDefault()
  $('#welcome').classList.remove('drag')
  openFile(e.dataTransfer.files[0])
})
