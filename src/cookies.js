'use strict';
// Aviso de cookies: cobre a página e impede de medir o que está por baixo. Analisa-se primeiro o próprio aviso e depois fecha-se,
// com a escolha que menos autoriza: rejeitar, só os necessários e, sem outra opção, aceitar. Nunca segue ligações nem envia formulários com campos.
const { correrAxe } = require('./motores/axe');

// Corre em cada documento da página. Devolve o botão a usar (e deixa em window.__avisoCookies o que se sabe dele), ou null
const BUSCAR = () => {
  delete window.__avisoCookies;
  const limpo = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const vista = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); };
  const pai = (e) => e.parentElement || (e.getRootNode().host || null);
  const texto = (e) => { let s = ''; const ver = (n) => { for (const c of n.childNodes) { if (s.length > 6000) return; if (c.nodeType === 3) s += ` ${c.data}`; else if (c.nodeType === 1 && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(c.tagName)) { if (c.shadowRoot) ver(c.shadowRoot); ver(c); } } }; if (e.shadowRoot) ver(e.shadowRoot); ver(e); return s; };
  const TIPOS = [
    ['rejeitar', /^((nao|no) (aceit|acept|concord|estoy de acuerdo|permit)|rejeit|recus|rechaz|deneg|reject|declin|refus|deny|disagree|discord|do not (accept|agree|consent|allow)|i do not|tout refuser|(alle )?ablehnen)|^(continuar|seguir|continue) (sem|sin|without) (aceit|acept|accept|consent)/],
    ['necessarios', /(apenas|\bso\b|somente|solo|only|unicamente|exclusivamente).{0,25}(necessari|necesari|essencia|esencia|necessary|essential|obrigator|obligator|tecnic|funciona)|^(necessary|essential) (cookies )?only/],
    ['aceitar', /^(aceit|acept|accept|allow (all|cookies)|permitir (tod|cookies)|concord|estoy de acuerdo|de acuerdo|(i )?agree|ok$|ok,|entend|entiend|got it|percebi|compreend|comprend|fechar|cerrar|close|dismiss|x$|×$)/]
  ];
  const TEMA = /cookie|consent|rgpd|gdpr/, NOME = /cookie|consent|gdpr|onetrust|didomi|usercentrics|cmp/i;
  const todos = []; const juntar = (r) => { for (const e of r.querySelectorAll('*')) { if (e.matches('button,[role=button],input[type=button],input[type=submit],a')) todos.push(e); if (e.shadowRoot) juntar(e.shadowRoot); } }; juntar(document);
  const opcoes = [];
  for (const b of todos) {
    if (b.tagName === 'A' && b.hasAttribute('href') && !/^\s*(#|javascript:)/i.test(b.getAttribute('href'))) continue;
    const nome = String(b.innerText || b.value || b.getAttribute('aria-label') || b.title || '').replace(/\s+/g, ' ').trim(), n = limpo(nome); if (!n || n.length > 70) continue;
    const k = TIPOS.findIndex(([, re]) => re.test(n)); if (k < 0 || !vista(b)) continue;
    // O aviso é o antepassado mais alto que flutua sobre a página, é um diálogo ou se identifica como aviso de cookies
    let aviso = null; for (let a = pai(b); a && a !== document.body && a !== document.documentElement; a = pai(a)) { const s = getComputedStyle(a); if (/^(fixed|sticky)$/.test(s.position) || a.matches('[role=dialog],[role=alertdialog],dialog[open]') || NOME.test(`${a.id} ${a.getAttribute('class') || ''}`)) aviso = a; }
    if (!aviso && window !== window.top) aviso = document.body;
    if (!aviso) continue; const t = limpo(texto(aviso)); if (!TEMA.test(t) || t.length > 5900) continue;
    if ([...aviso.querySelectorAll('input')].some((i) => /^(text|email|password|tel|search|number)$/.test(i.type) && vista(i))) continue;
    opcoes.push({ b, k, aviso, nome });
  }
  if (!opcoes.length) return null;
  opcoes.sort((x, y) => x.k - y.k); const o = opcoes[0];
  window.__avisoCookies = { escolha: TIPOS[o.k][0], botao: o.nome, xpath: window.__xp && window === window.top ? window.__xp(o.aviso) : null };
  return o.b;
};

async function procurar(page) {
  for (const f of page.frames()) {
    let moldura = null;
    try {
      if (f !== page.mainFrame()) { moldura = await f.frameElement(); if (!(await moldura.isVisible())) continue; }
      const h = await f.evaluateHandle(BUSCAR), botao = h.asElement(); if (!botao) continue;
      const info = await f.evaluate(() => window.__avisoCookies);
      if (moldura) info.xpath = await moldura.evaluate((e) => (window.__xp ? window.__xp(e) : null));
      return { ...info, el: botao };
    } catch (e) { /* moldura que não responde ou já saiu */ }
  }
  return null;
}
const comPrazo = (p, ms) => { let t; return Promise.race([p, new Promise((ok) => { t = setTimeout(ok, ms, null); })]).finally(() => clearTimeout(t)); };

// «primeira»: a verificação de cada página. Só aí se analisa o aviso e se guarda a escolha, para as outras cargas já não o mostrarem
async function tratar(page, pagina, { primeira = false } = {}) {
  if (pagina.html || pagina.manterCookies) return;
  let a = await comPrazo(procurar(page).catch(() => null), 8000); if (!a) return;
  const visto = { xpath: a.xpath, escolha: a.escolha, botao: a.botao, fechado: false }, url = page.url();
  let axe = null;
  if (primeira && a.xpath) axe = await correrAxe(page, a.xpath).catch(() => null);
  // Há avisos com um segundo passo
  for (let i = 0; a && i < 3; i++) {
    try { await a.el.click({ timeout: 3000 }); } catch (e) { await a.el.evaluate((b) => b.click()).catch(() => {}); }
    await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
    for (let k = 0; k < 10; k++) { await page.waitForTimeout(200); a = await comPrazo(procurar(page).catch(() => null), 8000); if (!a) break; }
  }
  visto.fechado = !a;
  if (page.url().split('#')[0] !== url.split('#')[0]) await page.goto(url, { waitUntil: 'load', timeout: 45000 }).catch(() => {});
  if (!primeira) return;
  pagina.cookies = visto; if (axe) pagina.axeAviso = axe;
  delete pagina.carga; // contava também os elementos do aviso
  // Com login não se guarda: a sessão da pessoa fica como está e o aviso fecha-se em cada carga
  if (visto.fechado && !pagina.login) pagina.consentimento = await page.context().storageState().catch(() => null);
}

// O que o relatório diz
function limite(pagina) {
  const c = pagina.cookies; if (!c) return null;
  return c.fechado ? `cookies: aviso fechado com «${c.botao}» (${c.escolha}); do próprio aviso só se fizeram os testes do axe` : 'cookies: o aviso não se conseguiu fechar e pode tapar conteúdo';
}

module.exports = { tratar, limite };
