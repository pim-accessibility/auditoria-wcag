'use strict';
// Lê cada página com o VoiceOver real em macOS, através do Guidepup, e guarda o que ele disse: leitura contínua, títulos e percurso com Tab.
// Uso: node ler.js pedido.json saida.json [webkit|chromium]. Também é chamado por bin/auditar.js --voiceover neste computador.
// Termina sempre com um ficheiro de saída: se o VoiceOver falhar, o relatório diz porquê em vez de ficar sem a secção.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { recolher } = require('../nvda/ler');
const carregar = require('../../src/carregar');
const cookies = require('../../src/cookies');
const LIMITES = { frases: 400, ms: 6 * 60000, titulos: 60, tab: 80 };
const limpar = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const curto = (e) => limpar(e && e.message ? e.message : e).slice(0, 200);
// Instruções de uso que o VoiceOver acrescenta ao fim de uns segundos: não são o anúncio do elemento
const AJUDA = /^(you are currently on|to (click|enter|exit|interact|select|begin)|está (atualmente|actualmente|neste momento) (num|numa|em|en)|para (clicar|sair|introduzir|interagir|salir|hacer))\b/i;
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Identificadores das janelas que o VoiceOver tem de ter à frente
const APLICACAO = { webkit: 'org.webkit.Playwright', chromium: 'com.google.chrome.for.testing', chrome: 'com.google.Chrome' };
// Leva o cursor do VoiceOver ao início da página, pelo seletor de itens (VO+I), e entra no conteúdo
async function irParaConteudo({ guidepup, voiceOver, page, aplicacao }) {
  const { MacOSKeyCodes: K, voiceOverKeyCodeCommands: V, macOSActivateId } = guidepup, tecla = async (keyCode) => { await voiceOver.perform({ keyCode }, { capture: false }); await pausa(100); };
  const dito = async () => (await voiceOver.lastSpokenPhrase()).toLowerCase();
  await macOSActivateId(aplicacao); await tecla(K.Control); await page.bringToFront();
  let aberto = false;
  for (let i = 0; i < 8 && !aberto; i++) { await tecla(K.Control); await tecla(K.Escape); await voiceOver.perform(V.openItemChooser, { capture: true }); aberto = /item chooser|seletor de itens|selector de ítems/.test(await dito()); }
  if (!aberto) throw new Error('O VoiceOver não chegou à janela do navegador.');
  let achou = false; const alvo = /web content|conteúdo (da )?web|contenido web/;
  for (let i = 0; i < 4 && !achou; i++) {
    for (const c of 'web content') { await tecla(K.Control); await voiceOver.type(c, { capture: 'initial' }); if (alvo.test(await dito())) { achou = true; break; } }
    if (!achou) await tecla(K.Backspace);
  }
  if (!achou) { await tecla(K.Escape); throw new Error('O VoiceOver não encontrou o conteúdo da página.'); }
  // Ao entrar, o cursor fica no primeiro elemento sem o anunciar: põe-se lá um campo provisório, para o primeiro da página ser lido
  await page.evaluate(() => { const m = document.createElement('input'); m.id = '__marca_vo__'; m.readOnly = true; m.tabIndex = -1; m.setAttribute('aria-label', 'Marca'); m.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)'; document.body.prepend(m); });
  try {
    await tecla(K.Enter); await voiceOver.interact({ capture: false }); await pausa(100);
    await voiceOver.clearSpokenPhraseLog(); await voiceOver.next({ capture: 'initial' });
  } finally { await page.evaluate(() => { const m = document.getElementById('__marca_vo__'); if (m) m.remove(); }).catch(() => {}); }
}
const semAjuda = (f) => limpar(f).split(/(?<=\.)\s+/).filter((p) => !AJUDA.test(p)).join(' ').replace(/\.\s*$/, '');

const CHAVE = () => { let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement; if (!e || e === document.body) return null; const p = []; for (let a = e; a; a = a.parentElement || (a.getRootNode().host || null)) p.push([...(a.parentElement ? a.parentElement.children : [a])].indexOf(a)); return p.join('.'); };
const LARGAR = () => { window.scrollTo(0, 0); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); };

async function lerPagina({ page, voiceOver, navegar, tecla, pagina, limites = LIMITES }) {
  const { url } = pagina;
  const resp = await carregar.abrir(page, url); await page.waitForTimeout(2000);
  await carregar.conferir(page, resp, pagina); await cookies.tratar(page, pagina);
  const vo = { clearSpokenPhraseLog: () => voiceOver.clearSpokenPhraseLog(), spokenPhraseLog: async () => (await voiceOver.spokenPhraseLog()).map(semAjuda).filter(Boolean) };
  const topo = async () => { await page.evaluate(LARGAR); await navegar(page); };
  await topo();
  const fim = Date.now() + limites.ms, primeira = semAjuda(await voiceOver.lastSpokenPhrase());
  const leitura = await recolher(vo, () => voiceOver.next(), limites.frases, fim);
  if (primeira && primeira !== leitura.frases[0]) leitura.frases.unshift(primeira);
  // Prova de que leu mesmo a página, e não outra janela
  const palavras = await page.evaluate(() => [...new Set((document.body.innerText.toLowerCase().match(/[\p{L}]{5,}/gu) || []))].slice(0, 400)), dito = leitura.frases.join(' ').toLowerCase();
  if (!leitura.frases.length || (palavras.length && !palavras.some((p) => dito.includes(p)))) return { url, erro: 'O VoiceOver não chegou ao conteúdo da página.' };
  await topo();
  const titulos = await recolher(vo, () => voiceOver.nextHeading(), limites.titulos, fim + 60000, (f) => /heading not found|cabeçalho não encontrado|título não encontrado|encabezado no encontrado/i.test(f));
  await topo(); await page.evaluate(LARGAR);
  const vistos = new Set(), tab = [];
  for (let i = 0; i < limites.tab && Date.now() < fim + 180000; i++) {
    await voiceOver.clearSpokenPhraseLog(); await voiceOver.press(tecla);
    const chave = await page.evaluate(CHAVE).catch(() => null);
    if (!chave || vistos.has(chave)) break; // saiu da página ou deu a volta
    vistos.add(chave); tab.push((await vo.spokenPhraseLog()).join(', ') || '(silêncio)');
  }
  return { url, cortado: leitura.cortado, leitura: leitura.frases, titulos: titulos.frases, tab };
}

// «paginas»: [{ url, nome, login… }]. «lancar» abre o browser, à vista: o VoiceOver só lê janelas visíveis
async function lerTodas(paginas, { guidepup, aplicacao, lancar, tecla, avisar = () => {}, limites }) {
  const { voiceOver } = guidepup, saida = { version: null, paginas: [] };
  const b = await lancar();
  try {
    const abrir = async (p) => { const ctx = await b.newContext({ viewport: null, ...carregar.opcoesSessao(p) }); await carregar.injetarSessao(ctx, p); return ctx; };
    await voiceOver.start({ capture: 'initial' });
    try {
      try { saida.version = String(voiceOver.version || '') || null; } catch (e) { /* sem versão */ }
      const ms = Math.min(LIMITES.ms, Math.floor(45 * 60000 / paginas.length));
      for (const [i, p] of paginas.entries()) {
        avisar(i, p); let ctx = null, r;
        try { ctx = await abrir(p); const page = await ctx.newPage(); r = await lerPagina({ page, voiceOver, tecla, pagina: { ...p }, limites: { ...LIMITES, ms, ...limites }, navegar: (pg) => irParaConteudo({ guidepup, voiceOver, page: pg, aplicacao }) }); } catch (e) { r = { erro: curto(e) }; }
        if (ctx) await ctx.close().catch(() => {});
        r = { ...r, url: p.nome || p.url }; saida.paginas.push(r); console.log(r.erro ? `  VoiceOver: não lida: ${r.erro}` : `  VoiceOver: ${r.leitura.length} anúncios, ${r.titulos.length} títulos, ${r.tab.length} paragens de Tab`);
      }
    } finally { await voiceOver.stop().catch(() => {}); }
  } finally { await b.close().catch(() => {}); }
  return saida;
}
// No Safari, Tab só para nos campos; as ligações percorrem-se com Opção+Tab
const teclaDe = (browser) => (browser === 'webkit' ? 'Alt+Tab' : 'Tab');

async function principal(pedido, browser) {
  const guidepup = require('@guidepup/guidepup'), pw = require('playwright');
  let srv = null, alvos = (pedido.urls || []).map((url) => ({ url, nome: url }));
  if (pedido.html) { const f = require('../github/pedido').gravarHtml(pedido.html, fs.mkdtempSync(path.join(os.tmpdir(), 'vo-'))); srv = await require('../../src/servidor').iniciar(path.dirname(f)); alvos = [{ url: srv.url + encodeURIComponent(path.basename(f)), nome: pedido.html.nome }]; }
  try { return await lerTodas(alvos, { guidepup, aplicacao: APLICACAO[browser], tecla: teclaDe(browser), lancar: () => pw[browser].launch({ headless: false }), avisar: (i, p) => console.log(`VoiceOver: ${p.nome}`) }); } finally { if (srv) await srv.cerrar(); }
}

if (require.main === module && process.argv[2] === '--ipc') {
  // Neste Mac usa-se o Chrome para testes, que não se confunde com o Chrome da pessoa
  process.on('disconnect', () => process.kill(process.pid, 'SIGTERM')); // a auditoria foi cancelada: o Guidepup desliga o VoiceOver
  process.once('message', async ({ paginas }) => {
    let r;
    try { r = await lerTodas(paginas, { guidepup: require('@guidepup/guidepup'), aplicacao: APLICACAO.chromium, tecla: 'Tab', lancar: () => require('playwright').chromium.launch({ headless: false }), avisar: (i) => process.send({ pagina: i }) }); } catch (e) { r = { erro: curto(e), paginas: [] }; }
    process.send({ resultado: r }, () => process.exit(0));
  });
} else if (require.main === module) {
  const [ent, sai, browser = 'webkit'] = process.argv.slice(2), gravar = (d) => fs.writeFileSync(sai, JSON.stringify(d, null, 1));
  setTimeout(() => process.exit(0), 55 * 60000).unref();
  gravar({ erro: 'O VoiceOver não terminou a tempo.', paginas: [] });
  (async () => principal(JSON.parse(fs.readFileSync(ent, 'utf8')), browser))()
    .then(gravar, (e) => { console.error(e); gravar({ erro: curto(e), paginas: [] }); }).then(() => process.exit(0));
}
module.exports = { lerPagina, lerTodas, semAjuda, teclaDe, irParaConteudo, APLICACAO };
