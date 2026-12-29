'use strict';
// Ligações e botões com texto no código: que nome têm quando se veem? Um botão que só aparece ao deslocar a página está escondido quando as regras
// automáticas correm, e aí não se sabe se lhe falta o nome. Aqui desloca-se a página e pergunta-se ao browser o nome que ele dá aos leitores de ecrã.
const MAX = 60, PASSOS = 40;
const PREPARAR = `window.__nv = {
  l: [], conhecidos: new Set(), iniciado: false,
  alvos: () => [...document.querySelectorAll('a[href],button,[role=button],[role=link]')],
  proprio: (e) => { const c = e.cloneNode(true); c.querySelectorAll('script,style,title,desc,[aria-hidden=true],[hidden]').forEach((n) => n.remove()); return !!c.textContent.trim(); },
  // À vista na janela, e sem um antepassado transparente ou recortado
  vista: (e) => { const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3 || r.right <= 1 || r.left >= innerWidth - 1 || r.bottom <= 1 || r.top >= innerHeight - 1 || e.closest('[aria-hidden=true],[inert]') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const q = a.getBoundingClientRect(); if ((q.height < 2 || q.width < 2) && /hidden|clip/.test(getComputedStyle(a).overflow)) return false; } return true; },
  // Desenhado em algum sítio da página, mesmo abaixo do que se vê: aí a regra automática já leu o texto
  desenhado: (e) => { const r = e.getBoundingClientRect(); return r.width >= 3 && r.height >= 3 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); },
  escrito: (e) => e.checkVisibility({ visibilityProperty: true }) && !!e.innerText.trim(),
  // A localização guarda-se quando o elemento entra na lista: a página pode mudar a ordem do código enquanto se desloca
  // Sem texto próprio (só um ícone), a regra automática já julgou o que estava desenhado ao abrir: falta o que aparece depois
  juntar: () => { const v = window.__nv; for (const e of v.alvos()) { if (v.conhecidos.has(e)) continue; const p = v.proprio(e), d = v.desenhado(e); if (p ? !(d && v.escrito(e)) : !d || v.iniciado) { v.conhecidos.add(e); v.l.push({ e, xpath: window.__xp(e) }); } else if (!p) v.conhecidos.add(e); } v.iniciado = true; },
  olhar: () => window.__nv.l.map((x, i) => (x.e.isConnected && window.__nv.vista(x.e) ? i : -1)).filter((i) => i >= 0),
  // O que se desloca: a janela ou um contentor da própria página
  rolo: () => { let m = document.scrollingElement; if (m.scrollHeight <= innerHeight + 2) for (const e of document.querySelectorAll('body *')) if (e.clientHeight > innerHeight / 2 && e.clientWidth > innerWidth / 2 && e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY)) { m = e; break; } return m; },
  descer: () => { const m = window.__nv.rolo(), a = m.scrollTop, v = m === document.scrollingElement ? innerHeight : m.clientHeight; m.scrollBy({ top: v * 0.8, behavior: 'instant' }); return { andou: m.scrollTop > a + 1, fim: m.scrollTop + v >= m.scrollHeight - 2 }; }
};`;
// Um ícone de uma fonte própria (::before com um carácter de uso privado) entra no nome, mas o leitor de ecrã não tem nada para dizer
const mudo = (n) => !n.replace(/[\p{Co}\p{Cf}\p{Cc}\s]/gu, '');
const soSimbolos = (n) => !mudo(n) && !/[\p{L}\p{N}]/u.test(n);

/** Devolve { sem, duvida: [{ xpath, html, boton, nome }], nomes: Map xpath → { nome, html }, vistos, truncado, passos }. «truncado»: 'elementos' ou 'percurso' */
async function medir(ctx, page) {
  await page.evaluate(PREPARAR);
  const cdp = await ctx.newCDPSession(page), sem = [], duvida = [], nomes = new Map(), feitos = new Set(); let vistos = 0, truncado = null;
  const nomeDe = async (i) => {
    const { result } = await cdp.send('Runtime.evaluate', { expression: `window.__nv.l[${i}].e` });
    if (!result.objectId) return null;
    const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
    return nodes[0] && !nodes[0].ignored ? String((nodes[0].name && nodes[0].name.value) || '').trim() : null;
  };
  const ver = async () => {
    await page.evaluate(() => window.__nv.juntar());
    const olhar = () => page.evaluate(() => window.__nv.olhar());
    let l = (await olhar()).filter((i) => !feitos.has(i)); if (!l.length) return;
    if (feitos.size >= MAX) { truncado = 'elementos'; return; }
    // Uma transição pode mostrar o texto um pouco depois: só conta o que continua igual
    await page.waitForTimeout(700); const agora = new Set(await olhar()); l = l.filter((i) => agora.has(i));
    if (l.length > MAX - feitos.size) { truncado = 'elementos'; l = l.slice(0, MAX - feitos.size); }
    for (const i of l) {
      const nome = await nomeDe(i); if (nome === null) continue;
      feitos.add(i); vistos++;
      const d = await page.evaluate((k) => { const { e, xpath } = window.__nv.l[k]; return { xpath, html: e.outerHTML.slice(0, 1500), boton: e.matches('button,[role=button]'), escrito: window.__nv.escrito(e), proprio: window.__nv.proprio(e) }; }, i);
      if (!soSimbolos(nome)) nomes.set(d.xpath, { nome: mudo(nome) ? '' : nome, html: d.html });
      if (!d.escrito) { if (mudo(nome)) sem.push(d); else if (soSimbolos(nome)) duvida.push({ ...d, nome }); }
    }
  };
  await ver();
  let passos = 0, fim = false;
  while (!fim && passos < PASSOS) { const a = await page.evaluate(() => window.__nv.descer()); passos++; await page.waitForTimeout(a.andou ? 200 : 600); await ver(); const b = await page.evaluate(() => { const m = window.__nv.rolo(), v = m === document.scrollingElement ? innerHeight : m.clientHeight; return m.scrollTop + v >= m.scrollHeight - 2; }); fim = b || !a.andou; }
  if (!fim) truncado = truncado || 'percurso';
  return { sem, duvida, nomes, vistos, truncado, passos };
}
// O mesmo elemento, e não outro que ficou na mesma posição
const marca = (h) => { const x = h || '', at = (n) => ((new RegExp(`^\\s*<[^>]*?\\s${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(x) || []).slice(1).find((v) => v !== undefined) || '').replace(/&amp;/g, '&'); return [(/^\s*<([\w-]+)/.exec(x) || [])[1], at('href'), at('id')].join('|').toLowerCase(); };
const mesmo = (a, b) => marca(a) === marca(b);
module.exports = { medir, mesmo };
