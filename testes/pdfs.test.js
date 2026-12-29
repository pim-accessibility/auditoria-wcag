'use strict';
// Fase de PDF: deteção pelo conteúdo, limites declarados e relatório separado, também quando algo falha.
const { test, before, after } = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright'); const { chromeDisponivel } = require('../src/chrome'); const { recolher, candidatos } = require('../src/pdf/recolher'); const { gerar, resumir } = require('../src/pdf/relatorio');
const { validar } = require('../scripts/github/pedido'); const { executar } = require('../scripts/github/executar');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfs-')), PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(3000, 32)]); let srv, base, b, vezes = {};
const PAG = `<!doctype html><html lang="es"><title>t</title><a href="/file/7/download?token=x">Descargar</a><a href="/doc.pdf#p2">Doc</a><a href="/doc.pdf">Doc</a><a href="/files/falso.pdf">HTML</a><a href="/files/morto.pdf">Morto</a><a href="/files/enorme.pdf">Enorme</a><a href="/file/9/download">Descargar anexo</a><a href="/contacto">Contacto</a><a href="/files/foto.jpg">Foto</a><a href="mailto:a@b.c">pdf</a></html>`;
before(async () => {
  srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; vezes[u] = (vezes[u] || 0) + 1;
    if (u === '/a' || u === '/b') { r.setHeader('content-type', 'text/html'); return r.end(PAG); }
    if (u === '/file/7/download') { r.setHeader('content-type', 'application/octet-stream'); r.setHeader('content-disposition', 'attachment; filename="01_impuesto.pdf"'); return r.end(PDF); }
    if (u === '/doc.pdf') { r.setHeader('content-type', 'application/pdf'); return r.end(PDF); } if (u === '/files/falso.pdf') { r.setHeader('content-type', 'application/pdf'); return r.end(`<html>${' '.repeat(2000)}`); }
    if (u === '/files/enorme.pdf') { r.setHeader('content-type', 'application/pdf'); return r.end(Buffer.concat([PDF, Buffer.alloc(60000)])); } r.statusCode = 404; r.end('x'); });
  base = await new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${srv.address().port}`))); const c = chromeDisponivel(process.env.CHROME_PATH); b = await chromium.launch({ headless: true, ...(typeof c === 'string' ? { executablePath: c } : {}) });
});
after(async () => { if (b) await b.close(); srv.closeAllConnections(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('recolha: reconhece o PDF pelo conteúdo, junta repetidos e diz o que ficou de fora', { timeout: 60000 }, async () => {
  const contexto = await b.newContext(), r = await recolher({ urls: [`${base}/a`, `${base}/b`, `${base}/nada`], contexto, pasta: path.join(tmp, 'r'), limites: { bytes: 50000 } }); await contexto.close();
  assert.deepStrictEqual(r.pdfs.map((p) => [p.url.replace(base, ''), p.nome || '', p.paginas.length]), [['/file/7/download?token=x', '01_impuesto.pdf', 2], ['/doc.pdf', '', 2]]);
  assert.deepStrictEqual(r.falhas.map((f) => [f.url.replace(base, ''), f.motivo, !!f.talvez]), [['/files/morto.pdf', 'http 404', false], ['/files/enorme.pdf', 'grande', false], ['/file/9/download', 'http 404', true]]); assert.strictEqual(r.paginasFalhadas.length, 1); assert.strictEqual(r.lingua, 'es');
  assert.strictEqual(vezes['/doc.pdf'], 1); assert.ok(!vezes['/contacto'] && !vezes['/files/foto.jpg']); assert.deepStrictEqual(fs.readdirSync(path.join(tmp, 'r')), ['pdf-001.pdf', 'pdf-002.pdf']);
  const c2 = await b.newContext(), l = await recolher({ urls: [`${base}/a`], contexto: c2, pasta: path.join(tmp, 'l'), limites: { pdfs: 1, simultaneos: 1 } }); await c2.close(); assert.strictEqual(l.pdfs.length, 1); assert.strictEqual(l.limites[0].tipo, 'pdfs');
  assert.deepStrictEqual(candidatos([{ url: 'p', ligacoes: [{ url: 'https://x/mapa', texto: 'Mapa', tipo: 'application/pdf' }, { url: 'https://x/contacto', texto: 'Contacto', tipo: '' }] }]).map((c) => c.url), ['https://x/mapa']);
});
const recolha = (x = {}) => ({ pdfs: [{ url: 'https://x/a.pdf?x=1', texto: 'Descargar', paginas: ['https://x/'], ficheiro: 'pdf-001.pdf', nome: 'acta <1>.pdf' }, { url: 'https://x/b.pdf', texto: 'Ata de maio', paginas: ['https://x/'], ficheiro: 'pdf-002.pdf' }], falhas: [], paginasFalhadas: [], limites: [], lingua: 'es', ...x });
const prob = (titulo, estado = 'Falha') => ({ regra: 'r', estado, titulo, criterio: 'PDF/UA-1 7.1', impacto: 'Efeito.' }), resultados = { versao: '1', verapdf_versao: '1.30', verapdf_erro: '', norma: 'PDF/UA-1', documentos: [{ nome: 'pdf-001.pdf', resultado: 'Falha', problemas: [prob('Sem título'), prob('Sem título'), prob('Ordem', 'Rever')] }, { nome: 'pdf-002.pdf', resultado: 'Rever', problemas: [prob('Ordem', 'Rever')] }] };
test('relatório dos PDF: agrupa por problema, falhas primeiro, com o nome real; incompleto e erro nunca parecem limpos', () => {
  const g = (r, x, idioma = 'pt') => { const h = gerar({ recolha: r, resultados: x, idioma, projeto: 'P', data: 'd' }); assert.doesNotMatch(h, /undefined|\[object/); return h; };
  const h = g(recolha(), resultados); assert.deepStrictEqual([...h.matchAll(/<h3 id="d\d">([^<]+)/g)].map((m) => m[1]), ['Sem título', 'Ordem']); assert.match(h, /acta &lt;1&gt;\.pdf/); assert.match(h, /Ata de maio \(b\.pdf\)/); assert.match(h, /1 de 2 PDF têm falhas/);
  assert.match(g(recolha(), resultados, 'es'), /<h3 id="d0" lang="pt">/);
  assert.deepStrictEqual(resumir(recolha(), resultados), { estado: 'concluida', total: 2, comFalhas: 1, porAnalisar: 0 }); assert.strictEqual(resumir(recolha({ pdfs: [] })).estado, 'sem-pdf'); assert.strictEqual(resumir(null).estado, 'erro'); assert.strictEqual(resumir(recolha(), null).estado, 'erro');
  const f = recolha({ falhas: [{ url: 'https://x/c.pdf', texto: 'C', motivo: 'tempo' }] }); assert.strictEqual(resumir(f, resultados).estado, 'incompleta'); assert.match(g(f, resultados), /não respondeu a tempo/); assert.match(g(null, null), /não terminou/); assert.match(g(recolha({ pdfs: [] }), null), /nenhum PDF/);
  const semNada = recolha({ pdfs: [], limites: [{ tipo: 'candidatos', vistos: 200, total: 500 }] }); assert.strictEqual(resumir(semNada).estado, 'incompleta'); assert.match(g(semNada, null), /200 de 500/); assert.doesNotMatch(g(semNada, null), /Não foi encontrado nenhum/);
  assert.match(g(recolha(), { ...resultados, documentos: resultados.documentos.slice(1) }), /a validação não terminou/);
  assert.strictEqual(resumir(recolha(), { ...resultados, documentos: resultados.documentos.slice(1) }).estado, 'incompleta', 'um PDF sem resultado conta como por analisar');
});
test('pedido e publicação: os PDF não dependem das páginas, e as páginas não dependem dos PDF', async () => {
  assert.strictEqual(validar({ urls: ['https://x.pt'] }).pdfs, true); assert.strictEqual(validar({ urls: ['https://x.pt'], pdfs: false }).pdfs, false);
  const pasta = path.join(tmp, 'f'), parte = (n, d) => { fs.mkdirSync(path.join(pasta, `relatorios/${n}/2026`), { recursive: true }); fs.writeFileSync(path.join(pasta, `relatorios/${n}/2026/resultados.json`), JSON.stringify({ ...resultados, documentos: d })); }, pub = path.join(tmp, 'pub'); parte(0, resultados.documentos.slice(0, 1)); parte(1, resultados.documentos.slice(1)); fs.writeFileSync(path.join(pasta, 'recolha.json'), JSON.stringify(recolha()));
  // a análise das páginas falha (não há lotes para juntar), mas os PDF publicam-se
  const p = { id: '20270101-1000-a1b2c3', urls: ['https://x.pt/'], projeto: 'P', idioma: 'pt', leitor: false, nvda: false, pdfs: true, lotes: 1 }, f = await executar({ pedido: p, trabalho: path.join(tmp, 't'), publicar: pub, lotes: path.join(tmp, 'nao-ha'), pdfs: pasta });
  assert.strictEqual(f.estado, 'erro'); assert.deepStrictEqual(f.pdfs, { estado: 'concluida', total: 2, comFalhas: 1, porAnalisar: 0 }); assert.ok(fs.existsSync(path.join(pub, f.ficheiros.pdfs)));
});
