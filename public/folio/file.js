// Only the static decoders and English language data come from the network.
// Never pass a URL from the selected file to a decoder, link or request.
const root = '/folio/tools/'
const word = text => ({ text, box:null })
const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
  b=>b.toString(16).padStart(2,'0')).join('')
function sheet(width,height) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width)
  canvas.height = Math.ceil(height)
  const ctx = canvas.getContext('2d', {alpha:false})
  ctx.fillStyle = 'white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  return canvas
}
function box(canvas,x,y,r,b) {
  const bounds = [x,y,r,b].map((v,i)=>Math.min(10000,Math.max(0,Math.round(v*10000/(i%2 ? canvas.height : canvas.width)))))
  return bounds[0]<bounds[2] && bounds[1]<bounds[3] ? bounds : null
}
async function scan(canvas, status) {
  status('Reading the scan on this device. The first run loads the English dictionary…')
  const {default: OCR} = await import('./tools/ocr.js')
  const worker = await OCR.createWorker('eng', 1, {
    workerPath: root+'worker.js', workerBlobURL:false,
    corePath: root+'core.js', langPath: root.slice(0,-1), cacheMethod:'none',
    logger: e => {
      if (e.status === 'recognizing text') status('Reading the scan · '+Math.round(e.progress*100)+'%')
    },
  })
  try {
    // Scanned tables have faint vertical rules that are often recognized
    // as letters. Preserve the original for display and OCR a contrast copy.
    const copy = sheet(canvas.width,canvas.height)
    const ctx = copy.getContext('2d')
    ctx.filter = 'grayscale(100%) contrast(145%)'
    ctx.drawImage(canvas,0,0)
    await worker.setParameters({tessedit_pageseg_mode: '3'})
    const {data} = await worker.recognize(copy, {}, {blocks:true})
    const words = []
    for (const block of data.blocks || []) for (const paragraph of block.paragraphs)
      for (const line of paragraph.lines) for (const item of line.words) {
        const {x0,y0,x1,y1} = item.bbox
        if (item.text.trim()) words.push({text:item.text.trim(),box:box(canvas,x0,y0,x1,y1)})
      }
    if (!words.length) throw Error('No legible words. Check the PDF page, or try offline OCR.')
    return words
  } finally { await worker.terminate() }
}

export async function render(bytes, number, status, imageOnly = false) {
  const pdf = await import('./tools/pdf.js')
  pdf.GlobalWorkerOptions.workerSrc = root+'pdf.worker.js'
  const loading = pdf.getDocument({data:bytes,isEvalSupported:false,disableFontFace:true,
    useSystemFonts:true, useWasm:false, wasmUrl:new URL(root,location.origin).href, maxImageSize:40000000, useWorkerFetch:true})
  try {
    const doc = await loading.promise
    if (number > doc.numPages) throw Error('Choose a page from 1 to '+doc.numPages+'.')
    const page = await doc.getPage(number)
    const size = page.getViewport({scale:1})
    const viewport = page.getViewport({scale:Math.min(1900/size.width,2700/size.height)})
    const canvas = sheet(viewport.width,viewport.height)
    await page.render({canvas,viewport}).promise
    if (imageOnly) return {canvas}
    const words = []
    for (const item of (await page.getTextContent()).items) {
      if (!item.str?.trim()) continue
      const [a,b,c,d,x,y] = pdf.Util.transform(viewport.transform,item.transform)
      const h = Math.hypot(c,d), w = item.width * viewport.scale
      for (const m of item.str.matchAll(/\S+/gu)) {
        // PDF.js exposes a run, not per-letter positions. Highlight the
        // complete run rather than claiming sub-word pixel precision.
        words.push({text:m[0],box:b === 0 && a > 0 ? box(canvas,x,y-h,x+w,y+h*.2) : null})
      }
    }
    if (words.length) return {canvas,words,method:'embedded'}
    return {canvas,words:await scan(canvas,status),method:'tesseract'}
  } finally { await loading.destroy() }
}

export async function readFile(file, number, status) {
  if (!Number.isSafeInteger(number) || number < 1 || number > 100000) throw Error('Choose a positive PDF page number.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const sha256 = await hash(bytes)
  const doc = {title:file.name,url:'',sha256}
  let page
  if (/\.txt$/i.test(file.name)) {
    if (bytes.length > 2000000) throw Error('Choose a text file under 2 MB.')
    doc.kind = 'text'
    const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    page = {number:1,width:1,height:1,method:'text',words:(text.match(/\S+/gu)||[]).map(word)}
  } else {
    let result
    if (bytes[0]===37 && bytes[1]===80 && bytes[2]===68 && bytes[3]===70) {
      doc.kind = 'pdf'
      result = await render(bytes,number,status)
    } else {
      doc.kind = 'image'
      if (!(bytes[0]===255 && bytes[1]===216 || bytes[0]===137 && bytes[1]===80)) throw Error('Choose PDF, PNG, JPEG, plain text or packet JSON.')
      number = 1
      const image = await createImageBitmap(file)
      const scale = Math.min(1900/image.width,2700/image.height,1)
      const canvas = sheet(image.width*scale,image.height*scale)
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
      image.close()
      result = {canvas, words:await scan(canvas,status), method:'tesseract'}
    }
    const {canvas,words,method} = result
    page = {number,width:canvas.width,height:canvas.height,method,words,image:canvas.toDataURL('image/jpeg',.91)}
  }
  if (page.words.length > 30000) throw Error('Use the offline tools for large pages.')
  return {schema:'els.folio/1',document:doc,pages:[page]}
}
