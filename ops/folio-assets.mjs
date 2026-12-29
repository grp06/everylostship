// Browser document tools are lazy-loaded, version-locked, and self-hosted.
// Only these exact distribution files may be served from node_modules.
export const folioAssets = {
  'pdf.js': 'pdfjs-dist/build/pdf.min.mjs',
  'pdf.worker.js': 'pdfjs-dist/build/pdf.worker.min.mjs',
  'jbig2_nowasm_fallback.js': 'pdfjs-dist/wasm/jbig2_nowasm_fallback.js',
  'openjpeg_nowasm_fallback.js': 'pdfjs-dist/wasm/openjpeg_nowasm_fallback.js',
  'jbig2-license.txt': 'pdfjs-dist/wasm/LICENSE_JBIG2',
  'jpeg-license.txt': 'pdfjs-dist/wasm/LICENSE_OPENJPEG',
  'pdf-jbig2-license.txt': 'pdfjs-dist/wasm/LICENSE_PDFJS_JBIG2',
  'pdf-jpeg-license.txt': 'pdfjs-dist/wasm/LICENSE_PDFJS_OPENJPEG',
  'pdf-license.txt': 'pdfjs-dist/LICENSE',
  'ocr.js': 'tesseract.js/dist/tesseract.esm.min.js',
  'ocr-license.txt': 'tesseract.js/LICENSE.md',
  'ocr-notices.txt': 'tesseract.js/dist/tesseract.min.js.LICENSE.txt',
  'worker.js': 'tesseract.js/dist/worker.min.js',
  'worker-notices.txt': 'tesseract.js/dist/worker.min.js.LICENSE.txt',
  'core.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'core-license.txt': 'tesseract.js-core/LICENSE',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
}
