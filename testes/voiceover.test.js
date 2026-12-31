'use strict';
// VoiceOver: indícios a partir das frases, leitura com um VoiceOver simulado, processo à parte e relatório. Não precisa de um Mac.
const { test } = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { indicioVO, leer, reais } = require('../src/motores/nvda'); const vo = require('../src/motores/voiceover'); const { lerPagina, semAjuda } = require('../scripts/voiceover/ler');
const P = require('../src/interface/publico/progresso');

test('voiceover: indícios', () => {
  for (const x of ['link', 'button', 'image', 'link image', 'border_top.gif image', 'edit text', 'visited link', 'link 3 of 6', 'edit text blank']) assert.strictEqual(indicioVO(x), 'sem-nome', x);
  for (const x of ['link Ler mais', 'link Read more…', 'visited link here', 'link Ler mais 2 of 6']) assert.strictEqual(indicioVO(x), 'nome-generico', x);
  for (const x of ['link image W3C logo', 'link Overview', 'heading level 1 Horário', 'Demo starts here', 'Guardar button', 'button Guardar', 'Read more about images']) assert.strictEqual(indicioVO(x), null, x);
  assert.strictEqual(indicioVO(semAjuda('Unlabeled image Unlabeled image To get missing image descriptions, open the context menu')), 'sem-nome'); assert.strictEqual(indicioVO(semAjuda('Unlabeled image Unlabeled image W3C logo. To get missing image descriptions, open the context menu')), null);
  assert.strictEqual(semAjuda('You are currently on a link, inside of web content. To click this link, press Control-Option-Space.'), ''); assert.strictEqual(semAjuda('link Ajuda. You are currently on a link.'), 'link Ajuda');
});
test('voiceover: pronto só em Mac, preparado e com permissão; diz sempre o que falta', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-')), f = path.join(d, 'sim'), g = path.join(d, 'node_modules');
  try {
    const e = (plataforma) => { const r = vo.estado({ plataforma, pasta: d, permissao: f }); assert.strictEqual(r.disponivel, !r.motivo); return r.falta; };
    assert.strictEqual(e('win32'), 'mac'); assert.strictEqual(e('darwin'), 'preparar'); fs.mkdirSync(g, { recursive: true }); assert.strictEqual(e('darwin'), 'preparar', 'uma preparação a meio não conta'); fs.writeFileSync(path.join(g, '.preparado'), '');
    assert.strictEqual(e('darwin'), 'permissao'); fs.writeFileSync(f, ''); assert.strictEqual(e('darwin'), null);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test('voiceover: lê a página, os títulos e o Tab, e recusa outra janela', async () => {
  const falso = (frases, preso) => { let i = -1, log = [], foco = 0; const titulos = ['heading level 1 Horário', 'heading level 2 Fim']; const dizer = (f) => { log = [f]; }; return { foco: () => foco, next: async () => { i++; dizer(i < frases.length ? frases[i] : preso ? (i % 2 ? '' : frases[frases.length - 1]) : 'Fim da leitura da página'); }, nextHeading: async () => dizer(titulos.shift() || 'Last heading heading level 2 Fim'), press: async () => { foco++; dizer(`link ${foco}`); }, clearSpokenPhraseLog: async () => { log = []; }, spokenPhraseLog: async () => log, lastSpokenPhrase: async () => log[log.length - 1] || '' }; };
  const ler = (frases, preso) => { const v = falso(frases, preso); return lerPagina({ voiceOver: v, tecla: 'Tab', pagina: { url: 'http://x.pt/' }, navegar: async () => {}, page: { on() {}, goto: async () => null, waitForTimeout: async () => {}, title: async () => 'T', url: () => 'http://x.pt/', frames: () => [], evaluate: async (fn) => (/innerText/.test(String(fn)) ? ['horário'] : /activeElement\.shadowRoot|getRootNode/.test(String(fn)) ? (v.foco() > 2 ? '1' : String(v.foco())) : null) } }); };
  assert.deepStrictEqual(await ler(['heading level 1 Horário', 'link Ajuda']), { url: 'http://x.pt/', cortado: false, leitura: ['heading level 1 Horário', 'link Ajuda'], titulos: ['heading level 1 Horário', 'heading level 2 Fim'], tab: ['link 1', 'link 2'] });
  const rep = ['heading level 1 Horário', ...Array(9).fill('link'), 'Depois']; assert.deepStrictEqual((await ler(rep)).leitura, rep, 'anúncios iguais seguidos contam todos');
  const preso = await ler(['heading level 1 Horário', 'link', 'link'], true); assert.strictEqual(preso.cortado, true, 'parar antes do fim é dito'); assert.deepStrictEqual(preso.leitura, ['heading level 1 Horário', 'link']);
  assert.match((await ler(['Finder', 'Trash'])).erro, /não chegou/);
});
test('voiceover: processo à parte recebe a sessão em memória; se parar, há sempre um motivo', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-')), s = (n, c) => { const f = path.join(d, n); fs.writeFileSync(f, c); return f; };
  try {
    const vistas = [], r = await vo.ler([{ url: 'http://x.pt/', login: { estado: { a: 1 } } }], { avisar: (i) => vistas.push(i), escrever: () => {}, script: s('a.js', "process.on('message',(m)=>{process.send({pagina:0});process.send({resultado:{paginas:m.paginas}},()=>process.exit(0))})") });
    assert.deepStrictEqual(vistas, [0]); assert.deepStrictEqual(r.paginas[0].login, { estado: { a: 1 } });
    const meio = await vo.ler([], { escrever: () => {}, script: s('c.js', "process.on('message',()=>process.send({parcial:{paginas:[{url:'a'}]}},()=>process.exit(4)))") }); assert.match(meio.erro, /código 4/); assert.strictEqual(meio.paginas.length, 1, 'o que já foi lido conserva-se');
    assert.match((await vo.ler([], { escrever: () => {}, script: s('b.js', 'process.exit(3)') })).erro, /código 3/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test('voiceover: resultado de um ficheiro ou em memória, e fase no ecrã', () => {
  const r = leer({ version: null, paginas: [{ url: 'u', leitura: ['link'], tab: ['link Ler mais'], titulos: [] }] }, indicioVO); assert.deepStrictEqual([r.paginas[0].lectura[0].indicio, r.paginas[0].tabulacion[0].indicio], ['sem-nome', 'nome-generico']);
  assert.deepStrictEqual(reais({ nvda: null, voiceover: r }).map((x) => [x.nome, x.lidas.length]), [['VoiceOver', 1]]);
  const p = { fase: 'voiceover', i: 1, n: 2 }; assert.match(P.texto(p), /VoiceOver a página 1 de 2/); assert.strictEqual(P.estado(p, { vistas: 2, total: 2 }).estado, 'executar');
});
test('voiceover: ler o endereço de uma ligação sem nome conta como indício e fica na ficha desse elemento', () => {
  const C = require('../src/consolidar'), x = '/html[1]/body[1]/a[1]', html = '<a href="/aviso-legal"></a>', cfg = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '../config', n), 'utf8'));
  const res = { pagina: 0, herramienta: 'axe', regla: 'axe:link-name', codigoRegla: 'link-name', nombreRegla: 'link-name', act: null, criteriosPropios: ['2.4.4', '4.1.2'], veredicto: 'fallo', mensaje: 'm', elemento: { selector: null, html, xpath: x }, version: 'v' };
  const d = C.consolidar({ paginas: [{ url: 'https://x.pt/', nombre: 'x', indice: 0 }], porPagina: [{ indice: 0, qw: { resultados: [], correctos: [], ejecucion: [] }, nav: { resultados: [res], correctos: [], ejecucion: [], xpaths: {}, medidas: {}, ayuda: [], avisos: [] } }], sensibles: cfg('reglas-sensibles.json'), descartes: cfg('descartes.json'), base: null, nvda: null, voiceover: leer({ paginas: [{ url: 'https://x.pt/', leitura: ['link aviso-legal 2 of 6', 'link Contactos'], tab: [], titulos: [] }] }, indicioVO) });
  assert.strictEqual(d.resumen.voiceover.indicios, 1); assert.deepStrictEqual(d.patrones[0].ocurrencias[0].nvda, [{ pagina: 0, frase: 'aviso-legal', leitor: 'VoiceOver' }]);
});
test('voiceover: em macOS 13 usa o browser do 14, sempre numa pasta só sua', () => {
  const { ambiente } = require('../scripts/voiceover/preparar'), a = (versao, arq) => ambiente({ versao, arq, env: {} });
  assert.deepStrictEqual(a('22.6.0', 'x64'), { PLAYWRIGHT_HOST_PLATFORM_OVERRIDE: 'mac14', PLAYWRIGHT_BROWSERS_PATH: '0' }); assert.strictEqual(a('22.6.0', 'arm64').PLAYWRIGHT_HOST_PLATFORM_OVERRIDE, 'mac14-arm64');
  assert.deepStrictEqual(a('24.1.0', 'arm64'), { PLAYWRIGHT_BROWSERS_PATH: '0' });
});
