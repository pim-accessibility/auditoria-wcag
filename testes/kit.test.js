'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const { execFileSync, spawn } = require('child_process');
const { validar, daIssue, novoId } = require('../scripts/github/pedido');
const { executar } = require('../scripts/github/executar');
const { indicio } = require('../src/motores/lector');

const HTML = `<!doctype html><html><head><title>Teste</title><style>.w{width:900px}</style></head><body><header><a href="/ajuda">Ajuda</a></header><main><h1>Teste</h1>
<img src="x.png"><p style="color:#aaa">Texto fraco</p><form><input type="text"><button></button></form><a href="/x">clique aqui</a><iframe title="m" srcdoc="<a href=1>1</a><a href=2>2</a><a href=3>3</a><a href=4>4</a><a href=5>5</a>"></iframe><div class="w">largo</div></main></body></html>`;
// Página com um caso de cada verificação complementar; a segunda muda a ordem e o nome da navegação
const NAV = (l) => `<nav>${l.map(([h, n]) => `<a href="/${h}">${n}</a> `).join('')}</nav>`;
const MANUAL = {
  '/casos': `<!doctype html><html lang="pt"><head><title>Casos</title><style>body{font:16px sans-serif}.fixo{height:24px;width:260px;overflow:hidden}.dica{display:none}.t:hover .dica{display:block}@keyframes g{to{transform:rotate(360deg)}}.g{width:20px;height:20px;background:#00f;animation:g 1s linear infinite}.fraco{border:1px solid #ddd;background:#fff}.f{display:flex;flex-direction:row-reverse}</style></head><body>
    <a href="#nada">Saltar para o conteúdo</a>${NAV([['a', 'Início'], ['b', 'Contas'], ['c', 'Contacto']])}<main><h1>Título 1</h1>
    <div class="fixo">Texto numa caixa de altura fixa</div><div id="so">Só rato</div><p>Carregue no botão verde à direita.</p><div class="g"></div>
    <a class="t" href="/d">Ajuda<span class="dica">Dica que aparece</span></a><input class="fraco" aria-label="Nome"><button tabindex="3">Terceiro</button><div class="f"><span>um</span><span>dois</span></div>
    <a href="/perde" onfocus="this.blur()">Perde o foco</a><a href="/z">Depois</a><video src="v.mp4" controls></video><div id="gesto" style="width:50px;height:50px">x</div></main>
    <script>so.addEventListener('click',()=>{});document.addEventListener('keydown',(e)=>{if(e.key==='s')so.classList.toggle('aberto')});gesto.addEventListener('touchmove',()=>{});window.addEventListener('devicemotion',()=>{})</script></body></html>`,
  '/limpa': `<!doctype html><html lang="pt"><head><title>Limpa</title><style>body{font:1rem sans-serif}</style></head><body>${NAV([['b', 'Contas'], ['a', 'Início'], ['c', 'Fale connosco']])}<main><h1>Horário de atendimento</h1><p>Abrimos às nove horas.</p></main><script>document.addEventListener('keydown',()=>{})</script></body></html>`
};
let srv, base, tmp;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  srv = http.createServer((q, s) => {
    if (q.url === '/') { s.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': "script-src 'none'" }); return s.end(HTML); }
    if (MANUAL[q.url]) { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return s.end(MANUAL[q.url]); }
    if (q.url === '/desafio') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<title>Just a moment...</title><p>x</p>'); }
    if (q.url === '/pdf') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end('{}'); }
    s.writeHead(403, { 'content-type': 'text/html' }); s.end('<html lang="pt"><title>Erro</title><h1>403</h1></html>');
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => { srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('pedido: valida endereços e recusa o que não deve ficar público', () => {
  assert.deepStrictEqual(validar({ urls: 'https://a.pt/ https://a.pt/' }).urls, ['https://a.pt/']);
  assert.strictEqual(validar({ urls: ['https://a.pt'] }).idioma, 'es');
  for (const u of ['', 'ftp://a.pt', 'file:///etc/passwd', 'nada', 'https://u:p@a.pt/']) assert.throws(() => validar({ urls: u }));
  assert.throws(() => daIssue('sem dados'));
  assert.strictEqual(daIssue('x\n```json\n{"urls":["https://a.pt"],"idioma":"pt","pedido":"abcdef12"}\n```').pedido, 'abcdef12');
});
test('leitor: reconhece elementos sem nome e texto genérico', () => {
  assert.strictEqual(indicio('button'), 'sem-nome'); assert.strictEqual(indicio('button, not expanded'), 'sem-nome');
  assert.strictEqual(indicio('link, clique aqui'), 'nome-generico'); assert.strictEqual(indicio('link, Ajuda'), null); assert.strictEqual(indicio('paragraph'), null);
});
test('auditoria: mantém o relatório quando uma página está bloqueada', { timeout: 240000 }, async () => {
  const pub = path.join(tmp, 'pub');
  const f = await executar({ pedido: { id: novoId(), urls: [`${base}/`, `${base}/bloqueada`, `${base}/desafio`, `${base}/pdf`], projeto: 'Teste <b>', idioma: 'pt', leitor: true }, trabalho: path.join(tmp, 't1'), publicar: pub });
  assert.strictEqual(f.estado, 'concluida', f.erro); assert.strictEqual(f.resumen.paginas, 1); assert.strictEqual(f.falhadas.length, 3);
  assert.match(f.falhadas[0].motivo, /403/); assert.match(f.falhadas[1].motivo, /bloqueio/);
  const r = JSON.parse(fs.readFileSync(path.join(tmp, 't1', 'resultados.json')));
  const estado = (id) => r.criterios.find((c) => c.id === id).estado;
  for (const id of ['1.4.3', '3.1.1']) assert.strictEqual(estado(id), 'con-errores', id);
  assert.strictEqual(estado('1.4.10'), 'por-validar'); // a caixa é larga, mas nenhum texto fica de fora: sem perda provada não se confirma
  assert.strictEqual(estado('1.1.1'), 'con-errores'); // <img> sem alt: o axe prova-o e nada o desmente
  assert.notStrictEqual(estado('2.1.2'), 'con-errores'); // foco dentro de um iframe não é armadilha
  assert.deepStrictEqual(r.lecturas[0].indicios.map((i) => i.indicio).sort(), ['nome-generico', 'sem-nome', 'sem-nome', 'sem-nome']);
  assert.strictEqual(r.lecturas[0].frases.at(-1).frase, 'end of document');
  const h = fs.readFileSync(path.join(pub, 'informe-pt.html'), 'utf8');
  assert.match(h, /Páginas não analisadas/); assert.match(h, /Leitor de ecrã<\/h\d>/); assert.doesNotMatch(h, /Teste <b>/);
  const val = JSON.parse(fs.readFileSync(path.join(pub, 'validacao.json'))); assert.strictEqual(val.criterios.length, 55); assert.ok(val.patrones.length && val.patrones.every((g) => h.includes(`id="t-${g.id}"`) && g.nombre.pt));
  for (const n of Object.values(f.ficheiros)) assert.ok(fs.statSync(path.join(pub, n)).size > 5000, n);
});
test('auditoria: um site bloqueado nunca gera resultados', { timeout: 120000 }, async () => {
  const f = await executar({ pedido: { id: novoId(), urls: [`${base}/bloqueada`], projeto: 'x', idioma: 'es', leitor: true }, trabalho: path.join(tmp, 't2'), publicar: path.join(tmp, 'pub2') });
  assert.strictEqual(f.estado, 'erro'); assert.match(f.erro, /403/); assert.ok(!f.resumen);
});
test('complementares: assinala cada caso, não inventa casos e nunca confirma', { timeout: 240000 }, async () => {
  const nv = path.join(tmp, 'nvda.json');
  fs.writeFileSync(nv, JSON.stringify({ version: '2026.1', paginas: [{ url: `${base}/casos`, leitura: ['heading, level 1, Título 1', 'button'], tab: ['link, Ajuda'], titulos: ['Título 1, heading, level 1'] }, { url: `${base}/limpa`, erro: 'teste' }] }));
  const vo = path.join(tmp, 'vo.json'); fs.writeFileSync(vo, JSON.stringify({ version: '1', paginas: [{ url: `${base}/casos`, leitura: ['heading level 1 Título 1', 'button', 'link Ler mais'], tab: [], titulos: [] }] }));
  const dir = path.join(tmp, 't3'), pub = path.join(tmp, 'pub3');
  const f = await executar({ pedido: { id: novoId(), urls: [`${base}/casos`, `${base}/limpa`], projeto: 'Casos', idioma: 'es', leitor: true, nvda: true, voiceover: true }, trabalho: dir, publicar: pub, nvda: nv, voiceover: vo });
  assert.strictEqual(f.estado, 'concluida', f.erro);
  const r = JSON.parse(fs.readFileSync(path.join(dir, 'resultados.json')));
  const regras = (i) => new Set(r.registro.filter((x) => x.pagina === i && x.herramienta === 'playwright').map((x) => x.codigoRegla));
  const casos = regras(0), limpa = regras(1);
  const novas = ['solo-raton', 'atajo-global', 'orden-foco', 'foco-retirado', 'saltar-contenido', 'hover-foco', 'texto-200', 'contraste-control', 'video-grabado', 'orden-visual', 'referencia-sensorial', 'movimiento', 'gesto', 'movimiento-dispositivo', 'encabezado-generico'];
  for (const x of novas) { assert.ok(casos.has(x), `falta ${x}`); assert.ok(!limpa.has(x), `falso alarme ${x}`); }
  assert.ok(r.problemas.some((p) => p.clave === 'navegacion-coherente') && r.problemas.some((p) => p.clave === 'identificacion-coherente'));
  assert.ok(r.registro.filter((x) => novas.includes(x.codigoRegla)).every((x) => x.decision.estado === 'validar'));
  assert.deepStrictEqual(r.criterios.filter((c) => c.estado === 'no-testado').map((c) => c.id), ['2.3.1', '3.2.6', '3.3.1', '3.3.7', '1.2.4', '3.3.3', '3.3.4', '4.1.3']); // 3.2.6: sem ligações de ajuda nas páginas de teste; 3.3.1: só há um lembrete; os outros: a regra só pede verificação manual, não avalia
  assert.strictEqual(r.escalas[0].vistas.length, 4); assert.ok(r.teclados[0].pasos.length >= 9); assert.ok(r.teclados[0].pasos.some((p) => p.nombre === 'Depois'));
  assert.strictEqual(r.resumen.nvda.paginas, 1); assert.strictEqual(r.resumen.nvda.indicios, 1);
  assert.deepStrictEqual([f.resumen.voiceover.paginas, f.resumen.voiceover.indicios], [1, 2]);
  const folhas = new (require('exceljs').Workbook)(); await folhas.xlsx.readFile(path.join(pub, 'informe-es.xlsx')); for (const n of ['NVDA', 'VoiceOver']) assert.ok(folhas.getWorksheet(n), n);
  assert.match(fs.readFileSync(path.join(pub, 'informe-es.html'), 'utf8'), /VoiceOver leyó 1 página .*Sin lectura con VoiceOver en/s);
  assert.ok(fs.existsSync(path.join(pub, 'evidencias', 'p01-9002.jpg')));
  const h = fs.readFileSync(path.join(pub, 'informe-es.html'), 'utf8'); for (const x of ['id="resumen"', 'id="confirmados"', 'id="confirmar"', 'id="criterios"', 'id="detalle"', 'id="pruebas"', 'id="conclusion"', 'Teclado', 'Ampliación', 'Lector de pantalla']) assert.ok(h.includes(x), x); assert.doesNotMatch(h, /undefined/);
});
test('nvda: deteta o fim da página, os indícios e a janela errada', async () => {
  const { recolher, lerPagina } = require('../scripts/nvda/ler'); const { indicio: iN } = require('../src/motores/nvda');
  for (const x of ['button', 'clickable, button', 'edit, blank', 'graphic', 'check box, not checked']) assert.strictEqual(iN(x), 'sem-nome', x);
  for (const x of ['button, Enviar', 'heading, level 1, Olá', 'Tab', 'link, Ajuda', 'main landmark']) assert.strictEqual(iN(x), null, x);
  // Frases reais do NVDA 2026.3.2 no site de demonstração do W3C
  for (const x of ['link, ver mais', 'graphic, bullet, Killer bees., link, Click here, dot', 'link, Read More...', 'Click here, link']) assert.strictEqual(iN(x), 'nome-generico', x);
  assert.strictEqual(iN('link, Unlabeled graphic, nav home'), 'sem-nome'); assert.strictEqual(iN('link, Annotations'), null); assert.strictEqual(iN('News, link'), null);
  const falso = (frases) => { let i = -1, log = []; return { next: async () => { i = Math.min(i + 1, frases.length - 1); log = [frases[i]]; }, nextHeading: async () => { log = ['no next heading']; }, press: async () => {}, perform: async () => {}, clearSpokenPhraseLog: async () => { log = []; }, spokenPhraseLog: async () => log, lastSpokenPhrase: async () => 'Teste - Google Chrome for Testing' }; };
  const n = falso(['um', 'dois', 'dois', 'fim']), falsoFim = falso(['um', ...Array(8).fill('link, ver mais'), 'dois', 'Fim da leitura da página']);
  assert.deepStrictEqual(await recolher(n, () => n.next(), 50, Date.now() + 5000), { frases: ['um', 'dois', 'dois', 'fim'], cortado: true }, 'parou por repetição: não se sabe se chegou ao fim');
  assert.deepStrictEqual(await recolher(falsoFim, () => falsoFim.next(), 50, Date.now() + 5000, (f) => f.includes('Fim da leitura')), { frases: ['um', ...Array(8).fill('link, ver mais'), 'dois'], cortado: false }, 'frases iguais seguidas são da página');
  const page = { on() {}, goto: async () => ({ status: () => 200, headers: () => ({}) }), waitForTimeout: async () => {}, title: async () => 'Teste', bringToFront: async () => {}, evaluate: async (fn) => (/innerText/.test(String(fn)) ? ['horário', 'atendimento'] : null) };
  const C = {}, k = {}; const ler = (fr) => lerPagina({ page, nvda: falso(fr), C, teclas: k, mod: k, url: 'u' });
  assert.match((await ler(['desktop', 'recycle bin'])).erro, /não chegou/); assert.strictEqual((await ler(['heading, Horário'])).leitura.length, 1);
});
test('publicação: guarda em paralelo sem perder nada e apaga', { skip: process.platform === 'win32', timeout: 60000 }, async () => {
  const remoto = path.join(tmp, 'remoto.git'); execFileSync('git', ['init', '-q', '--bare', remoto]);
  const sh = path.join(__dirname, '../scripts/github/publicar.sh'); const env = { ...process.env, REMOTO: `file://${remoto}` };
  const ids = [1, 2, 3].map(() => novoId());
  await Promise.all(ids.map((id, k) => { const d = path.join(tmp, `p${k}`); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'ficha.json'), JSON.stringify({ id, criada: `2027-01-0${k + 1}` })); return new Promise((ok, no) => spawn('bash', [sh, 'guardar', d], { env }).on('close', (c) => (c ? no(new Error(`código ${c}`)) : ok()))); }));
  const ver = () => JSON.parse(execFileSync('git', ['-C', remoto, 'show', 'relatorios:indice.json'])).auditorias.map((a) => a.id);
  assert.deepStrictEqual(ver(), ids.slice().reverse());
  const lista = path.join(tmp, 'ids.txt'), fichas = path.join(tmp, 'fichas.json');
  fs.writeFileSync(lista, `${ids[1]}\n`); execFileSync('bash', [sh, 'apagar', lista, fichas], { env });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(fichas)).map((x) => x.id), [ids[1]]);
  assert.deepStrictEqual(ver(), [ids[2], ids[0]]);
  fs.writeFileSync(lista, '../x\n'); assert.throws(() => execFileSync('bash', [sh, 'apagar', lista, fichas], { env, stdio: 'ignore' }));
  assert.strictEqual(String(execFileSync('git', ['-C', remoto, 'rev-list', '--count', 'relatorios'])).trim(), '1');
});
test('remoção: valida o pedido e limpa a execução e o pedido', () => {
  const R = require('../scripts/github/remover'); const id = novoId(); const issue = (d) => ({ issue: { body: `x\n\`\`\`json\n${JSON.stringify(d)}\n\`\`\`` } });
  assert.deepStrictEqual(R.ids(issue({ remover: [id, id] })), [id]); assert.deepStrictEqual(R.ids({ inputs: { ids: id } }), [id]);
  for (const d of [{}, { remover: [] }, { remover: ['../..'] }, { remover: [id, 5] }, { remover: 'todas' }]) assert.throws(() => R.ids(issue(d)));
  const ch = []; const gh = (...a) => { ch.push(a.join(' ')); if (a[2] && a[2].endsWith('/runs/9')) throw new Error('HTTP 500'); return '[{"id":7}]'; };
  const falhas = R.rasto([{ execucao: 'https://github.com/a/b/actions/runs/5', issue: 3 }, { execucao: 'https://github.com/a/b/actions/runs/9', issue: null }], 'a/b', gh);
  assert.deepStrictEqual(falhas, ['execução 9']); assert.ok(ch.includes('-X DELETE repos/a/b/actions/runs/5') && ch.includes('-X DELETE repos/a/b/issues/comments/7') && ch.some((c) => c.includes('PATCH repos/a/b/issues/3')));
});
test('validação manual: estado final, relatório e cópia de segurança', async () => {
  const V = require('../site/validacao-nucleo'); const testes = require('../site/testes.json'); const crit = require('../config/criterios.json').criterios;
  const cobertos = new Set(testes.flatMap((t) => t.criterios)); assert.deepStrictEqual(crit.filter((c) => !cobertos.has(c.id)).map((c) => c.id), []);
  assert.strictEqual(new Set(testes.map((t) => t.id)).size, testes.length); for (const t of testes) for (const k of ['pt', 'es']) assert.ok(t.nome[k] && t.fase[k]);
  const dados = { proyecto: 'x', idioma: 'es', paginas: [], criterios: crit.map((c) => ({ id: c.id, nivel: c.nivel, nombre: c.nombre })), patrones: [{ id: 'G001', estado: 'confirmado', criterios: ['1.4.3'], nombre: { es: 'c', pt: 'c' }, veces: 1 }, { id: 'G002', estado: 'validar', criterios: ['2.4.4'], nombre: { es: 'l', pt: 'l' }, veces: 1 }] };
  const e = V.vazio('a'); const est = (id) => V.criteriosFinais(dados, testes, e, 'es').find((c) => c.id === id).final;
  assert.strictEqual(est('1.4.3'), 'falla'); assert.strictEqual(est('2.4.4'), 'pendiente'); assert.strictEqual(est('2.1.1'), 'pendiente');
  for (const t of testes) e.testes[t.id] = { r: 'passa', erros: [], nota: '' };
  assert.strictEqual(est('2.4.4'), 'pendiente', 'falta a decisão'); e.decisoes.G002 = { d: 'nao', nota: '' }; e.decisoes.G001 = { d: 'nao', nota: '' };
  assert.ok(V.criteriosFinais(dados, testes, e, 'es').every((c) => c.final === 'sin-errores')); e.decisoes.G002.d = 'erro'; assert.strictEqual(est('2.4.4'), 'falla');
  const et = testes.find((t) => t.criterios.length === 3); e.testes[et.id] = { r: 'falha', nota: '', erros: [{ id: 'e1', titulo: '<img src=x onerror=alert(1)>', onde: 'aqui', passos: '', criterios: [et.criterios[0]], gravidade: 'alta', img: null }] };
  assert.strictEqual(est(et.criterios[0]), 'falla'); assert.strictEqual(est(et.criterios[2]), 'sin-errores'); // só falha o critério escolhido
  const h = V.seccaoHtml(dados, testes, e, 'pt'); assert.ok(h.includes('M001') && !h.includes('<img src=x')); assert.doesNotMatch(h, /undefined/);
  const so = V.paginaManual({ manual: true, proyecto: '<b>x', idioma: 'es', paginas: [], patrones: [], criterios: require('../site/criterios.json') }, testes, e, 'es'); assert.ok(so.includes('M001') && !so.includes('<b>x')); assert.doesNotMatch(so, /undefined/);
  assert.strictEqual(require('../site/criterios.json').length, 55);
  assert.deepStrictEqual(V.limpar(JSON.parse(JSON.stringify(e)), 'a'), e); assert.throws(() => V.limpar({ x: 1 }, 'a'));
  assert.strictEqual(V.limpar({ v: 1, testes: { T01: { r: 'x"', erros: [{ id: '"><b>', img: 'javascript:1' }] } }, decisoes: {} }, 'a').testes.T01.erros[0].img, null);
});

test('ficheiro HTML: percurso completo do pedido ao relatório, no formato de sempre e sem publicar o ficheiro', { timeout: 180000 }, async () => {
  const nome = 'página 100% #1.html', texto = HTML.replace('<img src="x.png">', '<img src="x.png"><p>Ação</p>'), pub = path.join(tmp, 'pub-html');
  const pedido = { id: novoId(), ...validar({ html: { nome, gz: require('zlib').gzipSync(texto).toString('base64url') }, idioma: 'pt', leitor: true, nvda: true }) }, final = pedido.html.nome;
  const nv = path.join(tmp, 'nv-html.json'); fs.writeFileSync(nv, JSON.stringify({ version: 'x', paginas: [{ url: final, leitura: ['Unlabeled graphic', 'Teste'], titulos: [], tab: [] }] }));
  const f = await executar({ pedido, trabalho: path.join(tmp, 't-html'), publicar: pub, nvda: nv });
  assert.strictEqual(f.estado, 'concluida', f.erro); assert.deepStrictEqual(f.urls, [final]); assert.strictEqual(f.resumen.paginas, 1); assert.ok(f.resumen.entradas.confirmado > 0); assert.strictEqual(f.resumen.nvda.paginas, 1);
  assert.deepStrictEqual(Object.keys(f.ficheiros), ['html', 'pdf', 'xlsx', 'anexos', 'auditor', 'zip']);
  const h = fs.readFileSync(path.join(pub, 'informe-pt.html'), 'utf8'); for (const x of ['A. Resumo</h2>', 'B. Problemas confirmados</h2>', 'C. Por confirmar</h2>', 'D. Conclusão</h2>', 'Os 55 critérios</h2>', 'todas as ocorrências</h2>', 'Testes feitos pela ferramenta</h2>']) assert.ok(h.includes(x), x);
  assert.ok(h.includes(final)); assert.doesNotMatch(h, /127\.0\.0\.1/); assert.match(h, /O que a ferramenta não chegou a testar<\/h3><p>[^<]*<\/p><ul><li>/); // x.png não veio com o ficheiro
  assert.deepStrictEqual(fs.readdirSync(pub).filter((x) => /\.html$/.test(x)).sort(), ['informe-pt-auditor.html', 'informe-pt.html']); assert.ok(!fs.readFileSync(path.join(pub, 'ficha.json'), 'utf8').includes('Texto fraco'));
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(pub, 'validacao.json'), 'utf8')).paginas[0].url, null);
});
