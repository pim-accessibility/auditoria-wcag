'use strict';
// Abre uma página e confirma que é mesmo o site: uma página de erro ou de bloqueio nunca pode ser auditada como se fosse o conteúdo.
const BLOQUEIO_TITULO = /^(just a moment|attention required|access denied|acceso denegado|acesso negado|403 forbidden|forbidden|un momento|um momento|request rejected|bot verification|security check|are you a robot|pardon our interruption)\b/i;

class ErroPagina extends Error { constructor(codigo, detalhe) { super(MOTIVOS.pt[codigo](detalhe)); this.codigo = codigo; this.detalhe = detalhe; } }
const MOTIVOS = {
  pt: {
    http: (d) => `O servidor respondeu com o erro HTTP ${d}.`,
    bloqueio: (d) => `O site mostrou uma página de bloqueio ou de verificação («${d}») em vez do conteúdo.`,
    tipo: (d) => `O endereço não devolve uma página HTML (${d}).`,
    ligacao: (d) => `Não foi possível abrir a página (${d}).`,
    analise: (d) => `A análise falhou (${d}).`
  },
  es: {
    http: (d) => `El servidor respondió con el error HTTP ${d}.`,
    bloqueio: (d) => `El sitio mostró una página de bloqueo o de verificación («${d}») en lugar del contenido.`,
    tipo: (d) => `La dirección no devuelve una página HTML (${d}).`,
    ligacao: (d) => `No se pudo abrir la página (${d}).`,
    analise: (d) => `El análisis falló (${d}).`
  }
};
const motivo = (e, idioma) => (MOTIVOS[idioma][e.codigo] || MOTIVOS[idioma].analise)(e.detalhe);
const curto = (e) => String((e && e.message) || e).split('\n')[0].replace(/^page\.goto: /, '').slice(0, 160);

// Pedidos fetch/xhr e documentos de iframes em curso, por página; tem de começar antes da navegação
const emCurso = new WeakMap();
function vigiar(page) {
  if (emCurso.has(page)) return;
  const s = new Set(); emCurso.set(page, s);
  page.on('request', (r) => { if (/^(fetch|xhr|document)$/.test(r.resourceType())) s.add(r); });
  for (const ev of ['requestfinished', 'requestfailed']) page.on(ev, (r) => s.delete(r));
  // Uma navegação nova abandona os pedidos da página anterior
  page.on('request', (r) => { try { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) s.clear(); } catch (e) { /* sem moldura */ } });
}

// Desce a página por passos e volta ao topo, para carregar imagens, iframes e secções lazy. A volta passa pelo meio da página:
// os cabeçalhos que se escondem ao descer veem um movimento para cima e repõem-se antes de qualquer medição.
const DESCIDA = async (teto) => {
  const s = document.scrollingElement; if (!s || s.scrollHeight <= innerHeight + 2) return;
  const t0 = performance.now(), fim = s.scrollHeight, passo = Math.max(innerHeight * 0.8, fim / 14), ir = (y) => { s.scrollTo({ top: y, behavior: 'instant' }); return new Promise((ok) => setTimeout(ok, 50)); };
  for (let y = passo; performance.now() - t0 < teto - 200; y += passo) { await ir(y); if (y >= fim) break; }
  await ir(s.scrollTop / 2); await ir(0); await ir(0);
};

// Espera pelo conteúdo dinâmico: um mínimo, a descida da página e, até ao máximo, enquanto entrarem elementos ou houver pedidos por responder.
// Devolve null, ou o que ainda estava a mudar quando o tempo se esgotou.
const MINIMO = 1500, MAXIMO = 5000, CALMA = 400;
async function estabilizar(page, minimo) {
  vigiar(page);
  const t0 = Date.now(), min = minimo || MINIMO, max = Math.max(MAXIMO, min);
  // Milissegundos desde o último elemento acrescentado (a primeira chamada começa a observar)
  const calma = () => page.evaluate(() => {
    if (!window.__novos) { window.__novos = { t: -1e9 }; window.__novos.o = new MutationObserver((l) => { if (l.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1))) window.__novos.t = performance.now(); }); window.__novos.o.observe(document, { childList: true, subtree: true }); }
    return performance.now() - window.__novos.t;
  }).catch(() => 0);
  const falta = async () => (emCurso.get(page).size ? 'pedidos por responder' : (await calma()) < CALMA ? 'elementos ainda a entrar' : null);
  await calma(); await page.waitForTimeout(min);
  await page.evaluate(DESCIDA, 1000).catch(() => {});
  let motivo = await falta();
  while (motivo && Date.now() - t0 < max) { await page.waitForTimeout(100); motivo = await falta(); }
  await page.evaluate(() => { if (window.__novos) { window.__novos.o.disconnect(); delete window.__novos; } }).catch(() => {});
  return motivo && `carga: a página não estabilizou em ${max / 1000} s (${motivo}); o conteúdo que chegar depois não foi analisado`;
}

// Sessão: o localStorage capturado só entra na origem da página auditada, nunca em iframes de terceiros. «alvo» é um contexto ou uma página.
async function injetarSessao(alvo, pagina) {
  if (!pagina.almacenamiento || !pagina.url) return;
  await alvo.addInitScript(({ s, origem }) => { if (location.origin === origem) for (const k in s) localStorage.setItem(k, s[k]); }, { s: pagina.almacenamiento, origem: new URL(pagina.url).origin });
}

// Carga completa de uma página da auditoria (endereço ou HTML), já estabilizada. Devolve o mesmo que estabilizar
async function carregar(page, pagina) {
  vigiar(page);
  if (pagina.html) await page.setContent(pagina.html, { waitUntil: 'load' }); else await abrir(page, pagina.url);
  return estabilizar(page, pagina.espera);
}

async function abrir(page, url) {
  vigiar(page);
  let resp;
  try { resp = await page.goto(url, { waitUntil: 'load', timeout: 45000 }); }
  catch (e) {
    // Sites com pedidos que nunca terminam: se o DOM já existe, a auditoria pode continuar
    if (!/Timeout/i.test(e.message)) throw new ErroPagina('ligacao', curto(e));
    const pronto = await page.evaluate(() => document.readyState !== 'loading' && !!document.body && document.body.childElementCount > 0 && location.href !== 'about:blank').catch(() => false);
    if (!pronto) throw new ErroPagina('ligacao', 'tempo esgotado / tiempo agotado: 45 s');
  }
  return resp;
}

// Verificação antes de qualquer motor. Devolve o endereço final, para avisar de redirecionamentos.
async function verificar(page, url) {
  const resp = await abrir(page, url);
  await estabilizar(page);
  const titulo = ((await page.title().catch(() => '')) || '').trim();
  if (BLOQUEIO_TITULO.test(titulo)) throw new ErroPagina('bloqueio', titulo.slice(0, 80));
  if (resp && resp.status() >= 400) throw new ErroPagina('http', resp.status());
  const tipo = resp ? resp.headers()['content-type'] || '' : '';
  if (tipo && !/html/i.test(tipo)) throw new ErroPagina('tipo', tipo.split(';')[0]);
  return { urlFinal: page.url(), titulo };
}

module.exports = { abrir, carregar, estabilizar, vigiar, injetarSessao, verificar, motivo, ErroPagina, curto };
