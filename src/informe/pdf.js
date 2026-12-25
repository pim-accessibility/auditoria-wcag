'use strict';
// PDF impreso a partir del informe HTML (mismo contenido, estilos de impresión).
const { chromium } = require('playwright');

async function generar({ rutaHtml, rutaPdf, chrome, titulo }) {
  const b = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
  try {
    const p = await b.newPage();
    await p.goto('file://' + rutaHtml, { waitUntil: 'load' });
    await p.pdf({ path: rutaPdf, format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' }, displayHeaderFooter: true,
      headerTemplate: '<span></span>', footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#444">${titulo.replace(/[<>&]/g, '')} · <span class="pageNumber"></span>/<span class="totalPages"></span></div>`, tagged: true, outline: true });
  } finally { await b.close(); }
}

module.exports = { generar };
