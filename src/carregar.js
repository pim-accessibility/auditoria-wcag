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

async function abrir(page, url) {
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
  await page.waitForTimeout(1500);
  const titulo = ((await page.title().catch(() => '')) || '').trim();
  if (BLOQUEIO_TITULO.test(titulo)) throw new ErroPagina('bloqueio', titulo.slice(0, 80));
  if (resp && resp.status() >= 400) throw new ErroPagina('http', resp.status());
  const tipo = resp ? resp.headers()['content-type'] || '' : '';
  if (tipo && !/html/i.test(tipo)) throw new ErroPagina('tipo', tipo.split(';')[0]);
  return { urlFinal: page.url(), titulo };
}

module.exports = { abrir, verificar, motivo, ErroPagina, curto };
