'use strict';
// Abre uma página e confirma que é mesmo o site: uma página de erro ou de bloqueio nunca pode ser auditada como se fosse o conteúdo.
const cookies = require('./cookies');
const { limparEnderecos } = require('./segredos');
// Títulos de ecrãs de bloqueio. Os que também podem começar um título normal («Um momento para si») têm de ser o título todo, com pontuação e,
// se houver, o nome do serviço de proteção ou do domínio a seguir a um separador («| Cloudflare»)
const PROTECAO = '(?:.*\\b(?:cloudflare|sucuri|akamai|imperva|incapsula|ddos-guard|datadome|perimeterx)\\b.*|[\\w-]+(?:\\.[\\w-]+)*\\.[a-z]{2,})';
const BLOQUEIO_TITULO = new RegExp(`^(?:(?:403 forbidden|request rejected|bot verification|are you a robot|pardon our interruption)\\b|(?:just a moment|un momento|um momento|attention required|access denied|acceso denegado|acesso negado|forbidden|security check)(?:,? (?:please|por favor))?[\\s.…!]*(?:[|·:–—-]\\s*${PROTECAO})?$)`, 'i');
// Com outro nome a seguir («Access denied - Empresa»), só o título não chega: conta como bloqueio se a página quase não tiver texto
const BLOQUEIO_DUVIDA = /^(?:just a moment|un momento|um momento|attention required|access denied|acceso denegado|acesso negado|forbidden|security check)\b/i, POUCO_TEXTO = 600;
const quaseVazia = (page) => page.evaluate((max) => !!document.body && document.body.innerText.trim().length < max, POUCO_TEXTO).catch(() => false);
// Tempo para a página acabar de carregar. Só os testes o mudam
const prazos = { carga: 45000 };

class ErroPagina extends Error { constructor(codigo, detalhe) { super(MOTIVOS.pt[codigo](detalhe)); this.codigo = codigo; this.detalhe = detalhe; } }
const MOTIVOS = {
  pt: {
    http: (d) => `O servidor respondeu com o erro HTTP ${d}.`,
    bloqueio: (d) => `O site mostrou uma página de bloqueio ou de verificação («${d}») em vez do conteúdo.`,
    interrompida: () => 'A auditoria parou antes de analisar esta página.',
    sessao: () => 'A página parece pedir o login em vez de mostrar o conteúdo: a sessão não foi aceite ou expirou.',
    tipo: (d) => `O endereço não devolve uma página HTML (${d}).`,
    ligacao: (d) => `Não foi possível abrir a página (${d}).`,
    analise: (d) => `A análise falhou (${d}).`
  },
  es: {
    http: (d) => `El servidor respondió con el error HTTP ${d}.`,
    bloqueio: (d) => `El sitio mostró una página de bloqueo o de verificación («${d}») en lugar del contenido.`,
    interrompida: () => 'La auditoría se detuvo antes de analizar esta página.',
    sessao: () => 'La página parece pedir el inicio de sesión en lugar de mostrar el contenido: la sesión no se aceptó o caducó.',
    tipo: (d) => `La dirección no devuelve una página HTML (${d}).`,
    ligacao: (d) => `No se pudo abrir la página (${d}).`,
    analise: (d) => `El análisis falló (${d}).`
  }
};
const motivo = (e, idioma) => (MOTIVOS[idioma][e.codigo] || MOTIVOS[idioma].analise)(e.detalhe);
const curto = (e) => limparEnderecos(String((e && e.message) || e).split('\n')[0].replace(/^page\.goto: /, '')).slice(0, 160);

// Pedidos em curso, por página; tem de começar antes da navegação. «dados»: fetch/xhr e documentos de iframes; «todos»: também imagens, estilos, letras e scripts
const emCurso = new WeakMap();
function vigiar(page) {
  if (emCurso.has(page)) return;
  const s = { dados: new Set(), todos: new Set(), resposta: null, semFim: false }; emCurso.set(page, s);
  page.on('request', (r) => { const t = r.resourceType(); if (/^(fetch|xhr|document)$/.test(t)) s.dados.add(r); if (/^(fetch|xhr|document|image|stylesheet|font|script)$/.test(t)) s.todos.add(r); });
  for (const ev of ['requestfinished', 'requestfailed']) page.on(ev, (r) => { s.dados.delete(r); s.todos.delete(r); });
  // Uma navegação nova abandona os pedidos da página anterior
  page.on('request', (r) => { try { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) { s.dados.clear(); s.todos.clear(); s.resposta = null; } } catch (e) { /* sem moldura */ } });
  // A resposta do documento principal: se a carga não terminar, o goto não a devolve e é preciso verificá-la na mesma
  page.on('response', (r) => { try { const q = r.request(); if (q.isNavigationRequest() && q.frame() === page.mainFrame()) s.resposta = r; } catch (e) { /* sem moldura */ } });
}

// Relógio da página, instalado antes dos scripts dela: regista os temporizadores e os pedidos de frame que ela faz, sem lhes mudar o efeito.
// __calma(teto) espera pelo que ainda pode mudar a página (frames, temporizadores, transições) e termina logo que não haja nada, no máximo em «teto» ms.
// O tempo conta-se dentro da página: com a máquina ocupada, um temporizador de 300 ms continua a disparar antes de um teto de 350 ms.
const FONTE_CALMA = `(function () {
  if (window.__calma) return;
  const agora = () => performance.now(), st = window.setTimeout, ct = window.clearTimeout, si = window.setInterval, ci = window.clearInterval, raf = window.requestAnimationFrame;
  const unicos = new Map(), repetidos = new Map(); let pedido = -1e9;
  // Cada temporizador guarda a marca do momento em que foi pedido (o elemento que tinha recebido o foco; ver teclado.js) e repõe-na quando dispara
  const marcados = new Map();
  window.setTimeout = function setTimeout(f, ms, ...a) {
    let id = 0; const m = window.__calma.marca, g = typeof f === 'function' ? function () { unicos.delete(id); marcados.delete(id); const antes = window.__calma.marca; window.__calma.marca = m; try { return f.apply(this, arguments); } finally { window.__calma.marca = antes; } } : f;
    id = st.call(window, g, ms, ...a); const p = agora() + Math.max(0, Number(ms) || 0); unicos.set(id, p); if (m) marcados.set(id, p); return id;
  };
  window.setInterval = function setInterval(f, ms, ...a) { const id = si.call(window, f, ms, ...a); repetidos.set(id, [agora(), Math.max(4, Number(ms) || 0)]); return id; };
  window.clearTimeout = function clearTimeout(id) { unicos.delete(id); marcados.delete(id); repetidos.delete(id); return ct.call(window, id); };
  window.clearInterval = function clearInterval(id) { unicos.delete(id); marcados.delete(id); repetidos.delete(id); return ci.call(window, id); };
  window.requestAnimationFrame = function requestAnimationFrame(f) { pedido = agora(); return raf.call(window, f); };
  const dormir = (ms) => new Promise((ok) => st.call(window, ok, ms));
  // Sem frames (janela sem desenho), 50 ms valem por um
  const frame = () => new Promise((ok) => { raf.call(window, () => ok()); st.call(window, ok, 50); });
  const janelas = (fn) => { for (let i = 0; i < window.frames.length; i++) { try { const w = window.frames[i]; if (w.__calma) fn(w.__calma); } catch (e) { /* outra origem */ } } };
  // Temporizadores de uma só vez que disparam nos próximos «resta» ms: tempo até ao primeiro, ou 0
  const temporizador = (resta) => { const t = agora(); let d = 0; const ver = (x) => { if (x <= resta) d = d ? Math.min(d, x) : x; };
    for (const [id, p] of unicos) { if (p < t - 200) unicos.delete(id); else ver(Math.max(1, p - t + 1)); }
    janelas((c) => { const x = c.temporizador(resta); if (x) ver(x); }); return d; };
  // Temporizadores repetidos que disparam nos próximos «resta» ms, menos os de período já conhecido: tempo até ao primeiro, ou 0
  const repetido = (resta, conhecidos) => { const t = agora(); let d = 0; const ver = (x) => { d = d ? Math.min(d, x) : x; };
    for (const [ini, p] of repetidos.values()) { const x = p - ((t - ini) % p) + 1; if (x <= resta && !conhecidos.includes(p)) ver(x); }
    janelas((c) => { const x = c.repetido(resta, conhecidos); if (x) ver(x); }); return d; };
  // Períodos dos que já dispararam nos últimos «ha» ms
  const periodos = (ha) => { const t = agora(), l = []; for (const [ini, p] of repetidos.values()) if (t - ini >= p && (t - ini) % p < ha) l.push(p); janelas((c) => l.push(...c.periodos(ha))); return [...new Set(l)]; };
  // Tempo até ao último temporizador pedido na sequência de um foco, se faltarem menos de «resta» ms, ou 0
  const marcado = (resta) => { const t = agora(); let d = 0; for (const [id, p] of marcados) { if (p < t - 200) marcados.delete(id); else if (p - t <= resta) d = Math.max(d, p - t + 1, 1); } janelas((c) => { d = Math.max(d, c.marcado(resta)); }); return d; };
  // Tempo até à próxima mudança possível, ou 0 se nada a pode causar. «desde»: instante a partir do qual um pedido de frame revela um ciclo ativo
  const falta = (resta, desde) => { const t = agora(); let d = temporizador(resta); const ver = (x) => { d = d ? Math.min(d, x) : x; };
    for (const [ini, p] of repetidos.values()) { const x = p - ((t - ini) % p) + 1; if (x <= resta) ver(x); }
    if (pedido >= t - desde) ver(16);
    for (const a of document.getAnimations()) { if (a.playState !== 'running' || a.timeline !== document.timeline || !a.effect) continue; const fim = Number(a.effect.getComputedTiming().endTime); if (Number.isFinite(fim) && fim > Number(a.currentTime || 0)) ver(Math.max(1, fim - Number(a.currentTime || 0) + 1)); }
    janelas((c) => { const x = c.falta(resta, desde); if (x) ver(x); }); return d; };
  window.__calma = async (teto) => {
    const fim = agora() + teto; let antes = agora(); await frame(); antes = agora(); await frame();
    for (;;) { const t = agora(); if (t >= fim) break; const d = falta(fim - t, t - antes); if (!d) break; await dormir(Math.min(d, fim - t)); antes = agora(); await frame(); }
    await dormir(0);
  };
  Object.assign(window.__calma, { marca: null, temporizador, falta, repetido, periodos, marcado });
})();`;

// Depois de um gesto (ponteiro, dimensão, estilo): espera até a página ficar calma e sem pedidos por responder, no máximo «teto» ms
async function assentar(page, teto) {
  const t0 = Date.now(), resta = () => teto - (Date.now() - t0), curso = emCurso.get(page);
  try {
    await page.evaluate(`${FONTE_CALMA}\nwindow.__calma(${teto})`);
    while (curso && curso.todos.size && resta() > 0) { await page.waitForTimeout(Math.min(25, resta())); if (!curso.todos.size && resta() > 0) await page.evaluate((t) => window.__calma(t), resta()); }
  } catch (e) { if (resta() > 0) await page.waitForTimeout(resta()); } // a página navegou: o tempo de sempre
}
async function mudarVista(page, vista, teto) { await page.setViewportSize(vista); await assentar(page, teto); }

// Desce a página por passos e volta ao topo, para carregar imagens, iframes e secções lazy. A volta passa pelo meio da página:
// os cabeçalhos que se escondem ao descer veem um movimento para cima e repõem-se antes de qualquer medição.
const DESCIDA = async (teto) => {
  const s = document.scrollingElement; if (!s || s.scrollHeight <= innerHeight + 2) return;
  const t0 = performance.now(), fim = s.scrollHeight, passo = Math.max(innerHeight * 0.8, fim / 14), espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // Cada passo dura 50 ms e pelo menos dois frames: é ao desenhar que a página descobre o que ficou à vista
  const frames = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))), ir = (y) => { s.scrollTo({ top: y, behavior: 'instant' }); return Promise.all([espera(50), Promise.race([frames(), espera(200)])]); };
  // São no máximo 14 passos. O teto só conta em páginas muito lentas, e mesmo aí vai-se sempre ao fim
  let y = 0; while (y < fim && performance.now() - t0 < teto) { y += passo; await ir(y); }
  if (y < fim) await ir(fim);
  await ir(s.scrollTop / 2); await ir(0); await ir(0);
};

// Espera pelo conteúdo dinâmico: um mínimo, a descida da página e, até ao máximo, enquanto entrarem elementos ou houver pedidos por responder.
// O que entra por temporizador não dá sinal prévio: a primeira carga de cada página espera sempre o mínimo e regista em pagina.carga quantos elementos
// viu e quando mudou pela última vez. As seguintes só acabam antes se a página estiver calma e já tiver tudo isso; senão, esperam o mesmo que a primeira.
// Devolve null, ou o que ainda estava a mudar quando o tempo se esgotou.
const MINIMO = 1500, MAXIMO = 5000, CALMA = 400, FOLGA = 150;
// Uma mudança que chegou depois da carga não chega sempre à mesma hora (arranque de um worker, rede): margem sobre a idade registada
const VARIACAO = 500;

// Elementos em todos os documentos, incluindo shadow roots abertos e iframes de qualquer origem. Um iframe que não responde conta zero
const CONTAR = () => { let n = 0; const ver = (r) => { for (const e of r.querySelectorAll('*')) { n++; if (e.shadowRoot) ver(e.shadowRoot); } }; ver(document); return n; };
const contar = async (page) => (await Promise.all(page.frames().map((f) => { let t; return Promise.race([f.evaluate(CONTAR).catch(() => 0), new Promise((ok) => { t = setTimeout(ok, 1000, 0); })]).finally(() => clearTimeout(t)); }))).reduce((a, b) => a + b, 0);

// Transições que acabam em breve: a descida mostra e esconde elementos (ligação para o topo, cabeçalho) que não podem ser medidos a meio
const TRANSICOES = async (teto) => { const falta = document.getAnimations().filter((a) => a.effect && a.playState === 'running' && a.timeline === document.timeline).map((a) => Number(a.effect.getComputedTiming().endTime) - Number(a.currentTime || 0)).filter((x) => x > 0 && x <= teto); if (falta.length) await new Promise((ok) => setTimeout(ok, Math.max(...falta) + 20)); return falta.length; };

// Sem sinais de mudança à vista: a página tem a idade em que a primeira carga ficou quieta (o que muda por WebSocket ou worker não dá outro sinal), letras carregadas, nenhuma transição a meio e nenhum temporizador da página por disparar no tempo que a carga normal esperaria
const SOSSEGADA = ({ idade, folga, resta, periodos }) => {
  const n = window.__novos, t = performance.now(); if (!n || document.readyState !== 'complete' || document.fonts.status === 'loading' || t - n.m < folga || t < idade) return false;
  if (document.getAnimations().some((a) => { const f = a.effect && Number(a.effect.getComputedTiming().endTime); return a.playState === 'running' && a.timeline === document.timeline && Number.isFinite(f) && f > Number(a.currentTime || 0); })) return false;
  // Com o relógio instalado, nenhum temporizador que ainda vá disparar; os repetidos que na primeira carga dispararam sem mudar nada não contam
  return !window.__calma || !(window.__calma.temporizador(resta) || window.__calma.repetido(resta, periodos));
};

async function estabilizar(page, pagina = {}) {
  vigiar(page);
  const t0 = Date.now(), passou = () => Date.now() - t0, min = pagina.espera || MINIMO, max = Math.max(MAXIMO, min);
  const ref = pagina.espera ? null : pagina.carga, medir = !pagina.espera && !ref, curso = emCurso.get(page);
  // Começa a observar: «t», último elemento acrescentado; «m», última mudança de qualquer tipo
  const observar = () => page.evaluate(() => {
    if (!window.__novos) { window.__novos = { t: -1e9, m: -1e9, i: performance.now() }; window.__novos.o = new MutationObserver((l) => { window.__novos.m = performance.now(); if (l.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1))) window.__novos.t = window.__novos.m; }); window.__novos.o.observe(document, { childList: true, subtree: true, attributes: true, characterData: true }); }
    return { calma: performance.now() - window.__novos.t, ultima: Math.max(0, window.__novos.m - window.__novos.i), inicio: window.__novos.i };
  }).catch(() => ({ calma: 0, ultima: 0, inicio: 0 }));
  const falta = async () => (curso.dados.size ? 'pedidos por responder' : (await observar()).calma < CALMA ? 'elementos ainda a entrar' : null);
  const completa = async (elementos) => !curso.todos.size && (await page.evaluate(SOSSEGADA, { idade: ref.idade + (ref.ultima ? VARIACAO : 0), folga: FOLGA, resta: Math.max(0, min - passou()), periodos: ref.periodos || [] }).catch(() => false)) && (await contar(page)) >= elementos;
  await observar();
  let carga = null;
  if (medir) {
    // Amostras também do que o observador não vê: shadow roots e iframes
    let elementos = -1, mudou = 0;
    for (;;) { const n = await contar(page); if (n !== elementos) { if (elementos >= 0) mudou = passou(); elementos = n; } if (passou() >= min) break; await page.waitForTimeout(Math.min(150, min - passou())); }
    const o = await observar(), ultima = Math.round(Math.max(mudou, o.ultima)); carga = { elementos, ultima, idade: Math.round(o.inicio + ultima), periodos: await page.evaluate((ha) => (window.__calma ? window.__calma.periodos(ha) : []), passou() - ultima).catch(() => []) };
  } else if (ref) {
    const desde = Math.min(min, ref.ultima + FOLGA); await page.waitForTimeout(desde);
    while (passou() < min && !(await completa(ref.elementos))) await page.waitForTimeout(Math.max(1, Math.min(50, min - passou())));
  } else await page.waitForTimeout(min);
  const antes = passou(); await page.evaluate(DESCIDA, 4000).catch(() => {});
  // Antecipada: o que a primeira carga viu depois da descida tem de cá estar, ou espera-se até à hora a que a carga normal chegaria aqui
  if (ref && antes < min) { const hora = min + passou() - antes; while (passou() < hora && !(await completa(ref.total))) await page.waitForTimeout(Math.max(1, Math.min(50, hora - passou()))); }
  let motivo = await falta();
  while (motivo && passou() < max) { await page.waitForTimeout(100); motivo = await falta(); }
  for (let i = 0; i < 3 && (await page.evaluate(TRANSICOES, 1000).catch(() => 0)); i++);
  await page.evaluate(() => { if (window.__novos) { window.__novos.o.disconnect(); delete window.__novos; } }).catch(() => {});
  if (carga && !pagina.carga) { const total = await contar(page); if (total) pagina.carga = { ...carga, total }; }
  return motivo && `carga: a página não estabilizou em ${max / 1000} s (${motivo}); o conteúdo que chegar depois não foi analisado`;
}

// Sessão de um login feito pela pessoa (ver login.js): cookies, localStorage e IndexedDB entram ao criar o contexto; o sessionStorage, em injetarSessao
const opcoesSessao = (pagina) => (pagina.login ? { storageState: pagina.login.estado } : pagina.consentimento ? { storageState: pagina.consentimento } : {});

// Endereço sem parâmetros; conserva a rota de aplicações que a guardam depois de «#/»
const semParametros = (u) => { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, '') + (/^#!?\//.test(x.hash) ? x.hash.split('?')[0].replace(/\/+$/, '') : ''); };
const PARECE_LOGIN = /(^|[/._-])(log-?in|log-?on|sign-?in|entrar|acesso|acceso|acceder|iniciar-?ses\w*|inicio-?ses\w*|autentica\w*|auth|authorize|oauth2?|sso)([/._-]|$)/i;
// O endereço inteiro, só sem a barra final: em «index.php?r=conta» é o parâmetro que diz qual é a página
const mesmoEndereco = (a, b) => { const n = (u) => { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, '') + x.search + x.hash; }; return n(a) === n(b); };
const HOST_LOGIN = /^(log-?in|sign-?in|auth|sso|idp?|identity|acesso|acceso)\./i;
// Leva ao mesmo sítio que a página de login indicada, com todos os parâmetros dela (o site pode juntar outros, como «volta=»)
function eLogin(url, login) {
  if (!login || semParametros(url) !== semParametros(login)) return false;
  const p = new URL(url).searchParams; return [...new URL(login).searchParams].every(([k, v]) => p.getAll(k).includes(v));
}
// A página pede o login? Agrupa por formulário os campos de palavra-passe à vista. Um grupo com um só campo pede-a, se tiver também onde escrever o
// utilizador ou se for o único. Assim, «apagar conta» ao lado de «mudar a palavra-passe» não conta, nem um campo para criar uma nova
// Devolve 'sim', 'duvida' (há um pedido de palavra-passe, mas a página pode ser mesmo a privada) ou null
const PEDE_SENHA = () => {
  const vista = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width > 1, campos = [], textos = [];
  const ver = (raiz) => { for (const e of raiz.querySelectorAll('*')) { if (e.matches('input') && vista(e)) { if (e.type === 'password') campos.push(e); else if (/^(text|email|tel|number)$/.test(e.type)) textos.push(e); } if (e.shadowRoot) ver(e.shadowRoot); } }; ver(document);
  const de = (e) => e.form || e.getRootNode(), grupos = new Map(); for (const c of campos) grupos.set(de(c), [...(grupos.get(de(c)) || []), c]);
  const sos = [...grupos].filter(([g, l]) => l.length === 1 || !g.matches); // sem formulário, não se sabe que campos andam juntos
  if (sos.some(([g, l]) => l.length === 1 && !/new-password/.test(l[0].autocomplete) && (grupos.size === 1 || textos.some((t) => de(t) === g)))) return 'sim';
  return sos.length ? 'duvida' : null;
};
const comPrazo = (p) => Promise.race([p.catch(() => null), new Promise((ok) => { const t = setTimeout(ok, 1000, null); if (t.unref) t.unref(); })]); // há molduras que nunca respondem
// Onde acabou uma página com sessão, se não foi onde se pediu: outro caminho, ou o mesmo sem algum dos parâmetros pedidos («?r=conta» que leva a «?r=inicio»)
function desvio(pedido, final) {
  if (semParametros(pedido) !== semParametros(final)) return semParametros(final);
  const p = new URL(final).searchParams; return [...new URL(pedido).searchParams].every(([k, v]) => p.getAll(k).includes(v)) ? null : `${semParametros(final)}?…`;
}
// O site voltou a pedir o login? Na dúvida responde que sim: auditar a página de login como se fosse a pedida daria um relatório errado
async function sessaoPerdida(page, pagina) {
  if (!pagina.login) return false;
  const final = page.url(), indicada = pagina.login.url, x = new URL(final), pedido = new URL(pagina.url);
  if (eLogin(final, indicada) && !eLogin(pagina.url, indicada)) return true;
  if (semParametros(final) !== semParametros(pagina.url) && (PARECE_LOGIN.test(semParametros(final).slice(x.origin.length)) || (x.host !== pedido.host && HOST_LOGIN.test(x.hostname)))) return true;
  const aqui = await page.evaluate(PEDE_SENHA).catch(() => null); if (aqui === 'sim') return true;
  if (aqui) pagina.duvidaLogin = true; // analisa-se, e o relatório pede para confirmar
  // Uma moldura só decide se a página for quase só ela: um serviço de terceiros com o seu login não impede de analisar o resto, mas fica a dúvida
  const cheia = await page.evaluate(() => document.body.innerText.trim().length > 400).catch(() => true);
  for (const f of page.frames()) {
    if (f === page.mainFrame()) continue;
    const m = await comPrazo(f.frameElement()); if (m && (await comPrazo(m.isVisible())) && (await comPrazo(f.evaluate(PEDE_SENHA)))) { if (!cheia) return true; pagina.duvidaLogin = true; }
  }
  return false;
}

// Sessão: o localStorage capturado só entra na origem da página auditada, nunca em iframes de terceiros. «alvo» é um contexto ou uma página.
async function injetarSessao(alvo, pagina) {
  if (pagina.login && Object.keys(pagina.login.separador).length) await alvo.addInitScript((s) => { try { for (const [k, v] of Object.entries(s[location.origin] || {})) if (sessionStorage.getItem(k) === null) sessionStorage.setItem(k, v); } catch (e) { /* moldura sem armazenamento */ } }, pagina.login.separador);
  if (!pagina.almacenamiento || !pagina.url) return;
  await alvo.addInitScript(({ s, origem }) => { if (location.origin === origem) for (const k in s) localStorage.setItem(k, s[k]); }, { s: pagina.almacenamiento, origem: new URL(pagina.url).origin });
}

// Carga completa de uma página da auditoria (endereço ou HTML), já estabilizada. Devolve o mesmo que estabilizar
async function carregar(page, pagina) {
  vigiar(page);
  if (pagina.html) { await page.setContent(pagina.html, { waitUntil: 'load' }); return estabilizar(page, pagina); }
  const resp = await abrir(page, pagina.url), limite = limiteDe(page, await estabilizar(page, pagina));
  await conferir(page, resp, pagina); return (await cookies.tratar(page, pagina)) ? repor(page, pagina) : limite;
}

// O clique no aviso levou a outra página: volta-se à pedida, com a verificação completa
async function repor(page, pagina) { const resp = await abrir(page, pagina.url), limite = limiteDe(page, await estabilizar(page, pagina)); await conferir(page, resp, pagina); return limite; }

// Um só aviso por carga. O de a página não ter acabado de carregar explica os outros
const semFim = (page) => !!(emCurso.get(page) || {}).semFim, NAO_CARREGOU = /^carga: a página não terminou de carregar/;
// De dois avisos de carga da mesma página fica um: não ter acabado de carregar diz mais do que não ter estabilizado
const piorCarga = (a, b) => (!a || (b && NAO_CARREGOU.test(b) && !NAO_CARREGOU.test(a)) ? b || null : a);
const limiteDe = (page, limite) => (semFim(page) ? `carga: a página não terminou de carregar em ${prazos.carga / 1000} s; foi analisada como estava e pode faltar conteúdo` : limite);

async function abrir(page, url) {
  vigiar(page);
  const s = emCurso.get(page); s.semFim = false;
  let resp;
  try { resp = await page.goto(url, { waitUntil: 'load', timeout: prazos.carga }); }
  catch (e) {
    // Sites com pedidos que nunca terminam: se o DOM já existe, a auditoria pode continuar
    if (!/Timeout/i.test(e.message)) throw new ErroPagina('ligacao', curto(e));
    const pronto = await page.evaluate(() => document.readyState !== 'loading' && !!document.body && document.body.childElementCount > 0 && location.href !== 'about:blank').catch(() => false);
    if (!pronto) throw new ErroPagina('ligacao', `tempo esgotado / tiempo agotado: ${prazos.carga / 1000} s`);
    s.semFim = true; resp = s.resposta;
  }
  return resp;
}

// Confirma que se recebeu a página e não um erro ou um ecrã de bloqueio. Vale para todas as cargas: o site pode aceitar a primeira e recusar as seguintes
async function conferir(page, resp, pagina = {}) {
  const titulo = ((await page.title().catch(() => '')) || '').trim();
  if (BLOQUEIO_TITULO.test(titulo) || (resp && resp.headers()['cf-mitigated'] === 'challenge') || (BLOQUEIO_DUVIDA.test(titulo) && await quaseVazia(page) === true)) throw new ErroPagina('bloqueio', titulo.slice(0, 80));
  if (resp && resp.status() >= 400) throw new ErroPagina('http', resp.status());
  if (await sessaoPerdida(page, pagina)) throw new ErroPagina('sessao');
  const tipo = resp ? resp.headers()['content-type'] || '' : '';
  if (tipo && !/html/i.test(tipo)) throw new ErroPagina('tipo', tipo.split(';')[0]);
  return titulo;
}

// Verificação antes de qualquer motor. Devolve o endereço final, para avisar de redirecionamentos.
async function verificar(page, pagina) {
  const resp = await abrir(page, pagina.url); let limite = limiteDe(page, await estabilizar(page, pagina)), titulo = await conferir(page, resp, pagina);
  if (await cookies.tratar(page, pagina, { primeira: true })) { delete pagina.carga; const r = await abrir(page, pagina.url); limite = limiteDe(page, await estabilizar(page, pagina)); titulo = await conferir(page, r, pagina); await cookies.tratar(page, pagina); }
  else if (pagina.cookies) delete pagina.carga; // contava também os elementos do aviso
  return { urlFinal: page.url(), titulo, limite };
}

module.exports = { FONTE_CALMA, assentar, mudarVista, abrir, carregar, estabilizar, vigiar, injetarSessao, opcoesSessao, semParametros, mesmoEndereco, desvio, conferir, verificar, motivo, ErroPagina, curto, repor, semFim, NAO_CARREGOU, piorCarga, prazos };
