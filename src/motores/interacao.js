'use strict';
// Interação: abre menus, percorre-os com Tab e escreve uma letra nos campos, para provar o que antes só se suspeitava.
// Nunca envia nada ao site: depois de a página carregar, nenhum pedido sai (nem de leitura), nenhuma moldura navega, os formulários e os WebSocket ficam mudos.
// Custo: o que a página só for buscar ao servidor depois de um clique não se vê, e isso fica declarado como limite.
// Não carrega em ligações com destino nem em controlos cujo nome sugira uma ação (apagar, sair, comprar, aceitar…).
const { assentar, curto } = require('../carregar');
const { tapado } = require('./teclado');

const MAX_MENUS = 8, MAX_CAMPOS = 3, MAX_TABS = 8, ESPERA_ESCRITA = 1500;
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

// ---------- Menus: o que abre com um clique tem de abrir com o teclado, e o foco não pode ficar por trás
async function menus({ abrir, pagina, viewport, util, oyentes, renovar }, { r, res, ej, limites }) {
  let k = await protegida(abrir, pagina, viewport, util);
  const provados = { clique: 0, abertos: 0, soRato: 0, detras: 0, porVer: 0 };
  try {
    const o = await oyentes(k.ctx, k.page), rato = o.nodos.filter((n) => !n.teclado && !n.grande && n.tipos.includes('click')).map((n) => n.xpath);
    const { alvos, evitados } = await k.page.evaluate(({ rato, PERIGOSO }) => {
      const u = window.__u, perigo = new RegExp(PERIGOSO, 'i'), l = [...rato.map((x) => [window.__loc(x), false]), ...[...document.querySelectorAll('[aria-haspopup]:not([aria-haspopup=false]),[aria-expanded],[data-toggle=dropdown],[data-toggle=collapse],[data-bs-toggle=dropdown],[data-bs-toggle=collapse]')].map((e) => [e, true])];
      const seguro = ([e]) => !perigo.test(`${u.nombre(e)} ${e.id} ${e.getAttribute('name') || ''}`) && !(e.tagName === 'BUTTON' ? e.form && e.type !== 'button' : /^(submit|image|reset)$/.test(e.type || '')), serve = l.filter(([e]) => e && window.__i.vista(e) && !e.disabled && !(e.matches('a[href]') && !/^(#|javascript:)/i.test(e.getAttribute('href')))), bons = serve.filter(seguro);
      return { evitados: new Set(serve.filter((x) => !seguro(x)).map(([e]) => e)).size, alvos: bons.filter(([e], i) => !bons.some(([a], j) => (a === e && j < i) || (a !== e && a.contains(e)))).map(([e, teclado]) => ({ ...u.el(e), nombre: u.nombre(e).slice(0, 60), teclado })) };
    }, { rato, PERIGOSO });
    if (alvos.length > MAX_MENUS) limites.push(`menus: só se abriram os primeiros ${MAX_MENUS} de ${alvos.length} controlos`);
    if (evitados) limites.push(`menus: ${evitados} ${evitados === 1 ? 'controlo não foi aberto' : 'controlos não foram abertos'} por precaução`);
    let sujo = false, semResposta = 0;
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
        // Outro acesso por teclado ao mesmo conteúdo: um controlo focável com o mesmo nome ou ali ao lado, ou as mesmas ligações noutro sítio
        const outro = await page.evaluate(({ x, nombre }) => {
          const e = window.__loc(x), q = window.__i.painel, u = window.__u, fora = (c) => !(q && q.contains(c)) && !e.contains(c) && window.__i.vista(c) && c.tabIndex >= 0 && !c.disabled;
          let zona = e; for (let i = 0; i < 3 && zona.parentElement && zona.parentElement !== document.body; i++) zona = zona.parentElement;
          const abre = 'button,[role=button],summary,[aria-expanded],[aria-haspopup],a[href^="#"],a[href^="javascript:"]';
          if ([...zona.querySelectorAll(abre)].some((c) => fora(c) && !(c.tagName === 'BUTTON' && c.form && c.type !== 'button'))) return true;
          if (nombre && [...document.querySelectorAll(u.foco)].some((c) => fora(c) && u.nombre(c).trim().toLowerCase() === nombre.trim().toLowerCase())) return true;
          const l = q ? [...q.querySelectorAll('a[href]')].filter(window.__i.vista).map((c) => c.href) : [], la = new Set([...document.querySelectorAll('a[href]')].filter(fora).map((c) => c.href));
          return l.length > 0 && l.every((h) => la.has(h));
        }, { x: a.xpath, nombre: a.nombre });
        // Segunda carga, com outro tempo de espera: um carrossel lento pode ter mudado por acaso logo a seguir ao primeiro clique
        const repete = async () => { const z = await protegida(abrir, pagina, viewport, util); try { const w = await clicar(z.page, a.xpath, 2600); return !!w && !w.sozinha && !!w.aberto && w.aberto.textos.join('|') === aberto.textos.join('|'); } finally { await z.fechar(); } };
        const provado = !sozinha && !outro && (await repete()); if (provado) provados.soRato++; else provados.porVer++;
        const vi = `Un clic muestra ${aberto.n} textos nuevos («${aberto.textos.join('», «')}»), pero el control no recibe el foco`;
        res.push(r('menu-raton', { veredicto: provado ? 'fallo' : 'revisar', probable: !sozinha, mensaje: provado ? `${vi} y no se encontró otro control que muestre lo mismo con el teclado.` : sozinha || !outro ? `${vi}. La página cambia sola o no siempre responde igual, así que hay que comprobar si lo abre el clic.` : `${vi}. Comprobar si otro control permite lo mismo con el teclado.`, elemento: { xpath: a.xpath, html: a.html } }));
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
        if (ainda) { provados.detras++; res.push(r('menu-foco-detras', { veredicto: 'revisar', probable: true, mensaje: `Con «${a.nombre || 'este control'}» abierto, el foco pasa por detrás del panel en ${tapados} de ${paragens} pulsaciones de Tab${dentro ? '' : ' y nunca entra en él'}. Con Esc no se cierra.`, elemento: { xpath: a.xpath, html: a.html } })); }
      }
    }
    const n = { ...provados, truncado: alvos.length > MAX_MENUS || evitados > 0 || semResposta > 0 };
    if (semResposta) limites.push(`menus: ${semResposta} ${semResposta === 1 ? 'controlo pediu' : 'controlos pediram'} conteúdo ao servidor; o pedido foi bloqueado e esse conteúdo não foi visto`);
    ej('menu-raton', provados.soRato ? 'failed' : provados.porVer || n.truncado ? 'warning' : provados.abertos ? 'passed' : 'inapplicable', n);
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
  return Promise.all(partes.map(([nome, fn]) => o.correr(async () => { const c = novo(); try { await fn(op, c); } catch (e) { c.avisos.push(`${nome}: ${curto(e)}`); } return c; })));
}

module.exports = { interagir };
