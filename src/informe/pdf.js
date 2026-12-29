'use strict';
// PDF impreso a partir del informe HTML (mismo contenido, estilos de impresión).
const { chromium } = require('playwright');

// Aproveita o browser da auditoria («navegador»); só abre outro se não o receber ou se já tiver caído
async function generar({ rutaHtml, rutaPdf, chrome, titulo, navegador }) {
  const seu = !!navegador && navegador.isConnected(), b = seu ? navegador : await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
  let p = null;
  try {
    p = await b.newPage();
    await p.goto('file://' + rutaHtml, { waitUntil: 'load' });
    await p.evaluate(() => document.querySelectorAll('details[data-imprimir]').forEach((d) => { d.open = true; }));
    await p.pdf({ path: rutaPdf, format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' }, displayHeaderFooter: true,
      headerTemplate: '<span></span>', footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#444">${titulo.replace(/[<>&]/g, '')} · <span class="pageNumber"></span>/<span class="totalPages"></span></div>`, tagged: true, outline: true });
  } finally { if (!seu) await b.close(); else if (p) await p.close().catch(() => {}); }
}

module.exports = { generar };
