'use strict';
// Interação: abre menus, percorre-os com Tab e escreve uma letra nos campos, para provar o que antes só se suspeitava.
// Nunca envia nada ao site: depois de a página carregar, nenhum pedido sai (nem de leitura), nenhuma moldura navega, os formulários e os WebSocket ficam mudos.
// Custo: o que a página só for buscar ao servidor depois de um clique não se vê, e isso fica declarado como limite.
// Não carrega em ligações com destino nem em controlos cujo nome sugira uma ação (apagar, sair, comprar, aceitar…).
const { assentar, curto } = require('../carregar');
const { tapado } = require('./teclado');

const MAX_MENUS = 8, MAX_VIZINHOS = 5, MAX_FOCO = 60, MAX_PAIRAR = 8, MAX_CAMPOS = 3, MAX_TABS = 8, ESPERA_ESCRITA = 1500;
const PERIGOSO = 'elimin|borrar|apagar|remov|delete|cancel|salir|sair|cerrar ses|terminar sess|logout|log out|sign out|comprar|pagar|buy|pay|acept|aceit|accept|rechaz|rejeit|reject|enviar|submit|send|guardar|gravar|save|confirm|public|descarg|descarreg|download|suscri|subscre|subscri|votar|vote|imprimir|print|añadir|anadir|adicionar|\\badd|reserv|quitar|anular|vaciar|limpiar|limpar|regist|encomend|\\border|seguir|follow|signout';

const PREPARAR = `window.__i = {
  sinais: { envio: 0 },
  // À vista: com caixa, dentro da largura da janela e sem um antepassado que a feche
  vista: (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.right <= 1 || r.left >= innerWidth - 1 || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const q = a.getBoundingClientRect(); if ((q.height < 2 || q.width < 2) && /hidden|clip/.test(getComputedStyle(a).overflow)) return false; } return true; },
  textos: () => [...document.querySelectorAll('body *')].slice(0, 5000).filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !/^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName) && window.__i.vista(e)),
  tapado: ${tapado.toString()}
};
addEventListener('submit', (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); window.__i.sinais.envio++; }, true);
for (const m of ['submit', 'requestSubmit']) HTMLFormElement.prototype[m] = function () { window.__i.sinais.envio++; };`;

// Canais que não passam pela interceção de pedidos: ficam sem efeito na página, nas molduras e nos workers já abertos
const CALAR = `(() => { const g = globalThis; if (g.WebSocket) { g.WebSocket.prototype.send = () => {}; g.WebSocket = class { constructor() { throw new DOMException('bloqueado', 'SecurityError'); } }; } for (const k of ['Worker', 'SharedWorker']) if (g[k]) g[k] = class { constructor() { throw new DOMException('bloqueado', 'SecurityError'); } }; for (const k of ['WebTransport', 'RTCPeerConnection', 'webkitRTCPeerConnection']) if (g[k]) try { g[k] = undefined; } catch (e) { /* só de leitura */ } })()`;
const sitio = (u) => { try { return new URL(u).hostname.split('.').slice(-2).join('.'); } catch (e) { return ''; } };
// Medição de audiências: bloqueia-se como o resto, mas não traz conteúdo que falte ver
const AUDIENCIAS = /(^|\.)(google-analytics|googletagmanager|doubleclick|googlesyndication|facebook|clarity|hotjar|matomo|newrelic|nr-data|sentry)\.[a-z.]+$/i;
const audiencia = (u) => { try { return AUDIENCIAS.test(new URL(u).hostname); } catch (e) { return false; } };

// Abre uma carga própria e protegida. «retidos» são os pedidos que a página tentou fazer e não saíram
async function protegida(abrir, pagina, viewport, util) {
  const k = await abrir(pagina, viewport), estado = { retidos: [], navegou: 0, envios: 0, pedidos: 0 }, casa = sitio(k.page.url());
  try {
    // No contexto, e não na página: só assim apanha também o primeiro pedido de uma janela nova
    await k.ctx.route(/^/, async (rota) => {
      const p = rota.request(), tipo = p.resourceType(), meu = sitio(p.url()) === casa;
      if (p.isNavigationRequest()) { let moldura = false; try { moldura = p.frame().parentFrame() !== null; } catch (e) { /* janela nova */ } if (moldura) estado.pedidos++; else estado.navegou++; return rota.abort('aborted').catch(() => {}); }
      // Sem resposta até ao fim: o que acontecer entretanto é obra da página, não de um erro nosso
      estado.retidos.push(rota);
      if (meu && !/^(GET|HEAD|OPTIONS)$/.test(p.method()) && tipo !== 'ping') estado.envios++;
      if (/^(fetch|xhr|script|eventsource)$/.test(tipo) && !audiencia(p.url())) estado.pedidos++; // conteúdo que ficou por ver, seja de que domínio for
      return undefined;
    });
    k.ctx.on('page', (p) => { if (p !== k.page) { estado.navegou++; p.close().catch(() => {}); } });
    k.page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await k.ctx.addInitScript(CALAR);
    await k.page.evaluate(CALAR);
    await Promise.all([...k.page.frames().slice(1), ...k.page.workers()].map((f) => Promise.race([f.evaluate(CALAR).catch(() => {}), new Promise((ok) => { setTimeout(ok, 2000); })])));
    await k.page.evaluate(util); await k.page.evaluate(PREPARAR);
  } catch (e) { await k.ctx.close().catch(() => {}); throw e; }
  // Fechar o contexto larga os pedidos retidos. Abortá-los um a um faria a página repeti-los sem fim
  const fechar = () => k.ctx.close().catch(() => {});
  return { ...k, estado, fechar };
}

// ---------- Estrutura: mecanismo para saltar blocos, títulos só visuais e campos sem etiqueta à vista
const ESTRUTURA = () => {
  const u = window.__u, v = window.__i.vista, el = u.el, curto = (e) => e.textContent.replace(/\s+/g, ' ').trim();
  const focaveis = [...document.querySelectorAll(u.foco)].filter((e) => !e.disabled && e.tabIndex >= 0 && e.checkVisibility({ visibilityProperty: true }));
  const destino = (a) => { let id = a.hash.slice(1); try { id = decodeURIComponent(id); } catch (e) { /* fica como está */ } return id && id !== 'top' ? document.getElementById(id) || document.getElementsByName(id)[0] : null; };
  const salto = focaveis.slice(0, 5).some((a) => a.matches('a[href^="#"]') && destino(a));
  const titulos = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].filter((e) => curto(e) && e.checkVisibility({ visibilityProperty: true }) && !e.closest('nav,[role=navigation]'));
  const principal = !!document.querySelector('main,[role=main]');
  // Tamanho de letra mais usado na página, pesado pelo número de caracteres
  const tam = new Map(), textos = window.__i.textos(); for (const e of textos) { const f = Math.round(parseFloat(getComputedStyle(e).fontSize)); tam.set(f, (tam.get(f) || 0) + curto(e).length); }
  const normal = [...tam].sort((a, b) => b[1] - a[1])[0]; const base = normal ? normal[0] : 16;
  const visuais = titulos.length ? [] : textos.filter((e) => { const t = curto(e), f = parseFloat(getComputedStyle(e).fontSize); return f >= base * 1.4 && f >= 18 && t.length > 2 && t.length <= 120 && /\p{L}{3}/u.test(t) && !e.closest('a,button,nav,header,footer,table,label,select,[role=button],[role=dialog]'); });
  // Texto à vista encostado ao campo: à esquerda, por cima ou, num campo de pesquisa, o botão ao lado
  const campos = [...document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),select,textarea')].filter((e) => v(e) && !e.disabled);
  const perto = (c) => { const r = c.getBoundingClientRect(); return textos.some((e) => { if (e.contains(c) || c.contains(e)) return false; const g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect(); const linha = q.top < r.bottom && q.bottom > r.top, coluna = q.left < r.right && q.right > r.left; return (linha && r.left - q.right >= -2 && r.left - q.right < 60) || (coluna && r.top - q.bottom >= -4 && r.top - q.bottom < 24) || (linha && (/^(checkbox|radio)$/.test(c.type) || e.closest('button')) && q.left - r.right >= -2 && q.left - r.right < 60); }); };
  const semEtiqueta = campos.filter((c) => !(c.labels && [...c.labels].some((l) => curto(l) && v(l))) && !(c.getAttribute('aria-labelledby') || '').split(/\s+/).some((i) => i && document.getElementById(i) && v(document.getElementById(i))) && !perto(c))
    .map((c) => ({ ...el(c), dica: c.placeholder || (c.tagName === 'SELECT' && c.selectedOptions[0] ? c.selectedOptions[0].textContent.trim() : '') }));
  return { salto, principal, titulos: titulos.length, focaveis: focaveis.length, base, visuais: visuais.slice(0, 25).map((e) => ({ ...el(e), px: Math.round(parseFloat(getComputedStyle(e).fontSize)) })), campos: campos.length, semEtiqueta };
};

async function estrutura(page, { r, res, decidir, ej }) {
  const x = await page.evaluate(ESTRUTURA), formas = [x.salto, x.principal, x.titulos > 0], n = formas.filter(Boolean).length, aplica = x.focaveis >= 8;
  if (!n && aplica) res.push(r('saltar-bloques', { veredicto: 'revisar', probable: true, mensaje: 'La página no tiene enlace para saltar al contenido, región principal (main) ni encabezados.', elemento: { xpath: '/html[1]', html: '<html>' } }));
  ej('saltar-bloques', !aplica ? 'inapplicable' : n ? 'passed' : 'warning', { enlace: x.salto, main: x.principal, encabezados: x.titulos });
  decidir('titulo-visual', x.visuais.map((i) => ({ ...i, probable: true })), (i) => `La página no tiene ningún encabezado y este texto se ve como un título: ${i.px} px, frente a ${x.base} px del texto normal.`, true, { encabezados: x.titulos });
  decidir('campo-sin-etiqueta', x.semEtiqueta.map((i) => ({ ...i, probable: !i.dica })), (i) => `No hay ninguna etiqueta visible junto al campo.${i.dica ? ` Solo se ve «${i.dica.slice(0, 60)}» dentro del campo, que desaparece o cambia al rellenarlo.` : ''}`, x.campos > 0, { campos: x.campos });
}

// Prepara um controlo, observa a página sem lhe tocar durante «espera» e só depois clica
async function clicar(page, xpath, espera, antesDeClicar = () => {}) {
  const p = await page.evaluate((x) => { const e = window.__loc(x); if (!e) return null; if (document.activeElement) document.activeElement.blur(); e.scrollIntoView({ block: 'center', behavior: 'instant' }); window.__i.antes = new Set(window.__i.textos()); const b = e.getBoundingClientRect(), c = { x: b.left + b.width / 2, y: b.top + b.height / 2 }, t = document.elementFromPoint(c.x, c.y); return { ...c, livre: !!t && (t === e || e.contains(t)) }; }, xpath);
  if (!p) return null;
  await page.waitForTimeout(espera);
  const sozinha = await page.evaluate(() => { const n = window.__i.textos().some((e) => !window.__i.antes.has(e)); window.__i.antes = new Set(window.__i.textos()); return n; });
  antesDeClicar();
  if (p.livre) await page.mouse.click(p.x, p.y); else await page.evaluate((x) => window.__loc(x).click(), xpath);
  await assentar(page, 700);
  // O que passou a ver-se e o bloco comum que o contém
  const aberto = await page.evaluate(() => {
    const n = window.__i.textos().filter((e) => !window.__i.antes.has(e)); if (!n.length) return null;
    let c = n[0]; while (c && !n.every((e) => c.contains(e))) c = c.parentElement; window.__i.painel = c && c !== document.body && c !== document.documentElement ? c : null;
    return { n: n.length, textos: n.slice(0, 3).map((e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)), painel: !!window.__i.painel };
  });
  return { sozinha, aberto };
}

// Outro acesso ao que um menu mostrou: as mesmas ligações noutro sítio, elementos que se podem focar e controlos próximos
const PERTO = ({ x, nombre, PERIGOSO, MAX, MAX_FOCO, pairar }) => {
  const e = window.__loc(x), q = window.__i.painel, u = window.__u, perigo = new RegExp(PERIGOSO, 'i'), fora = (c) => !(q && q.contains(c)) && (pairar || !e.contains(c)) && window.__i.vista(c) && c.tabIndex >= 0 && !c.disabled;
  const nome = (c) => u.nombre(c).replace(/\s+/g, ' ').trim().toLowerCase(), abre = 'button,[role=button],summary,[aria-expanded],[aria-haspopup],a[href^="#"],a[href^="javascript:"]';
  // O mesmo destino pode ter dois endereços («/pagina» e «/node/12»): conta o endereço ou o nome
  // «#» não leva a lado nenhum, e um nome como «Ver mais» não identifica o destino: nenhum dos dois prova que é a mesma ligação
  const leva = (c) => !/^\s*(#|javascript:|$)/i.test(c.getAttribute('href')), proprio = (n) => n && !/^((ver|leer|ler|saber|read|see|learn|view)( m[aá]is| more| all| todos?| todas?)?|aqu[ií]|clique aqui|click here|here|m[aá]is|more|entrar|abrir|\W+)$/i.test(n);
  const l = q ? [...q.querySelectorAll('a[href]')].filter(window.__i.vista) : [], de = [...document.querySelectorAll('a[href]')].filter((c) => fora(c) && leva(c)), la = new Set(de.map((c) => c.href)), ln = new Set(de.map(nome).filter(proprio));
  if (l.length > 0 && l.every((c) => leva(c) && (la.has(c.href) || ln.has(nome(c))))) return { enlaces: true, controlos: [], foco: [], dentro: [], nome: false, porProvar: 0 };
  // Do mais próximo para o mais afastado, e depois os que têm o mesmo nome em qualquer sítio
  const c = new Set(), f = new Set(); let zona = e;
  for (let i = 0; i < 3 && zona.parentElement && zona.parentElement !== document.body; i++) {
    const filhos = [...zona.parentElement.children], aqui = filhos.indexOf(zona), longe = (n) => Math.abs(filhos.findIndex((x) => x.contains(n)) - aqui), porOrdem = (s) => [...zona.querySelectorAll(s)].map((n) => [longe(n), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    zona = zona.parentElement; porOrdem(abre).forEach((n) => c.add(n)); porOrdem(u.foco).forEach((n) => f.add(n));
  }
  const iguais = nombre ? [...document.querySelectorAll(u.foco)].filter((n) => nome(n) === nombre.replace(/\s+/g, ' ').trim().toLowerCase()) : [];
  iguais.filter((n) => n.matches(abre)).forEach((n) => c.add(n));
  const serve = [...c].filter((n) => fora(n) && !(n.tagName === 'BUTTON' && n.form && n.type !== 'button')), bons = serve.filter((n) => !perigo.test(`${u.nombre(n)} ${n.id} ${n.getAttribute('name') || ''}`));
  // Muitos menus abrem só por o foco lá chegar (:focus-within), mesmo numa ligação normal: aí só se foca, nunca se carrega
  const focaveis = [...f].filter(fora);
  return { enlaces: false, dentro: l.slice(0, 3).map((n) => window.__xp(n)), foco: focaveis.slice(0, MAX_FOCO).map((n) => window.__xp(n)), controlos: bons.slice(0, MAX).map((n) => window.__xp(n)), nome: iguais.some((n) => fora(n) && !n.matches(abre)), porProvar: serve.length - Math.min(bons.length, MAX) + (pairar ? 0 : Math.max(0, focaveis.length - MAX_FOCO)) };
};

// ---------- Submenus que se abrem ao passar o rato
// Candidatos: o elemento à vista que, por uma regra :hover, por um evento do rato ou (se a folha de estilo for de outro domínio e não se puder ler) por ser um item de lista, pode mostrar ligações escondidas
const DE_PAIRAR = (ouvem) => {
  const v = window.__i.vista, u = window.__u, regras = []; let fechadas = 0, letras = 0;
  // Uma folha de tipos de letra não abre menus. O CSS aninhado («&:hover > ul») lê-se com o seletor do pai
  const fechada = (u2) => { if (/(^|\.)(fonts?|typekit|fontawesome)\b|\/fonts?\b|font-?awesome/i.test(u2 || '')) letras++; else fechadas++; }, partir = (s) => s.split(/,(?![^(]*\))/).map((x) => x.trim());
  const andar = (l, pais = null) => { for (const r of l) { if (r.media && !matchMedia(r.media.mediaText).matches) continue; if (r.styleSheet !== undefined) { let d = null; try { d = r.styleSheet && r.styleSheet.cssRules; } catch (e) { /* de outro domínio */ } if (d) andar(d); else fechada(r.href); continue; } const meus = r.selectorText ? partir(r.selectorText).flatMap((s) => (pais ? pais.map((p) => (s.includes('&') ? s.replace(/&/g, () => p) : `${p} ${s}`)) : [s])).slice(0, 50) : pais; if (r.selectorText) for (const s of meus.filter((x) => x.includes(':hover'))) { const i = s.lastIndexOf(':hover'); if (/[\s>+~]/.test(s.slice(i + 6).trim() ? s.slice(i + 6) : '')) regras.push([s.slice(0, i).replace(/:hover/g, '').trim() || '*', s.replace(/:hover/g, '').trim()]); } if (r.cssRules) andar(r.cssRules, meus); } };
  for (const f of [...document.styleSheets, ...(document.adoptedStyleSheets || [])]) { if (f.disabled) continue; let d = null; try { d = f.cssRules; } catch (e) { fechada(f.href); } if (d) andar(d); }
  const boas = regras.filter(([a, b]) => { try { document.querySelector(a); document.querySelector(b); return true; } catch (e) { return false; } });
  const rato = new Set(ouvem.map((x) => window.__loc(x)).filter(Boolean)), out = new Map(); let soltas = 0;
  for (const h of [...document.querySelectorAll('a[href],button')].filter((e) => !v(e) && !e.disabled && !e.closest('[inert]')).slice(0, 400)) {
    let t = null;
    for (const [a, b] of boas) { const p = h.closest(b); if (!p) continue; t = p.closest(a); if (t === p && !v(t)) t = null; if (!t && p.parentElement) t = [...p.parentElement.children].find((e) => e !== p && e.matches(a)) || null; if (t && v(t)) break; t = null; }
    for (let e = h.parentElement; !t && e && e !== document.body; e = e.parentElement) { if (v(e) && (rato.has(e) || (fechadas && e.tagName === 'LI'))) t = e; else if (e.previousElementSibling && rato.has(e.previousElementSibling) && v(e.previousElementSibling)) t = e.previousElementSibling; }
    if (!t || t === document.body || t === document.documentElement) { soltas++; continue; }
    const r = t.getBoundingClientRect(); if (r.width * r.height > innerWidth * innerHeight * 0.6) continue;
    if (!out.has(t)) out.set(t, []); out.get(t).push(window.__xp(h));
  }
  // O nome é o do que se vê, sem o submenu escondido
  // Componentes com shadow DOM que se veem e têm ligações ou botões: aí dentro não se procuram menus
  const sombra = [...document.querySelectorAll('*')].filter((e) => e.shadowRoot && v(e) && e.shadowRoot.querySelector('a[href],button')).length;
  return { fechadas: soltas ? fechadas : 0, sombra, l: [...out].map(([e, l]) => { const d = [e, ...e.querySelectorAll('*')].find((x) => v(x) && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) || e, a = [e, ...e.querySelectorAll('a[href]')].find((x) => x.matches('a[href]') && v(x) && !/^\s*(#|javascript:|$)/i.test(x.getAttribute('href'))); return { ...u.el(e), onde: window.__xp(d), nombre: d.textContent.replace(/\s+/g, ' ').trim().slice(0, 60), escondidos: l.slice(0, 200), destino: !!a }; }) };
};
// Passa o rato por cima e diz que textos apareceram. Só conta se também passaram a ver-se ligações que estavam escondidas
// Se nada abriu porque outra coisa tapa o elemento (um aviso de cookies, por exemplo), devolve { tapado: true }
async function pairar(page, a, espera) {
  await page.mouse.move(1, 1); await assentar(page, 300);
  const p = await page.evaluate((x) => { const e = window.__loc(x); if (!e) return null; if (document.activeElement) document.activeElement.blur(); e.scrollIntoView({ block: 'center', behavior: 'instant' }); return true; }, a.onde);
  if (!p) return null;
  await page.waitForTimeout(espera);
  const c = await page.evaluate((x) => { const b = window.__loc(x).getBoundingClientRect(); window.__i.antes = new Set(window.__i.textos()); return { x: b.left + Math.min(b.width / 2, 60), y: b.top + b.height / 2 }; }, a.onde);
  const tapado = await page.evaluate(({ c: q, x }) => { const t = document.elementFromPoint(q.x, q.y), e = window.__loc(x); return !t || !e || !(e.contains(t) || t.contains(e)); }, { c, x: a.xpath });
  await page.mouse.move(c.x, c.y, { steps: 3 }); await assentar(page, 600);
  const v = await page.evaluate((l) => {
    if (!l.some((x) => { const e = window.__loc(x); return e && window.__i.vista(e); })) return null;
    const n = window.__i.textos().filter((e) => !window.__i.antes.has(e)); if (!n.length) return null;
    let q = n[0]; while (q && !n.every((e) => q.contains(e))) q = q.parentElement; window.__i.painel = q && q !== document.body && q !== document.documentElement ? q : null;
    return { n: n.length, textos: n.slice(0, 3).map((e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)) };
  }, a.escondidos);
  return v || (tapado ? { tapado: true } : null);
}

const OCULTO = 'Los enlaces del menú reciben el foco con Tab, pero sin verse: falta ver si alguien puede usarlos así.';

// ---------- Menus: o que abre com um clique tem de abrir com o teclado, e o foco não pode ficar por trás
async function menus({ abrir, pagina, viewport, util, oyentes, renovar }, { r, res, ej, limites }) {
  let k = await protegida(abrir, pagina, viewport, util);
  const provados = { clique: 0, abertos: 0, soRato: 0, detras: 0, porVer: 0 };
  try {
    const o = await oyentes(k.ctx, k.page), rato = o.nodos.filter((n) => !n.teclado && !n.grande && n.tipos.includes('click')).map((n) => n.xpath);
    const { alvos, evitados } = await k.page.evaluate(({ rato, PERIGOSO }) => {
      const u = window.__u, perigo = new RegExp(PERIGOSO, 'i'), l = [...rato.map((x) => [window.__loc(x), false]), ...[...document.querySelectorAll('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded],[data-toggle=dropdown],[data-toggle=collapse],[data-bs-toggle=dropdown],[data-bs-toggle=collapse]')].map((e) => [e, true])];
      const seguro = ([e]) => !perigo.test(`${u.nombre(e)} ${e.id} ${e.getAttribute('name') || ''}`) && !(e.tagName === 'BUTTON' ? e.form && e.type !== 'button' : /^(submit|image|reset)$/.test(e.type || '')), serve = l.filter(([e]) => e && window.__i.vista(e) && !e.disabled && !(e.matches('a[href]') && !/^(#|javascript:)/i.test(e.getAttribute('href')))), bons = serve.filter(seguro);
      return { evitados: new Set(serve.filter((x) => !seguro(x)).map(([e]) => e)).size, alvos: bons.filter(([e], i) => !bons.some(([a], j) => (a === e && j < i) || (a !== e && a.contains(e)))).map(([e, teclado]) => ({ ...u.el(e), nombre: u.nombre(e).slice(0, 60), rotulo: u.nombre(e).replace(/^.*?Created with [A-Z]\w+\.?\s*(?=\S)/, '').slice(0, 60), teclado })) };
    }, { rato, PERIGOSO });
    if (alvos.length > MAX_MENUS) limites.push(`menus: só se abriram os primeiros ${MAX_MENUS} de ${alvos.length} controlos`);
    if (evitados) limites.push(`menus: ${evitados} ${evitados === 1 ? 'controlo não foi aberto' : 'controlos não foram abertos'} por precaução`);
    let sujo = false, semResposta = 0;
    // Foca cada elemento, um a um, e vê se isso basta para mostrar os textos do menu. Vários menus na mesma carga
    // «oculto»: uma ligação de dentro do menu fechado recebe o foco sem se ver. O teclado chega lá; o que falha é ver onde está
    const comFoco = async (menus) => {
      const z = await protegida(abrir, pagina, viewport, util), out = [];
      try {
        for (const { l, textos, dentro = [] } of menus) {
          renovar(); let abre = false, oculto = false;
          await z.page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await assentar(z.page, 200);
          await z.page.evaluate(() => { window.__i.antes = new Set(window.__i.textos()); });
          for (const x of l) {
            const foi = await z.page.evaluate((y) => { const e = window.__loc(y); if (!e) return false; e.focus({ preventScroll: true }); return document.activeElement === e && { tab: e.tabIndex >= 0 }; }, x); if (!foi) continue;
            await assentar(z.page, 600);
            if (await z.page.evaluate((t) => { const n = new Set(window.__i.textos().filter((e) => !window.__i.antes.has(e)).map((e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40))); return t.every((q) => n.has(q)); }, textos)) { abre = true; break; }
            if (foi.tab && dentro.includes(x)) oculto = true;
          }
          out.push(abre || (oculto && 'oculto'));
        }
        return out;
      } catch (e) { return menus.map((m, i) => (i < out.length ? out[i] : null)); } finally { await z.fechar(); }
    };
    // Textos que cada controlo mostra ao ser usado com o teclado, numa carga própria (null: não se conseguiu experimentar)
    const provas = new Map(), comTeclado = async (x) => {
      if (provas.has(x)) return provas.get(x);
      let l = null; const z = await protegida(abrir, pagina, viewport, util);
      try {
        const pronto = await z.page.evaluate((y) => { const e = window.__loc(y); if (!e) return false; e.scrollIntoView({ block: 'center', behavior: 'instant' }); window.__i.antes = new Set(window.__i.textos()); e.focus(); return document.activeElement === e; }, x);
        for (const tecla of pronto ? ['Enter', 'Space'] : []) {
          await z.page.keyboard.press(tecla); await assentar(z.page, 700);
          l = await z.page.evaluate(() => window.__i.textos().filter((e) => !window.__i.antes.has(e)).map((e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)));
          if (l.length) break;
        }
      } catch (e) { l = null; } finally { await z.fechar(); }
      provas.set(x, l); return l;
    };
    // Submenus que se abrem ao passar o rato: abrem também com o teclado? Devolve true se algum ficou por experimentar
    const submenus = async () => {
      const abertos = []; renovar();
      // Na carga que já está aberta e onde ainda não se tocou em nada: uma página sem submenus não custa mais uma carga
      const ouve = o.nodos.filter((x) => !x.grande && x.tipos.some((t) => /^(mouseover|mouseenter|pointerover|pointerenter)$/.test(t))).map((x) => x.xpath);
      const { l, fechadas, sombra } = await k.page.evaluate(DE_PAIRAR, ouve), total = l.length; if (total) sujo = true; let tapados = 0;
      if (fechadas) limites.push(`menus: ${fechadas} ${fechadas === 1 ? 'folha de estilo' : 'folhas de estilo'} de outro domínio não se ${fechadas === 1 ? 'pôde' : 'puderam'} ler; pode haver submenus por experimentar`);
      if (sombra) limites.push(`menus: ${sombra} ${sombra === 1 ? 'componente' : 'componentes'} com shadow DOM, onde não se procuraram menus`);
      for (const a of l.slice(0, MAX_PAIRAR)) {
        renovar(); const pedidos = k.estado.pedidos + k.estado.envios, v = await pairar(k.page, a, 200);
        if (k.estado.pedidos + k.estado.envios > pedidos) semResposta++;
        if (!v || v.tapado) { if (v) tapados++; continue; }
        abertos.push({ ...a, ...v, perto: await k.page.evaluate(PERTO, { x: a.xpath, nombre: a.nombre, PERIGOSO, MAX: MAX_VIZINHOS, MAX_FOCO: 20, pairar: true }) });
      }
      if (total > MAX_PAIRAR) limites.push(`menus: só se passou o rato por ${MAX_PAIRAR} de ${total} elementos com submenu`);
      if (tapados) limites.push(`menus: ${tapados} ${tapados === 1 ? 'elemento com submenu estava tapado' : 'elementos com submenu estavam tapados'} por outro conteúdo e não se ${tapados === 1 ? 'experimentou' : 'experimentaram'} com o rato`);
      const falta2 = total > MAX_PAIRAR || tapados > 0 || fechadas > 0 || sombra > 0;
      provados.abertos += abertos.length; if (!abertos.length) return falta2;
      // As próprias ligações do submenu, se receberem o foco, podem abri-lo
      const f = await comFoco(abertos.map((a) => ({ l: [...new Set([...a.perto.foco, ...a.escondidos.slice(0, 3)])], dentro: a.escondidos.slice(0, 3), textos: a.textos }))), duvida = [];
      for (const [i, a] of abertos.entries()) {
        if (f[i] === true) continue; if (f[i] === null) a.perto.porProvar++;
        let abre = false; if (!a.perto.enlaces) for (const x of a.perto.controlos) { renovar(); const t = await comTeclado(x); if (t === null) a.perto.porProvar++; else if (a.textos.every((n) => t.includes(n))) { abre = true; break; } }
        if (!abre) duvida.push({ ...a, acceso: a.perto.enlaces ? 'enlaces' : f[i] === 'oculto' ? 'oculto' : a.destino ? 'pagina' : a.perto.nome ? 'nombre' : a.perto.porProvar ? 'sin-probar' : null });
      }
      // Só é falha se voltar a abrir noutra carga, com outro tempo de espera
      if (duvida.some((a) => !a.acceso)) { const y = await protegida(abrir, pagina, viewport, util); try { for (const a of duvida.filter((d) => !d.acceso)) { renovar(); const w = await pairar(y.page, a, 1500); a.provado = !!w && !w.tapado && w.textos.join('|') === a.textos.join('|'); } } finally { await y.fechar(); } }
      const falta = {
        oculto: OCULTO, enlaces: 'Los mismos enlaces están en otra parte de la página y reciben el foco: falta ver si sirven.', pagina: 'El enlace del propio menú lleva a otra página, que puede tener el mismo contenido: no se abrió.',
        nombre: 'Hay un enlace con el mismo nombre en otra parte de la página, pero no se sabe si da el mismo contenido.', 'sin-probar': 'Hay otros controles cerca que no se probaron con el teclado.'
      };
      for (const a of duvida) {
        if (a.provado) provados.soRato++; else provados.porVer++;
        const um = a.n === 1, vi = `Al pasar el ratón ${um ? 'se muestra 1 texto nuevo' : `se muestran ${a.n} textos nuevos`} («${a.textos.join('», «')}»), pero el teclado no ${um ? 'lo' : 'los'} muestra`;
        res.push(r('menu-raton', { veredicto: a.provado ? 'fallo' : 'revisar', probable: !!a.provado || /^(pagina|nombre|sin-probar)$/.test(a.acceso || ''), nomesComparados: true, ...(a.acceso ? { acceso: a.acceso } : {}), mensaje: a.provado ? `${vi}. Ni los controles cercanos lo abren con el teclado, ni hay otros enlaces iguales, por dirección o por nombre, a los que se llegue con Tab.` : a.acceso ? `${vi}. ${falta[a.acceso]}` : `${vi}. La página cambia sola o no siempre responde igual, así que hay que comprobar si lo abre el ratón.`, elemento: { xpath: a.xpath, html: a.html } }));
      }
      return falta2;
    };
    const passou = await submenus();
    for (const a of alvos.slice(0, MAX_MENUS)) {
      renovar();
      if (sujo) { await k.fechar(); k = await protegida(abrir, pagina, viewport, util); sujo = false; }
      const { page } = k;
      let pedidos = 0; const v = await clicar(page, a.xpath, 800, () => { pedidos = k.estado.pedidos + k.estado.envios; });
      if (!v) continue;
      sujo = true; provados.clique++;
      // Pedidos bloqueados depois do clique: abra ou não alguma coisa, pode faltar conteúdo
      if (k.estado.pedidos + k.estado.envios > pedidos) semResposta++;
      const { sozinha, aberto } = v; if (!aberto) continue;
      provados.abertos++;
      if (!a.teclado) {
        // Outro acesso por teclado ao mesmo conteúdo: as mesmas ligações noutro sítio, ou um controlo que abra o mesmo. Um controlo ali ao lado não chega: experimenta-se
        const perto = await page.evaluate(PERTO, { x: a.xpath, nombre: a.nombre, PERIGOSO, MAX: MAX_VIZINHOS, MAX_FOCO });
        let acceso = perto.enlaces ? 'enlaces' : null, oculto = false;
        if (!sozinha && !acceso && perto.foco.length + perto.dentro.length) { renovar(); const [f] = await comFoco([{ l: [...perto.foco, ...perto.dentro], dentro: perto.dentro, textos: aberto.textos }]); if (f === null) perto.porProvar++; else if (f === 'oculto') oculto = true; else if (f) acceso = 'control'; }
        for (const x of sozinha || acceso ? [] : perto.controlos) { renovar(); const t = await comTeclado(x); if (t === null) perto.porProvar++; else if (aberto.textos.every((n) => t.includes(n))) { acceso = 'control'; break; } }
        if (!acceso) acceso = oculto ? 'oculto' : perto.nome ? 'nombre' : perto.porProvar ? 'sin-probar' : null;
        const serve = acceso === 'enlaces' || acceso === 'control';
        // Segunda carga, com outro tempo de espera: um carrossel lento pode ter mudado por acaso logo a seguir ao primeiro clique
        const repete = async () => { const z = await protegida(abrir, pagina, viewport, util); try { const w = await clicar(z.page, a.xpath, 2600); return !!w && !w.sozinha && !!w.aberto && w.aberto.textos.join('|') === aberto.textos.join('|'); } finally { await z.fechar(); } };
        const provado = !sozinha && !acceso && (await repete()); if (provado) provados.soRato++; else provados.porVer++;
        const vi = `Un clic muestra ${aberto.n === 1 ? '1 texto nuevo' : `${aberto.n} textos nuevos`} («${aberto.textos.join('», «')}»), pero el control no recibe el foco`;
        const falta = {
          oculto: OCULTO, enlaces: 'Los mismos enlaces están en otra parte de la página y reciben el foco: falta ver si sirven.', control: 'Otro control abre lo mismo con el teclado: falta ver si se encuentra y se entiende.', nombre: 'Hay un enlace con el mismo nombre en otra parte de la página, pero no se sabe si da el mismo contenido.', 'sin-probar': 'Hay otros controles cerca que no se probaron con el teclado.'
        };
        res.push(r('menu-raton', { veredicto: provado ? 'fallo' : 'revisar', probable: provado || (!sozinha && !!acceso && !serve && acceso !== 'oculto'), nomesComparados: true, ...(acceso ? { acceso } : {}), mensaje: provado ? `${vi}. Ni los controles cercanos lo abren con el teclado, ni hay otros enlaces iguales, por dirección o por nombre, a los que se llegue con Tab.` : sozinha || !acceso ? `${vi}. La página cambia sola o no siempre responde igual, así que hay que comprobar si lo abre el clic.` : `${vi}. ${falta[acceso]}`, elemento: { xpath: a.xpath, html: a.html } }));
      }
      if (!aberto.painel) continue;
      let tapados = 0, paragens = 0, dentro = 0, ultimo = null;
      for (let i = 0; i < MAX_TABS; i++) {
        await page.keyboard.press('Tab'); await assentar(page, 80);
        const f = await page.evaluate(() => { const e = document.activeElement, q = window.__i.painel; if (!e || e === document.body) return null; if (!q.isConnected || !window.__i.vista(q)) return { fechado: true }; if (q.contains(e)) return { dentro: true }; const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { detras: !!window.__i.tapado(e) && !!t && q.contains(t), ...window.__u.el(e) }; });
        if (!f) continue; if (f.fechado) break; paragens++;
        if (f.dentro) dentro++; else if (f.detras) { tapados++; ultimo = f; }
      }
      // Com Esc o elemento volta a ver-se? Então o critério admite-o
      if (tapados >= 2) {
        await page.keyboard.press('Escape'); await assentar(page, 400);
        const ainda = await page.evaluate((x) => { const e = window.__loc(x); return !!e && !!window.__i.tapado(e); }, ultimo.xpath);
        if (ainda) { provados.detras++; res.push(r('menu-foco-detras', { veredicto: 'revisar', probable: true, mensaje: `Con «${a.rotulo || 'este control'}» abierto, el foco pasa por detrás del panel en ${tapados} de ${paragens} pulsaciones de Tab${dentro ? '' : ' y nunca entra en él'}. Con Esc no se cierra.`, elemento: { xpath: a.xpath, html: a.html } })); }
      }
    }
    const n = { ...provados, truncado: alvos.length > MAX_MENUS || evitados > 0 || semResposta > 0 };
    if (semResposta) limites.push(`menus: ${semResposta} ${semResposta === 1 ? 'controlo pediu' : 'controlos pediram'} conteúdo ao servidor; o pedido foi bloqueado e esse conteúdo não foi visto`);
    ej('menu-raton', provados.soRato ? 'failed' : provados.porVer || n.truncado || passou ? 'warning' : provados.abertos ? 'passed' : 'inapplicable', n);
    ej('menu-foco-detras', provados.detras || n.truncado ? 'warning' : provados.abertos ? 'passed' : 'inapplicable', n);
  } finally { await k.fechar(); }
}

// ---------- Escrever uma letra num campo não pode mudar o foco, enviar nem trocar de página
async function escrever({ abrir, pagina, viewport, util, renovar }, { r, res, ej, limites }) {
  let k = await protegida(abrir, pagina, viewport, util), porVer = 0, leu = 0, provados = 0;
  try {
    const campos = await k.page.evaluate(() => [...document.querySelectorAll('input:not([type]),input[type=text],input[type=search],textarea')].filter((e) => window.__i.vista(e) && !e.disabled && !e.readOnly && !(e.form && e.form.querySelector('input[type=password]'))).map(window.__u.el));
    if (campos.length > MAX_CAMPOS) limites.push(`escrita: só se escreveu nos primeiros ${MAX_CAMPOS} de ${campos.length} campos`);
    for (const [i, c] of campos.slice(0, MAX_CAMPOS).entries()) {
      renovar(); if (i) { await k.fechar(); k = await protegida(abrir, pagina, viewport, util); }
      const { page, estado } = k;
      const pronto = await page.evaluate((x) => { const e = window.__loc(x); if (!e) return false; e.focus(); return document.activeElement === e; }, c.xpath); if (!pronto) continue;
      provados++; const antes = { p: estado.envios, l: estado.pedidos, n: estado.navegou };
      await page.keyboard.type('a');
      let s = null;
      for (const t0 = Date.now(); Date.now() - t0 < ESPERA_ESCRITA;) {
        await page.waitForTimeout(100);
        s = await page.evaluate((x) => { const e = window.__loc(x), a = document.activeElement; return { perdeu: a !== e, onde: !a || a === document.body ? '' : window.__u.nombre(a).slice(0, 40) || a.tagName.toLowerCase(), envio: window.__i.sinais.envio }; }, c.xpath);
        if (s.perdeu || estado.navegou > antes.n) break;
      }
      const pediu = s.envio > 0 || estado.envios > antes.p, navega = estado.navegou > antes.n;
      if (s.perdeu || navega) { porVer++; res.push(r('escribir-cambia', { veredicto: 'revisar', probable: true, mensaje: `Al escribir una sola letra, sin pulsar Intro, ${navega ? 'la página intenta cambiar de dirección' : `el campo pierde el foco${s.onde ? `, que pasa a «${s.onde}»` : ''}`}${pediu ? ' y se inicia un envío automático' : ''}. (Se bloqueó.) Solo se admite si la página lo avisa antes.`, elemento: c })); }
      else if (pediu) { porVer++; res.push(r('escribir-cambia', { veredicto: 'revisar', mensaje: 'Al escribir una letra, la página inicia un envío automático. Se bloqueó: comprobar si al recibir la respuesta se pierde el foco o cambia el contenido sin aviso.', elemento: c })); }
      if (estado.pedidos > antes.l) leu++;
    }
    if (leu) limites.push('escrita: ao escrever, a página pediu dados ao servidor; o pedido foi bloqueado e não se viu o que faria com a resposta');
    const truncado = campos.length > MAX_CAMPOS || leu > 0 || (campos.length > 0 && !provados); ej('escribir-cambia', porVer || truncado ? 'warning' : provados ? 'passed' : 'inapplicable', { provados, truncado });
  } finally { await k.fechar(); }
}

// ---------- Atalhos de uma só tecla (2.1.4): só fica por validar se carregar nas teclas fizer mesmo alguma coisa
async function atalhos({ abrir, pagina, viewport, util, oyentes }, { r, res, ej, limites }) {
  const k = await protegida(abrir, pagina, viewport, util), { page, estado } = k;
  try {
    const teclas = ['keydown', 'keypress', 'keyup'], g = (await oyentes(k.ctx, page)).globales, escuta = teclas.filter((t) => g.has(t));
    if (!escuta.length) { ej('atajo-global', 'inapplicable', { eventos: 0 }); return; }
    const contar = () => page.evaluate(() => { const n = window.__i.mut || 0; window.__i.mut = 0; const a = document.activeElement; return { mut: n, foco: a && a !== document.body ? window.__xp(a) : null, envio: window.__i.sinais.envio, y: Math.round(scrollY) }; });
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); new MutationObserver((l) => { window.__i.mut = (window.__i.mut || 0) + l.length; }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-expanded', 'open'] }); });
    // Espera que as animações de entrada (faixas de cookies, carrosséis que param) acabem
    let calma = null; for (let i = 0; i < 6; i++) { await page.waitForTimeout(700); calma = await contar(); if (!calma.mut) break; }
    const nav0 = estado.navegou, ped0 = estado.pedidos + estado.envios;
    for (const t of 'abcdefghijklmnopqrstuvwxyz0123456789/?.') await page.keyboard.press(t);
    await page.waitForTimeout(700); const d = await contar(), mudou = d.foco !== calma.foco || d.envio > calma.envio || d.y !== calma.y || estado.navegou > nav0 || (!calma.mut && d.mut > 0);
    if (mudou || calma.mut) res.push(r('atajo-global', { veredicto: 'revisar', probable: mudou, mensaje: mudou ? 'Al pulsar letras, números y símbolos sueltos, sin ningún campo activo, la página cambia. Comprobar qué tecla actúa y si se puede desactivar.' : `Eventos globales: ${escuta.join(', ')}. La página se mueve sola y no se pudo comprobar si alguna tecla suelta activa una acción.`, elemento: { xpath: '/html[1]', html: '<html>' } }));
    const pediu = estado.pedidos + estado.envios > ped0; if (pediu) limites.push('atalhos: ao carregar nas teclas, a página pediu dados ao servidor; o pedido foi bloqueado e não se viu o que faria');
    ej('atajo-global', mudou || calma.mut || pediu ? 'warning' : 'passed', { eventos: escuta.length, teclas: 39, truncado: pediu });
  } finally { await k.fechar(); }
}

/** Cada parte tem as suas cargas e o seu registo («novo()»): uma que falhe deixa um aviso e não perde as outras, e a ordem não depende de qual acaba primeiro */
async function interagir(o, novo) {
  const { renovar = () => {} } = o, op = { ...o, renovar };
  const partes = [
    ['estrutura', async (_, c) => { const k = await protegida(o.abrir, o.pagina, o.viewport, o.util); try { await estrutura(k.page, c); } finally { await k.fechar(); } }],
    ['menus', menus], ['escrita', escrever], ['atalhos', atalhos]
  ];
  const lancar = ([nome, fn]) => o.correr(async () => { const c = novo(); try { await fn(op, c); } catch (e) { c.avisos.push(`${nome}: ${curto(e)}`); } return c; });
  // Os menus são a parte mais longa: pedem lugar primeiro, para não ficarem sozinhos no fim. A ordem dos registos é a de sempre
  const deMenus = lancar(partes[1]);
  return Promise.all(partes.map((p, i) => (i === 1 ? deMenus : lancar(p))));
}

module.exports = { interagir };
