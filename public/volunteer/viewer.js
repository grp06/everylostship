// Keep archive requests opt-in. Zoom and the row guide affect only the viewport.
const icons = {
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  name: 'M10 7l-5 5 5 5M5 12h15',
  date: 'M14 7l5 5-5 5M19 12H4',
  reset: 'M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4M3 12h18',
  fit: 'M5 3h14v18H5zM9 7h6M9 11h6M9 15h3',
  guide: 'M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  close: 'M5 5l14 14M5 19 19 5',
  link: 'M14 4h6v6m0-6L10 14m0-9H4v15h15v-6',
}

function element(parent, tag, name, text) {
  const node = document.createElement(tag)
  if (name) node.className = 'vv-' + name
  if (text) node.textContent = text
  parent.append(node)
  return node
}

function icon(key) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', '0 0 24 24')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', icons[key])
  svg.append(path)
  return svg
}

// row is measured in thousandths from the page top, or null for a whole image.
export function mountViewer(parent, { src, href, alt, row, kind, remote, onReady }) {
  const guided = Number.isInteger(row) && row >= 0 && row <= 1000
  const external = remote || new URL(src, location.href).origin !== location.origin
  // The return locators measure the baseline. Lift the band by about half
  // a printed character. Register excerpts already use the center line.
  const home = guided ? Math.max(0, row - (external ? 5 : 0)) / 1000 : 0.5
  // The same crops and columns are used by research/volunteer/registers.py.
  // These anchors aid navigation. They imply nothing about the printed value.
  const target = {
    day: ['Printed date', 0.87, 920],
    year: ['Year built', 0.61, 435],
    number: ['Official number', 0.085, 420],
    tons: ['Gross tonnage', 0.88, 385],
  }[kind]
  const host = element(parent, 'div', 'host')
  const dialog = element(host, 'dialog', 'dialog')
  dialog.setAttribute('aria-label', alt)
  const frame = element(host, 'div', 'frame')
  const wait = element(frame, 'div', 'wait')
  const message = element(wait, 'p', 'message')
  message.setAttribute('role', 'status')
  message.tabIndex = -1
  const load = element(wait, 'button', 'load', 'Load original scan')
  load.type = 'button'
  load.prepend(icon('fit'))
  const note = element(wait, 'p', 'note')
  const stage = element(frame, 'div', 'stage')
  stage.setAttribute('role', 'region')
  stage.setAttribute(
    'aria-label',
    'Document. Use arrow keys to pan, plus or minus to zoom and Home to return.',
  )
  stage.tabIndex = 0
  const sheet = element(stage, 'div', 'sheet')
  const image = element(sheet, 'img')
  image.alt = alt
  image.referrerPolicy = 'no-referrer'
  image.draggable = false
  const guide = element(sheet, 'div', 'guide')
  if (!external) guide.classList.add('vv-excerpt')
  guide.hidden = !guided
  guide.style.top = home * 100 + '%'
  const tray = element(frame, 'div', 'tray')
  const tools = element(tray, 'div', 'tools')
  const hint = element(tray, 'span', 'hint')
  const source = element(tray, 'a', 'link', 'Original')
  source.href = href
  source.target = '_blank'
  source.rel = 'noopener noreferrer'
  source.referrerPolicy = 'no-referrer'
  source.append(icon('link'))
  source.title = 'Open the publisher’s page in a new tab'
  stage.hidden = tools.hidden = hint.hidden = true
  let timer, drag
  let scale = 0
  let ready = false
  let view = 'home'
  let center = { x: 0.5, y: home }

  function control(key, label, action) {
    const button = element(tools, 'button', 'control')
    button.type = 'button'
    button.setAttribute('aria-label', label)
    button.dataset.tip = label
    button.append(icon(key))
    button.onclick = action
    return button
  }

  const out = control('minus', 'Zoom out', () => zoom(1 / 1.5))
  const amount = element(tools, 'span', 'amount')
  amount.setAttribute('aria-live', 'polite')
  const more = control('plus', 'Zoom in', () => zoom(1.5))
  if (guided && kind === 'day') {
    control('name', 'Show vessel name', () => resize('name'))
    control('date', 'Show date column', () => resize('home'))
  } else {
    control('reset', guided ? target?.[0] || 'Return to row' : 'Fit width', () => resize('home'))
  }
  control('fit', 'Fit whole page', () => resize('page'))
  if (guided) {
    const toggle = control('guide', 'Row guide', () => {
      guide.hidden = !guide.hidden
      toggle.setAttribute('aria-pressed', String(!guide.hidden))
    })
    toggle.setAttribute('aria-pressed', 'true')
  }
  const expand = control('expand', 'Expand scan', () => {
    if (dialog.open) return dialog.close()
    dialog.append(frame)
    dialog.showModal()
    setExpanded(true)
  })
  function setExpanded(open) {
    if (!open) host.append(frame)
    expand.replaceChildren(icon(open ? 'close' : 'expand'))
    expand.dataset.tip = open ? 'Close expanded scan' : 'Expand scan'
    expand.setAttribute('aria-label', expand.dataset.tip)
    expand.focus({ preventScroll: true })
  }
  dialog.onclose = () => setExpanded(false)

  // Native scroll handles touch and keyboard panning. Keep zoom anchored to
  // the current document point even as the available viewport changes.
  const fitWidth = () => stage.clientWidth / image.naturalWidth
  const minScale = () => Math.min(fitWidth(), stage.clientHeight / image.naturalHeight)
  const maxScale = () => Math.max(2, fitWidth() * 4)
  function draw(next, point, mode = 'free') {
    if (!ready || !stage.clientWidth || !stage.clientHeight) return
    view = mode
    scale = Math.max(minScale(), Math.min(next, maxScale()))
    const width = Math.round(scale * image.naturalWidth)
    const height = Math.round(scale * image.naturalHeight)
    sheet.style.width = width + 'px'
    sheet.style.height = height + 'px'
    stage.scrollLeft = point.x * width - stage.clientWidth / 2
    stage.scrollTop = point.y * height - stage.clientHeight / 2
    amount.textContent = Math.round((scale / fitWidth()) * 100) + '%'
    hint.textContent =
      stage.scrollWidth > stage.clientWidth || stage.scrollHeight > stage.clientHeight
        ? 'Drag or use arrow keys to pan'
        : 'Double-click to zoom'
    out.disabled = scale <= minScale()
    more.disabled = scale >= maxScale()
    remember()
  }
  function remember() {
    if (!ready || !sheet.offsetWidth) return
    center = {
      x: (stage.scrollLeft + stage.clientWidth / 2 - sheet.offsetLeft) / sheet.offsetWidth,
      y: (stage.scrollTop + stage.clientHeight / 2 - sheet.offsetTop) / sheet.offsetHeight,
    }
  }
  function resize(mode) {
    if (!ready) return
    if (mode === 'page') draw(minScale(), { x: 0.5, y: 0.5 }, mode)
    else if (mode === 'home' || mode === 'name') {
      // With the two-strip year crops the name and date fit side by side
      // even on narrow screens when anchored near the left of the row.
      const x = mode === 'name' ? 0.25 : kind === 'year' ? 0.32 : (target?.[1] ?? 0.5)
      const width = kind === 'year' ? Math.min(target[2], stage.clientWidth / 0.69) : target?.[2]
      const readable = guided && width ? width / image.naturalWidth : fitWidth()
      draw(Math.max(readable, minScale()), { x, y: home }, mode)
    } else draw(scale, center)
  }
  function zoom(factor) {
    // A fitted strip has no scroll offset. Keep the requested field in
    // view on the first zoom, then follow the reader’s pan.
    draw(scale * factor, {
      x: stage.scrollWidth === stage.clientWidth && target ? target[1] : center.x,
      y: stage.scrollHeight === stage.clientHeight ? home : center.y,
    })
  }
  stage.onscroll = remember
  stage.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === '+' || e.key === '=') zoom(1.5)
    else if (e.key === '-') zoom(1 / 1.5)
    else if (e.key === 'Home') resize('home')
    else return
    e.preventDefault()
  }
  stage.ondblclick = (e) => {
    const b = sheet.getBoundingClientRect()
    draw(scale * 1.5, { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height })
  }
  stage.onpointerdown = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    stage.setPointerCapture(e.pointerId)
    drag = { x: e.clientX + stage.scrollLeft, y: e.clientY + stage.scrollTop }
  }
  stage.onpointermove = (e) => {
    if (!drag || !stage.hasPointerCapture(e.pointerId)) return
    stage.scrollLeft = drag.x - e.clientX
    stage.scrollTop = drag.y - e.clientY
  }
  stage.onlostpointercapture = () => {
    drag = null
  }
  const observer = new ResizeObserver(() => resize(view))
  observer.observe(stage)

  function request() {
    onReady?.(false)
    if (document.activeElement === load) message.focus({ preventScroll: true })
    load.hidden = true
    message.textContent = 'Opening the scan…'
    note.textContent = ''
    timer = setTimeout(() => {
      note.textContent = 'Still loading. You can also open the original below.'
    }, 6500)
    image.src = src
  }
  image.onload = () => {
    clearTimeout(timer)
    ready = true
    const focused = document.activeElement === message
    wait.hidden = true
    stage.hidden = tools.hidden = hint.hidden = false
    resize(guided ? 'home' : 'page')
    if (focused) stage.focus({ preventScroll: true })
    onReady?.(true)
  }
  image.onerror = () => {
    clearTimeout(timer)
    message.textContent = 'The scan couldn’t load.'
    note.textContent = 'Try again or open the original below.'
    load.hidden = false
    load.textContent = 'Try again'
    onReady?.(false)
  }
  load.onclick = request
  if (external) {
    message.textContent = alt
    note.textContent =
      'The Internet Archive will receive a request from your browser when you load this image.'
    onReady?.(false)
  } else request()

  return () => {
    observer.disconnect()
    clearTimeout(timer)
    image.onload = image.onerror = dialog.onclose = null
    image.removeAttribute('src')
    if (dialog.open) dialog.close()
    host.remove()
  }
}
