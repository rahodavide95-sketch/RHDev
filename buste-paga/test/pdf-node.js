/* Legge un PDF in Node con la stessa copia di pdf.js usata dalla pagina. */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { extractPages } = require('../js/extract.js');
let lib;
async function pdfjs() {
  if (!lib) {
    lib = await import(pathToFileURL(path.join(__dirname, '../vendor/pdfjs/pdf.min.js')).href);
    lib.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(__dirname, '../vendor/pdfjs/pdf.worker.min.js')).href;
  }
  return lib;
}
async function readPdf(file, password) {
  const l = await pdfjs();
  const data = new Uint8Array(fs.readFileSync(file));
  const pdf = await l.getDocument({ data, password, isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  return extractPages(pdf);
}
module.exports = { readPdf };
