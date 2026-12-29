'use strict';
// pdfs.js <pedido.json> <pasta>: transfere os PDF ligados nas páginas do pedido para <pasta>/partes/0…2 e grava <pasta>/recolha.json.
// A validação corre no passo seguinte, com o validador-pdf. Uma falha aqui não afeta a auditoria das páginas.
const fs = require('fs'); const path = require('path'); const { chromium } = require('playwright');
const { chromeDisponivel } = require('../../src/chrome'); const { recolher } = require('../../src/pdf/recolher');
const LINGUAS = { es: 'es-ES', pt: 'pt-PT', en: 'en-GB', ca: 'ca-ES', gl: 'gl-ES', eu: 'eu-ES', fr: 'fr-FR' };
const linguaDe = (html, idioma) => (/^[a-z]{2}-[a-z]{2}$/i.test(html) ? html : LINGUAS[html.toLowerCase().slice(0, 2)] || LINGUAS[idioma]);

(async () => {
  const [pedido, pasta] = process.argv.slice(2), p = JSON.parse(fs.readFileSync(pedido, 'utf8')), c = chromeDisponivel(process.env.CHROME_PATH);
  const b = await chromium.launch({ headless: true, ...(typeof c === 'string' ? { executablePath: c } : {}) });
  try {
    const contexto = await b.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
    const r = await recolher({ urls: p.urls, contexto, pasta: path.join(pasta, 'pdf'), gravar: (x) => fs.writeFileSync(path.join(pasta, 'recolha.json'), JSON.stringify(x, null, 1)) });
    // Três partes de tamanho parecido, para validar ao mesmo tempo: uma que se esgote não perde as outras
    const partes = [0, 1, 2].map((n) => ({ dir: path.join(pasta, 'partes', String(n)), bytes: 0 }));
    for (const x of [...r.pdfs].sort((a, z) => z.bytes - a.bytes)) { const m = partes.reduce((a, z) => (z.bytes < a.bytes ? z : a)); m.bytes += x.bytes; fs.mkdirSync(m.dir, { recursive: true }); fs.renameSync(path.join(pasta, 'pdf', x.ficheiro), path.join(m.dir, x.ficheiro)); }
    console.log(`${r.pdfs.length} PDF transferidos, ${r.falhas.length} por transferir.`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `total=${r.pdfs.length}\nlingua=${linguaDe(r.lingua, p.idioma)}\n`);
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
