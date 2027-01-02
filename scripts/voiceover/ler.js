'use strict';
// Lê cada página com o VoiceOver real em macOS, através do Guidepup, e guarda o que ele disse: leitura contínua, títulos e percurso com Tab.
// Uso: node ler.js pedido.json saida.json [webkit|chromium]. Também é chamado por bin/auditar.js --voiceover neste computador.
// Termina sempre com um ficheiro de saída: se o VoiceOver falhar, o relatório diz porquê em vez de ficar sem a secção.
const fs = require('fs');
const os = require('os');
const path = require('path');
const carregar = require('../../src/carregar');
const cookies = require('../../src/cookies');
const LIMITES = { frases: 400, ms: 9 * 60000, titulos: 60, tab: 80 };
const limpar = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const curto = (e) => limpar(e && e.message ? e.message : e).slice(0, 200);
// Instruções de uso que o VoiceOver acrescenta ao fim de uns segundos: não são o anúncio do elemento
const AJUDA = /^(you are currently on|to (click|enter|exit|interact|select|begin)|está (atualmente|actualmente|neste momento) (num|numa|em|en)|para (clicar|sair|introduzir|interagir|salir|hacer))\b/i;
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Identificadores das janelas que o VoiceOver tem de ter à frente
const APLICACAO = { webkit: 'org.webkit.Playwright', chromium: 'com.google.chrome.for.testing', chrome: 'com.google.Chrome' };
const tirarMarca = (page) => page.evaluate(() => { const m = document.getElementById('__marca_vo__'); if (m) m.remove(); }).catch(() => {});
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
  // Ao entrar, o cursor fica no primeiro elemento sem o anunciar: põe-se lá um campo provisório, para o primeiro da página ser lido.
  // Quem chama tira-o (tirarMarca) depois do primeiro passo: antes disso, o VoiceOver perdia o sítio
  await page.evaluate(() => { const m = document.createElement('input'); m.id = '__marca_vo__'; m.readOnly = true; m.tabIndex = -1; m.setAttribute('aria-label', 'Marca'); m.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)'; document.body.prepend(m); });
  await tecla(K.Enter); await voiceOver.interact({ capture: false }); await pausa(100);
  await voiceOver.clearSpokenPhraseLog();
}
const semAjuda = (f) => limpar(String(f || '').replace(/\.?\s*To get missing image descriptions, open the context menu\.?/gi, '')).split(/(?<=\.)\s+/).filter((p) => !AJUDA.test(p)).join(' ').replace(/\.\s*$/, '');

const CHAVE = () => { let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement; if (!e || e === document.body) return null; const p = []; for (let a = e; a; a = a.parentElement || (a.getRootNode().host || null)) p.push([...(a.parentElement ? a.parentElement.children : [a])].indexOf(a)); return p.join('.'); };
const LARGAR = () => { window.scrollTo(0, 0); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); };

// O que a página tem para percorrer: sem isto, uma lista vazia ou a meio, por falha nossa, passava por completa
const HA = () => { const ver = (q) => [...document.querySelectorAll(q)].filter((e) => e.id !== '__marca_vo__' && !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[aria-hidden="true"],[inert]')); return { titulos: ver('h1,h2,h3,h4,h5,h6,[role="heading"]').filter((e) => (!e.hasAttribute('role') || e.getAttribute('role') === 'heading') && e.innerText.trim()).length, tab: !!ver('a[href],button,input:not([type="hidden"]),select,textarea,[tabindex]:not([tabindex^="-"])').length }; };

// Última frase da página, posta por nós: o VoiceOver não diz que chegou ao fim, repete o último elemento ou cala-se
const FIM = 'Fim da leitura da página', PARADO = 12;
const porFim = (page) => page.evaluate((t) => { if (document.getElementById('__fim_vo__')) return; const m = document.createElement('p'); m.id = '__fim_vo__'; m.textContent = t; m.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);margin:0'; document.body.append(m); }, FIM);
const tirarFim = (page) => page.evaluate(() => { const m = document.getElementById('__fim_vo__'); if (m) m.remove(); }).catch(() => {});
// Repete um comando e guarda todas as frases, também as iguais: três ligações sem nome são três anúncios. Se ficar parado antes do fim, conta
// como cortado e guarda-se uma só das repetições finais, porque já não se sabe quantas são da página
async function recolher(voiceOver, comando, max, fimMs, { fim = () => false, saltar = () => false, depois = () => {} } = {}) {
  const out = []; let parado = 0, iguais = 0;
  for (let i = 0; i < max; i++) {
    if (Date.now() > fimMs) return { frases: out, cortado: true };
    await voiceOver.clearSpokenPhraseLog(); await comando();
    const f = limpar((await voiceOver.spokenPhraseLog()).map(semAjuda).filter(Boolean).join(', ')); if (!i) await depois();
    if (fim(f)) return { frases: out, cortado: false };
    if (saltar(f)) continue;
    const igual = f && f === out[out.length - 1]; if (f) out.push(f); if (igual) iguais++; else if (f) iguais = 0;
    parado = !f || igual ? parado + 1 : 0;
    if (parado >= PARADO) return { frases: out.slice(0, out.length - iguais), cortado: true };
  }
  return { frases: out, cortado: true };
}

// O VoiceOver diz «Last heading» no fim de cada bloco da página, não só no fim dela: ao insistir, passa ao bloco seguinte. Às vezes também diz que
// não há mais antes de tempo. Enquanto faltarem títulos dos que se veem na página («esperados»), insiste-se mais
const INSISTIR = 8;
function fimTitulos(esperados = 0) {
  const acabou = (f) => /not found|não encontrad|no encontrad/i.test(f), ultimo = (f) => /^(last heading|últim[oa] (título|cabeçalho|encabezado))/i.test(f); let falhas = 0, lidos = 0;
  return { fim: (f) => { if (acabou(f) || ultimo(f)) falhas += acabou(f) && lidos >= esperados ? 2 : 1; else if (f) { falhas = 0; lidos++; } return falhas >= (lidos >= esperados ? 2 : INSISTIR); }, saltar: (f) => acabou(f) || ultimo(f) };
}
// «recarregar»: no Chrome, o cursor volta ao sítio onde estava, que depois da leitura é o fim da página, e os títulos e o Tab ficavam vazios.
// Com a página acabada de abrir, começa sempre no início
async function lerPagina({ page, voiceOver, navegar, tecla, pagina, recarregar = false, limites = LIMITES }) {
  const { url } = pagina;
  const resp = await carregar.abrir(page, url); await page.waitForTimeout(2000);
  await carregar.conferir(page, resp, pagina); if (await cookies.tratar(page, pagina)) await carregar.repor(page, pagina);
  // Se a página já não abrir, o que foi lido conserva-se e a leitura conta como incompleta
  let perdida = false; const topo = async (repor) => { if (repor && recarregar) { try { await carregar.carregar(page, pagina); } catch (e) { console.log(`  VoiceOver: a página não voltou a abrir: ${curto(e)}`); perdida = true; return; } } await page.evaluate(LARGAR); await navegar(page); }, depois = () => tirarMarca(page);
  await porFim(page); await topo();
  // O tempo da página reparte-se: 60 % para a leitura, 15 % para os títulos e o resto para o Tab
  const t0 = Date.now(), ate = (q) => t0 + limites.ms * q;
  const leitura = await recolher(voiceOver, () => voiceOver.next(), limites.frases, ate(0.6), { depois, fim: (f) => f.includes(FIM) });
  await tirarFim(page);
  // Prova de que leu mesmo a página, e não outra janela
  const palavras = await page.evaluate(() => [...new Set((document.body.innerText.toLowerCase().match(/[\p{L}]{5,}/gu) || []))].slice(0, 400)), dito = leitura.frases.join(' ').toLowerCase();
  if (!leitura.frases.length || (palavras.length && !palavras.some((p) => dito.includes(p)))) return { url, erro: 'O VoiceOver não chegou ao conteúdo da página.' };
  await topo(true);
  const ha = perdida ? {} : await page.evaluate(HA).catch(() => null) || {}, lerTitulos = () => recolher(voiceOver, () => voiceOver.nextHeading(), limites.titulos, ate(0.75), { depois, ...fimTitulos(ha.titulos) });
  let titulos = perdida ? { frases: [], cortado: true } : await lerTitulos();
  const faltamTitulos = () => titulos.frases.length < Math.min(ha.titulos || 0, limites.titulos);
  // Uma segunda volta, se faltarem títulos: fica a que leu mais
  if (!perdida && faltamTitulos() && Date.now() < ate(0.7)) { await topo(true); if (!perdida) { const outra = await lerTitulos(); if (outra.frases.length > titulos.frases.length) titulos = outra; } }
  if (!perdida) await topo(true);
  // Ao entrar na página, o VoiceOver pode pôr o foco na primeira ligação: volta-se atrás, para o Tab não a saltar
  if (recarregar && !perdida) await page.evaluate(() => { const m = document.getElementById('__marca_vo__'); if (m) m.focus(); });
  const vistos = new Set(), tab = []; let fora = 0, tudo = false;
  for (let i = 0; !perdida && i < limites.tab && Date.now() < ate(1); i++) {
    await voiceOver.clearSpokenPhraseLog(); await voiceOver.press(tecla); if (!i) await depois();
    const chave = await page.evaluate(CHAVE).catch(() => null);
    if (!chave && !tab.length && ++fora < 4) continue; // as primeiras paragens podem ser da janela
    if (!chave || vistos.has(chave)) { tudo = true; break; } // saiu da página ou deu a volta
    vistos.add(chave); const f = (await voiceOver.spokenPhraseLog()).map(semAjuda).filter(Boolean).join(', ');
    tab.push(!i && (!f || /\bMarca\b/.test(f)) ? '(anúncio não captado)' : f || '(silêncio)'); // no Chrome, a primeira frase ainda pode ser a do campo provisório
  }
  const faltam = titulos.frases.length < (ha.titulos || 0) || (ha.tab && !tab.length);
  return { url, cortado: leitura.cortado || titulos.cortado || !tudo || !!faltam || !!pagina.avisoAberto || carregar.semFim(page), leitura: leitura.frases, titulos: titulos.frases, tab };
}

// «paginas»: [{ url, nome, login… }]. «lancar» abre o browser, à vista: o VoiceOver só lê janelas visíveis
async function lerTodas(paginas, { guidepup, aplicacao, lancar, tecla, avisar = () => {}, guardar = () => {}, limites }) {
  const { voiceOver } = guidepup, saida = { version: null, paginas: [] };
  const b = await lancar(), ligar = () => voiceOver.start({ capture: 'initial' }), desligar = () => voiceOver.stop().catch(() => {});
  try {
    // O VoiceOver só fica pronto a ler se já houver uma janela do browser quando se liga
    await (await (await b.newContext()).newPage()).goto('about:blank'); await pausa(1000);
    await ligar();
    try {
      try { saida.version = String(voiceOver.version || '') || null; } catch (e) { /* sem versão */ }
      const ms = Math.min(LIMITES.ms, Math.floor(45 * 60000 / paginas.length));
      for (const [i, p] of paginas.entries()) {
        avisar(i, p); let r;
        // Se o VoiceOver deixar de responder, desliga-se e tenta-se uma segunda vez. Uma página que não abre não se repete
        for (let vez = 1; vez <= 2; vez++) {
          let ctx = null, repetir = false;
          try {
            ctx = await b.newContext({ viewport: null, ...carregar.opcoesSessao(p) }); await carregar.injetarSessao(ctx, p); const page = await ctx.newPage();
            r = await lerPagina({ page, voiceOver, tecla, pagina: { ...p }, recarregar: aplicacao !== APLICACAO.webkit, limites: { ...LIMITES, ms, ...limites }, navegar: (pg) => irParaConteudo({ guidepup, voiceOver, page: pg, aplicacao }) });
            repetir = !!r.erro;
          } catch (e) { r = { erro: curto(e) }; repetir = !(e instanceof carregar.ErroPagina); console.log(`  VoiceOver, tentativa ${vez}: ${curto(e)}${e.cause ? ` | ${curto(e.cause)}` : ''}`); }
          if (ctx) await ctx.close().catch(() => {});
          if (!repetir) break;
          if (vez < 2 || i < paginas.length - 1) { await desligar(); await pausa(2000); await ligar().catch((e) => console.log(`  VoiceOver: ${curto(e)}`)); }
        }
        r = { ...r, url: p.nome || p.url }; saida.paginas.push(r); guardar({ ...saida, erro: i < paginas.length - 1 ? 'O VoiceOver não terminou todas as páginas.' : null }); console.log(r.erro ? `  VoiceOver: não lida: ${r.erro}` : `  VoiceOver: ${r.leitura.length} anúncios, ${r.titulos.length} títulos, ${r.tab.length} paragens de Tab`);
      }
    } finally { await desligar(); }
  } finally { await b.close().catch(() => {}); }
  return saida;
}
// No Safari, Tab só para nos campos; as ligações percorrem-se com Opção+Tab
const teclaDe = (browser) => (browser === 'webkit' ? 'Alt+Tab' : 'Tab');

async function principal(pedido, browser, guardar) {
  const guidepup = require('@guidepup/guidepup'), pw = require('playwright');
  let srv = null, alvos = (pedido.urls || []).map((url) => ({ url, nome: url }));
  if (pedido.html) { const f = require('../github/pedido').gravarHtml(pedido.html, fs.mkdtempSync(path.join(os.tmpdir(), 'vo-'))); srv = await require('../../src/servidor').iniciar(path.dirname(f)); alvos = [{ url: srv.url + encodeURIComponent(path.basename(f)), nome: pedido.html.nome }]; }
  try { return await lerTodas(alvos, { guidepup, aplicacao: APLICACAO[browser], tecla: teclaDe(browser), lancar: () => pw[browser].launch({ headless: false }), guardar, avisar: (i, p) => console.log(`VoiceOver: ${p.nome}`) }); } finally { if (srv) await srv.cerrar(); }
}

if (require.main === module && process.argv[2] === '--ipc') {
  // Neste Mac usa-se o Chrome para testes, que não se confunde com o Chrome da pessoa
  process.on('disconnect', () => process.kill(process.pid, 'SIGTERM')); // a auditoria foi cancelada: o Guidepup desliga o VoiceOver
  process.once('message', async ({ paginas }) => {
    let r;
    try { r = await lerTodas(paginas, { guidepup: require('@guidepup/guidepup'), aplicacao: APLICACAO.chromium, tecla: 'Tab', lancar: () => require('playwright').chromium.launch({ headless: false }), avisar: (i) => process.send({ pagina: i }), guardar: (parcial) => process.send({ parcial }) }); } catch (e) { r = { erro: curto(e), paginas: [] }; }
    process.send({ resultado: r }, () => process.exit(0));
  });
} else if (require.main === module) {
  const [ent, sai, browser = 'webkit'] = process.argv.slice(2), gravar = (d) => fs.writeFileSync(sai, JSON.stringify(d, null, 1));
  setTimeout(() => process.exit(0), 55 * 60000).unref();
  gravar({ erro: 'O VoiceOver não terminou a tempo.', paginas: [] });
  (async () => principal(JSON.parse(fs.readFileSync(ent, 'utf8')), browser, gravar))()
    .then(gravar, (e) => { console.error(e); gravar({ erro: curto(e), paginas: [] }); }).then(() => process.exit(0));
}
module.exports = { HA, FIM, porFim, tirarFim, recolher, lerPagina, lerTodas, semAjuda, teclaDe, irParaConteudo, APLICACAO };
