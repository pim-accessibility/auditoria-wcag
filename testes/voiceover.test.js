'use strict';
// VoiceOver: indícios a partir das frases, leitura com um VoiceOver simulado, processo à parte e relatório. Não precisa de um Mac.
const { test } = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { indicioVO, leer, reais } = require('../src/motores/nvda'); const vo = require('../src/motores/voiceover'); const { lerPagina, semAjuda } = require('../scripts/voiceover/ler');
const P = require('../src/interface/publico/progresso');

test('voiceover: indícios', () => {
  for (const x of ['link', 'button', 'image', 'link image', 'border_top.gif image', 'edit text', 'visited link']) assert.strictEqual(indicioVO(x), 'sem-nome', x);
  for (const x of ['link Ler mais', 'link Read more…', 'visited link here']) assert.strictEqual(indicioVO(x), 'nome-generico', x);
  for (const x of ['link image W3C logo', 'link Overview', 'heading level 1 Horário', 'Demo starts here', 'Guardar button', 'button Guardar', 'Read more about images']) assert.strictEqual(indicioVO(x), null, x);
  assert.strictEqual(semAjuda('You are currently on a link, inside of web content. To click this link, press Control-Option-Space.'), ''); assert.strictEqual(semAjuda('link Ajuda. You are currently on a link.'), 'link Ajuda');
});
test('voiceover: pronto só em Mac, preparado e com permissão; diz sempre o que falta', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-')), f = path.join(d, 'sim'), g = path.join(d, 'node_modules/@guidepup/guidepup');
  try {
    const e = (plataforma) => { const r = vo.estado({ plataforma, pasta: d, permissao: f }); assert.strictEqual(r.disponivel, !r.motivo); return r.falta; };
    assert.strictEqual(e('win32'), 'mac'); assert.strictEqual(e('darwin'), 'preparar'); fs.mkdirSync(g, { recursive: true }); fs.writeFileSync(path.join(g, 'package.json'), '{}');
    assert.strictEqual(e('darwin'), 'permissao'); fs.writeFileSync(f, ''); assert.strictEqual(e('darwin'), null);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test('voiceover: lê a página, os títulos e o Tab, e recusa outra janela', async () => {
  const falso = (frases) => { let i = -1, log = [], foco = 0; const dizer = (f) => { log = [f]; }; return { foco: () => foco, next: async () => { i = Math.min(i + 1, frases.length - 1); dizer(frases[i]); }, nextHeading: async () => dizer('Heading not found'), press: async () => { foco++; dizer(`link ${foco}`); }, clearSpokenPhraseLog: async () => { log = []; }, spokenPhraseLog: async () => log, lastSpokenPhrase: async () => log[log.length - 1] || '' }; };
  const ler = (frases) => { const v = falso(frases); return lerPagina({ voiceOver: v, tecla: 'Tab', pagina: { url: 'http://x.pt/' }, navegar: async () => {}, page: { on() {}, goto: async () => null, waitForTimeout: async () => {}, title: async () => 'T', url: () => 'http://x.pt/', frames: () => [], evaluate: async (fn) => (/innerText/.test(String(fn)) ? ['horário'] : /activeElement\.shadowRoot|getRootNode/.test(String(fn)) ? (v.foco() > 2 ? '1' : String(v.foco())) : null) } }); };
  assert.deepStrictEqual(await ler(['heading level 1 Horário', 'link Ajuda']), { url: 'http://x.pt/', cortado: false, leitura: ['heading level 1 Horário', 'link Ajuda'], titulos: [], tab: ['link 1', 'link 2'] });
  assert.match((await ler(['Finder', 'Trash'])).erro, /não chegou/);
});
test('voiceover: processo à parte recebe a sessão em memória; se parar, há sempre um motivo', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-')), s = (n, c) => { const f = path.join(d, n); fs.writeFileSync(f, c); return f; };
  try {
    const vistas = [], r = await vo.ler([{ url: 'http://x.pt/', login: { estado: { a: 1 } } }], { avisar: (i) => vistas.push(i), escrever: () => {}, script: s('a.js', "process.on('message',(m)=>{process.send({pagina:0});process.send({resultado:{paginas:m.paginas}},()=>process.exit(0))})") });
    assert.deepStrictEqual(vistas, [0]); assert.deepStrictEqual(r.paginas[0].login, { estado: { a: 1 } });
    assert.match((await vo.ler([], { escrever: () => {}, script: s('b.js', 'process.exit(3)') })).erro, /código 3/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
test('voiceover: resultado de um ficheiro ou em memória, e fase no ecrã', () => {
  const r = leer({ version: null, paginas: [{ url: 'u', leitura: ['link'], tab: ['link Ler mais'], titulos: [] }] }, indicioVO); assert.deepStrictEqual([r.paginas[0].lectura[0].indicio, r.paginas[0].tabulacion[0].indicio], ['sem-nome', 'nome-generico']);
  assert.deepStrictEqual(reais({ nvda: null, voiceover: r }).map((x) => [x.nome, x.lidas.length]), [['VoiceOver', 1]]);
  const p = { fase: 'voiceover', i: 1, n: 2 }; assert.match(P.texto(p), /VoiceOver a página 1 de 2/); assert.strictEqual(P.estado(p, { vistas: 2, total: 2 }).estado, 'executar');
});
