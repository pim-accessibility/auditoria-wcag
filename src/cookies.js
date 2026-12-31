'use strict';
// Aviso de cookies: cobre a página e impede de medir o que está por baixo. Analisa-se primeiro o próprio aviso e depois fecha-se,
// com a escolha que menos autoriza: rejeitar, só os necessários e, sem outra opção, aceitar. Nunca segue ligações nem envia formulários.
// Os elementos do aviso ficam com um localizador próprio (PREFIXO): depois de fechado, o mesmo XPath pode ser de um elemento da página.
const PREFIXO = 'aviso-de-cookies:';

// Corre em cada documento da página. Devolve o botão a usar (e deixa em window.__avisoCookies o que se sabe dele), ou null
const BUSCAR = () => {
  delete window.__avisoCookies;
  const limpo = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const vista = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); };
  const pai = (e) => e.parentElement || (e.getRootNode().host || null);
  const texto = (e) => { let s = ''; const ver = (n) => { for (const c of n.childNodes) { if (s.length > 6000) return; if (c.nodeType === 3) s += ` ${c.data}`; else if (c.nodeType === 1 && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(c.tagName)) { if (c.shadowRoot) ver(c.shadowRoot); ver(c); } } }; if (e.shadowRoot) ver(e.shadowRoot); ver(e); return s; };
  const TIPOS = [
    ['rejeitar', /^((nao|no),? (aceit|acept|concord|estoy de acuerdo|permit|obrigad|gracias|thanks)|rejeit|recus|rechaz|deneg|reject|declin|refus|deny|disagree|discord(o|ar)\b|do not (accept|agree|consent|allow)|i do not|tout refuser|(alle )?ablehnen)|^(continuar|seguir|continue) (sem|sin|without) (aceit|acept|accept|consent)/],
    ['necessarios', /(apenas|\bso\b|somente|solo|only|unicamente|exclusivamente).{0,25}(necessari|necesari|essencia|esencia|necessary|essential|obrigator|obligator|tecnic|funciona)|^(necessary|essential) (cookies )?only|^(strictly )?(necessary|essential) cookies only|^(aceit|acept|accept|allow|permit|us[ae]|utiliz|guard|continu|segu).{0,30}(necessari|necesari|essencia|esencia|necessary|essential|obrigator|obligator)/],
    ['aceitar', /^(aceit|acept|accept|allow (all|cookies)|permitir (tod|cookies)|concord|estoy de acuerdo|de acuerdo|(i )?agree|ok$|ok,|entend|entiend|got it|percebi|compreend|comprend|fechar|cerrar|close|dismiss|x$|×$)/]
  ];
  // «consentimento» sozinho não chega: há consentimentos informados e formulários de proteção de dados
  const TEMA = /cookie/, NOME = /cookie|onetrust|didomi|usercentrics|qc-cmp|quantcast|trustarc|(?:gdpr|consent)-?(?:banner|manager|modal|dialog|popup|notice)/i;
  const campos = (r) => [...r.querySelectorAll('*')].flatMap((e) => [e, ...(e.shadowRoot ? campos(e.shadowRoot) : [])]);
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
    // Só pode ter preferências (caixas e opções): um campo para preencher quer dizer que é outra coisa
    if ([...campos(aviso), ...(aviso.shadowRoot ? campos(aviso.shadowRoot) : [])].some((i) => ((i.matches('input') && !/^(checkbox|radio|button|submit|reset|hidden|image)$/.test(i.type)) || i.matches('textarea,select,[contenteditable=true]')) && vista(i))) continue;
    opcoes.push({ b, k, aviso, nome });
  }
  if (!opcoes.length) return null;
  opcoes.sort((x, y) => x.k - y.k); const o = opcoes[0];
  window.__avisoElemento = o.aviso;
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
      return { ...info, el: botao, f };
    } catch (e) { /* moldura que não responde ou já saiu */ }
  }
  return null;
}
const comPrazo = (p, ms) => { let t; return Promise.race([p, new Promise((ok) => { t = setTimeout(ok, ms, null); })]).finally(() => clearTimeout(t)); };

// Durante o clique, o browser não envia nenhum formulário: os botões que só guardam a escolha com JavaScript continuam a funcionar
const TRAVAR = () => { const P = HTMLFormElement.prototype, o = [P.submit, P.requestSubmit], h = (e) => e.preventDefault(); P.submit = P.requestSubmit = function () {}; addEventListener('submit', h, true); window.__destravar = () => { [P.submit, P.requestSubmit] = o; removeEventListener('submit', h, true); delete window.__destravar; }; };
const DESTRAVAR = () => { if (window.__destravar) window.__destravar(); };
// Fechado: o bloco saiu ou deixou de se ver, na moldura e na página
const ABERTO = () => { const e = window.__avisoElemento; if (!e || !e.isConnected || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
const aberto = async (a) => { try { if (a.f !== a.f.page().mainFrame() && !(await (await a.f.frameElement()).isVisible())) return false; return await comPrazo(a.f.evaluate(ABERTO), 5000) !== false; } catch (e) { return false; } }; // a moldura saiu com o aviso

async function analisar(page, xpath) {
  const ax = await require('./motores/axe').correrAxe(page, xpath), nodos = [...ax.violaciones, ...ax.incompletos, ...ax.correctos].flatMap((x) => x.nodos);
  // O contraste mede-se já: depois de fechado, o texto do aviso deixa de existir
  const C = require('./motores/contraste'), xs = [...new Set([...ax.violaciones, ...ax.incompletos].filter((x) => /^color-contrast/.test(x.id)).flatMap((x) => x.nodos).map((n) => n.xpath).filter(Boolean))], medidas = {};
  for (const x of xs.slice(0, 40)) { const m = await C.medirContraste(page, x).catch(() => null); if (m) medidas[PREFIXO + x] = m; }
  for (const n of nodos) if (n.xpath) n.xpath = PREFIXO + n.xpath;
  return { ...ax, medidas };
}

// «primeira»: a verificação de cada página. Só aí se analisa o aviso e se guarda a escolha, para as outras cargas já não o mostrarem.
// Devolve true se a página tiver de ser carregada de novo
async function tratar(page, pagina, { primeira = false } = {}) {
  if (pagina.html || pagina.manterCookies) return false;
  let a = await comPrazo(procurar(page).catch(() => null), 8000); if (!a) return false;
  const visto = { escolha: a.escolha, botao: a.botao, fechado: false, semAxe: null }, url = page.url().split('#')[0];
  if (primeira) {
    if (!a.xpath) visto.semAxe = 'não foi possível localizá-lo'; else try { pagina.axeAviso = await analisar(page, a.xpath); } catch (e) { visto.semAxe = String(e.message).split('\n')[0].slice(0, 120); }
  }
  // Há avisos com um segundo passo
  for (let i = 0; a && i < 3; i++) {
    await a.f.evaluate(TRAVAR).catch(() => {});
    try { await a.el.click({ timeout: 3000 }); } catch (e) { await a.el.evaluate((b) => b.click()).catch(() => {}); }
    await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
    for (let k = 0; k < 10 && !visto.fechado; k++) { await page.waitForTimeout(200); visto.fechado = !(await aberto(a)); }
    await a.f.evaluate(DESTRAVAR).catch(() => {});
    const outro = await comPrazo(procurar(page).catch(() => null), 8000); if (!outro && visto.fechado) break;
    if (outro) visto.fechado = false; a = outro;
  }
  const saiu = page.url().split('#')[0] !== url;
  if (!primeira) {
    if (!visto.fechado) pagina.avisoAberto = true;
    return saiu;
  }
  pagina.cookies = visto;
  // Com login não se guarda: a sessão da pessoa fica como está e o aviso fecha-se em cada carga
  if (visto.fechado && !pagina.login) pagina.consentimento = await page.context().storageState().catch(() => null);
  // Todas as cargas têm de mostrar a mesma página: a primeira repete-se já com a escolha feita
  return saiu || !!pagina.consentimento;
}

// O que o relatório diz
function limites(pagina) {
  const c = pagina.cookies, l = []; if (!c) return pagina.avisoAberto ? ['cookies: o aviso não se conseguiu fechar e pode tapar conteúdo'] : l;
  if (!c.fechado || pagina.avisoAberto) l.push('cookies: o aviso não se conseguiu fechar e pode tapar conteúdo');
  if (c.fechado) l.push(`cookies: aviso fechado com «${c.botao}» (${c.escolha})`);
  l.push(c.semAxe ? 'cookies: o próprio aviso não foi analisado' : 'cookies: do próprio aviso só se fizeram os testes automáticos do axe');
  return l;
}

module.exports = { tratar, limites, PREFIXO };
