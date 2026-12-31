'use strict';
// Login feito pela própria pessoa numa janela à vista do Chrome. A ferramenta nunca pede nem lê a palavra-passe: só copia a sessão que o site criou.
// A sessão (cookies, localStorage, sessionStorage e IndexedDB) fica na memória deste processo: nunca se grava em ficheiro nem aparece no registo.
const crypto = require('crypto');
const readline = require('readline');
const { chromium } = require('playwright');
const carregar = require('./carregar');

const FECHADO = 'O Chrome do login foi fechado antes de continuar. Nenhuma página foi analisada.';
const arrancar = (chrome, headless) => chromium.launch({ headless, ...(chrome ? { executablePath: chrome } : {}) });

async function copiar(ctx) {
  // Uma IndexedDB com conteúdo que não se copia (chaves de cifra, por exemplo) não impede de aproveitar o resto
  const estado = await ctx.storageState({ indexedDB: true }).catch(() => ctx.storageState());
  const separador = {};
  for (const p of ctx.pages()) {
    const s = await p.evaluate(() => ({ origem: location.origin, dados: Object.fromEntries(Object.keys(sessionStorage).map((k) => [k, sessionStorage.getItem(k)])) })).catch(() => null);
    if (s && Object.keys(s.dados).length) separador[s.origem] = { ...separador[s.origem], ...s.dados };
  }
  return { estado, separador };
}

// Abre a primeira página privada como a análise a vai abrir. Devolve null se abriu, ou { motivo, repetir }: repetir só se o problema for a sessão.
// Uma falha de outro tipo (rede, página que não existe) é da página: a análise regista-a, mas a sessão fica por confirmar
async function provar({ chrome, pagina, login, prazo }) {
  const b = await arrancar(chrome, true); let expirou = false; const t = setTimeout(() => { expirou = true; b.close().catch(() => {}); }, prazo);
  try {
    const p = { ...pagina, login }, ctx = await b.newContext({ serviceWorkers: 'block', ...carregar.opcoesSessao(p) });
    await carregar.injetarSessao(ctx, p);
    await ctx.addInitScript(carregar.FONTE_CALMA);
    await carregar.carregar(await ctx.newPage(), p);
    return expirou ? { motivo: 'A página privada não respondeu a tempo.', repetir: true } : null;
  } catch (e) {
    if (expirou) return { motivo: 'A página privada não respondeu a tempo.', repetir: true };
    const daSessao = e.codigo === 'sessao' || (e.codigo === 'http' && [401, 403].includes(e.detalhe));
    return { motivo: carregar.motivo(e.codigo ? e : { codigo: 'analise', detalhe: carregar.curto(e) }, 'pt'), repetir: daSessao };
  } finally { clearTimeout(t); await b.close().catch(() => {}); }
}

// As chaves que a página traz (ligações com «sesskey=», campos escondidos, o próprio cookie no endereço) não podem ir para os resultados.
// Cada uma é trocada por uma marca própria, «…» e seis letras: chaves iguais dão a mesma marca e chaves diferentes dão marcas diferentes.
// Assim, a consolidação continua a distinguir o que era diferente. A marca não permite recuperar a chave
const NOME_SECRETO = '(?:[\\w.\\[\\]-]*(?:token|csrf|xsrf|nonce|sesskey|session_?id|sessid|api_?key|secret|passw(?:or)?d)|(?:[\\w.-]*[_.-])?(?:session|sid|auth|ticket|signature|otp))\\]?';
const SECRETO = new RegExp(`^${NOME_SECRETO}$`, 'i'), EM_ENDERECO = new RegExp(`([?&;#](?:amp;)?${NOME_SECRETO}=)([^&;?#"'\\s<>]+)`, 'gi');
const VALOR = (nome) => new RegExp(`(\\s${nome}\\s*=\\s*)(?:"([^"]*)("|$)|'([^']*)('|$)|([^\\s>"']+))`, 'gi');
const CAMPO = /<(?:input|meta)\b[^>]*/gi, OCULTO = /\stype\s*=\s*["']?(?:hidden|password)\b/i, BOTAO = /\stype\s*=\s*["']?(?:submit|button|reset|image|checkbox|radio)\b/i;
const EM_CAMPO = VALOR('(?:value|content)'), EM_DADOS = VALOR('data-[\\w-]*(?:token|csrf|nonce|secret|session)');
const temNome = (c) => { const m = /\sname\s*=\s*["']?([^"'\s>]+)/i.exec(c); return !!m && SECRETO.test(m[1]); };
// Um valor guardado pelo site é uma chave se o nome o diz, se é um JWT ou se tem ar de aleatório. Caminhos, frases e «nomes-de-pagina» não são
const aleatorio = (x) => /^[\w+=~.-]{20,}$/.test(x) && /\d/.test(x) && /[a-z]/i.test(x) && (!/^[a-z0-9]+([-_.][a-z0-9]+)+$/.test(x) || /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(x));
function valoresDaSessao(login) {
  const v = new Set(), por = (x) => { v.add(x); try { v.add(encodeURIComponent(x)); } catch (e) { /* texto que não se codifica */ } };
  const ver = (nome, x) => {
    if (typeof x === 'string') { if (/^[[{]/.test(x)) { try { return ver(nome, JSON.parse(x)); } catch (e) { /* não é JSON */ } } if ((x.length >= 8 && x.length < 5000 && !/\s/.test(x) && SECRETO.test(nome)) || /^eyJ[\w-]{10,}\./.test(x) || aleatorio(x)) por(x); } else if (x && typeof x === 'object') for (const k of Object.keys(x)) ver(Array.isArray(x) ? nome : k, x[k]);
  };
  for (const c of login.estado.cookies) if ((c.httpOnly && c.value.length >= 8) || (c.value.length >= 12 && /\d/.test(c.value))) por(c.value);
  for (const o of login.estado.origins || []) { for (const l of o.localStorage || []) ver(l.name, l.value); ver('', o.indexedDB); }
  for (const s of Object.values(login.separador)) ver('', s);
  return [...v].sort((a, b) => b.length - a.length);
}
function ocultarSegredos(dados, login) {
  const oc = login.ocultar = login.ocultar || { sal: crypto.randomBytes(16), valores: valoresDaSessao(login) };
  const marca = (x) => (/^…[a-p]{6}$/.test(x) || !x ? x : `…${[...crypto.createHmac('sha256', oc.sal).update(x).digest().subarray(0, 3)].map((n) => String.fromCharCode(97 + (n >> 4), 97 + (n & 15))).join('')}`);
  const atributo = (_, n, a, fa, b, fb, c) => (a !== undefined ? `${n}"${marca(a)}${fa}` : b !== undefined ? `${n}'${marca(b)}${fb}` : n + marca(c));
  const limpar = (s) => {
    let r = s; for (const v of oc.valores) if (r.includes(v)) r = r.split(v).join(marca(v));
    return r.replace(EM_ENDERECO, (_, n, x) => n + marca(x)).replace(EM_DADOS, atributo).replace(CAMPO, (c) => (OCULTO.test(c) || (temNome(c) && !BOTAO.test(c)) ? c.replace(EM_CAMPO, atributo) : c));
  };
  const ver = (x) => { if (typeof x === 'string') return limpar(x); if (Array.isArray(x)) { x.forEach((y, i) => { x[i] = ver(y); }); return x; } if (x && typeof x === 'object' && !Buffer.isBuffer(x)) { for (const k of Object.keys(x)) x[k] = ver(x[k]); } return x; };
  return ver(dados);
}

// url: página de login. pagina: a primeira página privada, para confirmar a sessão. esperar(): termina quando a pessoa diz que já entrou.
// avisar(fase, aviso): 'login' (à espera da pessoa) ou 'login-verificar'. Repete até a sessão servir; quem desiste cancela a auditoria
async function iniciarSessao({ chrome, url, urlLogin = null, pagina, esperar, avisar = () => {}, prazo = 120000, oculto = false, aoAbrir = () => {} }) {
  const b = await arrancar(chrome, oculto);
  try {
    const ctx = await b.newContext({ viewport: null });
    let caiu, semJanelas = () => {}; const fim = new Promise((_, falha) => { caiu = () => falha(new Error(FECHADO)); });
    fim.catch(() => {}); b.on('disconnected', caiu);
    ctx.on('page', (p) => p.on('close', () => { if (!ctx.pages().length) semJanelas(); }));
    const abrir = async () => {
      const page = await ctx.newPage().catch(() => { throw new Error(FECHADO); }); // ao sair, o Chrome fecha primeiro a página
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => { if (!page.isClosed()) throw new carregar.ErroPagina('ligacao', carregar.curto(e).replace(/[?#]\S*/g, '')); }); // o endereço pode trazer uma chave
      await page.bringToFront().catch(() => {});
      aoAbrir(page);
    };
    await abrir();
    for (let aviso = null, resposta = null; ;) {
      avisar('login', aviso);
      resposta = resposta || esperar();
      const fechadas = new Promise((ok) => { semJanelas = () => ok('fechadas'); if (!ctx.pages().length) semJanelas(); });
      // Fechar a janela não perde a auditoria nem o login já feito: abre-se outra com a mesma sessão. Para desistir, cancela-se
      if (await Promise.race([resposta, fechadas, fim]) === 'fechadas') { await abrir(); aviso = 'A janela do login foi fechada e abriu-se outra.'; continue; }
      resposta = null;
      avisar('login-verificar');
      const login = { ...(await copiar(ctx)), url: urlLogin };
      const falha = await provar({ chrome, pagina, login, prazo });
      if (!falha || !falha.repetir) return Object.assign(login, { duvida: falha && falha.motivo });
      aviso = `${falha.motivo} Confirme na janela que a área privada está aberta. Se a primeira página da lista pede sempre a palavra-passe, cancele e ponha outra em primeiro lugar.`;
    }
  } finally { await b.close().catch(() => {}); }
}

// Cada linha recebida (Enter no terminal, ou o botão da interface) é um «já entrei»
function confirmacoes(entrada = process.stdin) {
  const rl = readline.createInterface({ input: entrada }), linhas = rl[Symbol.asyncIterator]();
  return {
    esperar: async () => { if ((await linhas.next()).done) throw new Error('O login não foi confirmado. Nenhuma página foi analisada.'); },
    fechar: () => { rl.close(); if (entrada.destroy) entrada.destroy(); }
  };
}

module.exports = { iniciarSessao, ocultarSegredos, confirmacoes };
