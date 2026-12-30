'use strict';
// Programa do relatório do auditor (corre no navegador, dentro do próprio HTML). Não envia nada para fora.
(async () => {
  const V = self.Validacao, D = JSON.parse(document.getElementById('dados').textContent), a = self.TextosAuditor[D.idioma], d = a.d, { esc } = V;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const G = new Map(D.dados.patrones.map((g) => [g.id, g])), P = D.problemas, porId = new Map(P.map((p) => [p.id, p])), FICHAS = new Map($$('.ficha').map((f) => [f.id, f])), CRIT = $$('.crit');
  for (const p of P) p.els = $$('.occ > li', FICHAS.get(p.id)).map((li) => ({ li, n: `${li.dataset.g} ${li.dataset.k}`, k: li.dataset.k, ev: li.dataset.ev, contraria: 'contraria' in li.dataset, g: li.dataset.g, pags: li.dataset.pags.split(' ').filter(Boolean).map(Number) }));

  // ---------- o que está gravado. No site da ferramenta usa-se o mesmo registo da página dos testes manuais
  const m = /\/(?:relatorios|historico)\/([\w-]+)\//.exec(location.pathname), ID = m && /^https?:$/.test(location.protocol) ? m[1] : `rel-${D.dados.chave}`;
  if (ID === (m || [])[1]) { $('#guiados').hidden = false; $('#guiados a').href = `../../validar.html?auditoria=${ID}`; }
  let e = V.vazio(ID), lida = null, semGravar = false, conflito = false, sujo = false, relogio = null, fila = Promise.resolve(), anterior = null;
  try { const g = await V.armazem.ler(ID); if (g) e = V.migrar(V.limpar(g, ID), D.dados); lida = V.versaoDe(g); } catch (x) { semGravar = true; }
  e.chave = D.dados.chave;
  const por1 = (el, x) => { if (el.textContent !== x) el.textContent = x; }; // só muda o que mudou: as regiões de estado não repetem o anúncio
  const dizer = (x) => { $('#msg').textContent = x; };
  function alerta() { $('#alerta').innerHTML = conflito ? `<p class="alerta">${esc(a.conflito)} <button type="button" data-a="recarregar">${esc(a.recarregar)}</button></p>` : semGravar ? `<p class="alerta">${esc(a.naoGuarda)}</p>` : ''; }
  const gravar = () => (fila = fila.then(gravarJa));
  async function gravarJa() {
    clearTimeout(relogio); relogio = null; if (!sujo || conflito) return; sujo = false; e.atualizado = new Date().toISOString();
    try {
      const r = await V.armazem.gravar(e, lida); if (r.conflito) { conflito = sujo = true; alerta(); $('#guardado').textContent = ''; return; }
      lida = r.versao; if (semGravar) { semGravar = false; alerta(); } const g = a.guardado(new Date().toLocaleTimeString(document.documentElement.lang, { hour: '2-digit', minute: '2-digit' })); por1($('#guardado'), g); // anuncia no máximo uma vez por minuto
    } catch (x) { sujo = semGravar = true; alerta(); }
  }
  const mudou = () => { sujo = true; clearTimeout(relogio); relogio = setTimeout(gravar, 300); };
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gravar(); });
  addEventListener('beforeunload', (ev) => { if (sujo) { gravar(); ev.preventDefault(); } });

  // ---------- decisões. Uma ficha pode juntar vários códigos G: a decisão grava-se em cada um, e o código sem nenhum elemento incluído fica «Não é erro»
  const de = (p) => p.ids.map((id) => [id, V.decisaoDe(e, G.get(id))]);
  // Só há decisão quando todos os códigos a têm. «É erro» com outros «Não é erro» é a exclusão desses elementos; qualquer outra mistura fica por decidir
  function ler(p) {
    const l = de(p), ds = [...new Set(l.map(([, x]) => x.d))], erro = ds.includes('erro') && ds.every((x) => x === 'erro' || x === 'nao'), algum = (k) => (l.find(([, x]) => x[k]) || [0, {}])[1][k];
    const r = { d: erro ? 'erro' : ds.length === 1 ? ds[0] : '', nota: [...new Set(l.map(([, x]) => x.nota).filter(Boolean))].join('\n'), data: algum('data'), fora: new Set(l.flatMap(([id, x]) => (erro && x.d === 'nao' ? p.els.filter((o) => o.g === id).map((o) => o.n) : (x.fora || []).map((k) => `${id} ${k}`)))) };
    for (const k of ['titulo', 'texto', 'evid', 'evidN', 'sev']) r[k] = algum(k) || '';
    r.crits = p.criterios.filter((c) => l.some(([id, x]) => (!erro || x.d === 'erro') && (x.crits || G.get(id).criterios).includes(c)));
    r.misto = !erro && ds.length > 1 ? l.map(([id, x]) => `${id}, ${(x.d ? a.rp[x.d] : a.porDecidir).toLowerCase()}`).join('; ') : '';
    r.mudou = l.filter(([, x]) => x.reconfirmar || x.notaAntiga).map(([, x]) => x); return r;
  }
  function gravarDecisao(p, x) {
    for (const id of p.ids) {
      const g = G.get(id), meus = p.els.filter((o) => o.g === id), fora = meus.filter((o) => x.fora.has(o.n)).map((o) => o.k);
      const v = x.d === 'erro' && p.ids.length > 1 && meus.length && fora.length === meus.length && x.fora.size < p.els.length ? 'nao' : x.d;
      const antes = V.decisaoDe(e, g).d; if (antes !== v || (v && x.novo)) V.decidir(e, g, 'd', v);
      V.decidir(e, g, 'fora', fora); const cs = g.criterios.filter((c) => x.crits.includes(c));
      // Os critérios só mudam quando se decide ou se mexe neles: um código que sai e volta a entrar com os seus elementos mantém os que tinha
      if (!v || (v === 'erro' && (x.novo || antes === 'erro'))) V.decidir(e, g, 'crits', !v || cs.length === g.criterios.length ? undefined : cs);
    }
    mudou();
  }
  const critFinais = () => new Map(V.criteriosFinais(D.dados, D.testes, e, D.idioma).map((c) => [c.id, c])), manuais = () => V.errosManuais(D.testes, e, D.idioma);
  const incluidos = (p, x = ler(p)) => p.els.filter((o) => !x.fora.has(o.n)), CLS = { erro: 'erro', nao: 'nao', nv: 'nv', na: '' };
  // O que a ferramenta viu não chega, ou aponta para o contrário: códigos em causa, ou '' se for a ficha toda, ou null se nada
  const contra = (p, x) => { const l = p.alarmes.filter((id) => incluidos(p, x).some((o) => o.g === id)); return l.length ? l.join(', ') : p.classe === 'alarme' || (!x.evid && (x.fora.size ? incluidos(p, x).some((o) => o.contraria) : p.contraria)) ? '' : null; };
  const velha = (p, x) => !!x.evid && x.d === 'erro' && !!x.evidN && x.evidN !== incluidos(p, x).length;
  const medidos = (p, x) => { const m = new Map(); for (const o of incluidos(p, x)) if (o.ev) m.set(o.ev, (m.get(o.ev) || 0) + 1); return [...m]; };
  const PESO = { alta: 0, media: 1, baixa: 2 }, sevDe = (p, x) => x.sev || (x.crits.length ? x.crits : p.criterios).map((c) => D.sevCrit[c]).sort((q, w) => PESO[q] - PESO[w])[0], quemDe = (p, x) => [...new Set((x.crits.length ? x.crits : p.criterios).map((c) => D.quem[c]))].join(' ');
  const codigosDe = (p, x) => (x.d === 'erro' ? p.ids.filter((id) => incluidos(p, x).some((o) => o.g === id)) : p.ids).join(', ') || p.codigo;
  const selo = (v) => (v ? `<span class="sel ${CLS[v]}">${esc(a.rp[v])}</span>` : `<span class="sec">${esc(a.porDecidir)}</span>`);

  // ---------- filtros: valem para a tabela, para a lista e para «Seguinte»
  const valor = (id) => ($(id) || { value: '' }).value;
  const passa = (p) => { const pg = valor('#fpag'), es = valor('#fest'), dc = valor('#fdec'), v = ler(p).d; return (!pg || p.paginas.some((i) => String(i == null ? 'x' : i) === pg)) && (!es || p.classe === es) && (!dc || (dc === 'pend') === !v); };
  const visiveis = () => P.filter((p) => passa(p) || p.id === atual);
  let atual = P.length ? P[0].id : null, vista = 'visao';
  function pintarLista() {
    if (!P.length) return; const l = P.filter(passa), v = new Set(l.map((p) => p.id)), filtrado = l.length < P.length, nav = visiveis();
    $$('#tab tr[data-id]').forEach((tr) => { tr.hidden = !v.has(tr.dataset.id); }); $$('#tab tbody').forEach((b) => { b.hidden = !$$('tr[data-id]', b).some((x) => !x.hidden); });
    $('#conta').textContent = a.conta(l.length, P.length); $('#vazio').hidden = l.length > 0; $('#tab').hidden = !l.length;
    $$('.lista a[data-id]').forEach((x) => { const dd = ler(porId.get(x.dataset.id)).d; $('.ic', x).textContent = { erro: '✕', nao: '✓', nv: '?', na: '–' }[dd] || '○'; $('.est', x).textContent = `, ${dd ? a.rp[dd] : a.porDecidir}`; x.parentElement.hidden = !nav.some((p) => p.id === x.dataset.id); if (x.dataset.id === atual) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); });
    $$('.lista [data-grupo]').forEach((g) => { g.hidden = !$$('li', g).some((x) => !x.hidden); });
    $('#posicao').textContent = a.posicao(nav.findIndex((p) => p.id === atual) + 1, nav.length); $('#filtrado').hidden = !filtrado; $('#filtrado').innerHTML = filtrado ? `${esc(a.filtrados)}. <button type="button" data-a="tirar">${esc(a.tirarFiltros)}</button>` : '';
  }

  // ---------- pintar
  const por = (el, v) => { if (el && el !== document.activeElement && el.value !== v) el.value = v; };
  function pintarFicha(p) {
    const f = FICHAS.get(p.id), x = ler(p), n = incluidos(p, x).length;
    $$(`input[name="p-${p.id}"]`, f).forEach((r) => { r.checked = r.value === x.d; }); $$('[data-se]', f).forEach((s) => { s.hidden = s.dataset.se !== x.d; });
    $$('[data-crit]', f).forEach((c) => { c.checked = x.crits.includes(c.dataset.crit); });
    p.els.forEach((o) => { const c = $('[data-inc]', o.li), fora = x.fora.has(o.n); c.checked = !fora; $('.inc', o.li).hidden = x.d !== 'erro' || p.els.length < 2; o.li.classList.toggle('tirado', x.d === 'erro' && fora); });
    por1($('[data-inc-conta]', f), a.incluidos(n, p.els.length)); const ct = x.d === 'erro' ? contra(p, x) : null; por1($('[data-contra]', f), ct === null ? '' : a.contraria(ct)); $('[data-ev-mudou]', f).hidden = !!x.evid || n === p.els.length; $('[data-ev-velha]', f).hidden = !velha(p, x); $('[data-rot-nota]', f).textContent = x.d === 'nv' || (x.d === 'nao' && p.classe === 'confirmado') || ct !== null ? a.notaPorque : a.notaOp;
    por($('[data-c=nota]', f), x.nota); por($('[data-c=titulo]', f), x.titulo || $('[data-c=titulo]', f).dataset.origem); por($('[data-c=texto]', f), x.texto || $('[data-c=texto]', f).dataset.origem);
    por($('[data-c=evid]', f), x.evid || (n === p.els.length ? $('[data-c=evid]', f).dataset.origem : medidos(p, x).map(([q]) => q).join('\n'))); por($('[data-c=sev]', f), x.sev);
    const md = $('[data-mudou]', f); md.hidden = !x.mudou.length && !x.misto; md.innerHTML = (x.misto ? `<p>${esc(a.misto(x.misto))}</p>` : '') + x.mudou.map((q) => `<p>${q.reconfirmar ? esc(a.mudou((a.rp[q.anterior.d] || '').toLowerCase())) : esc(a.notaAntiga)}${q.anterior.nota ? ` «${esc(q.anterior.nota)}»` : ''}</p>`).join('');
  }
  function pintarCriterios(cs = critFinais()) {
    const mm = manuais(), f = valor('#fcri'); let feitos = 0, n = 0;
    for (const el of CRIT) {
      const id = el.dataset.c, c = cs.get(id), r = e.criterios[id] || {}, ligados = P.filter((p) => p.criterios.includes(id)), meus = mm.filter((x) => x.criterios.includes(id)), falta = precisaNota(id, c), decidido = c.final !== 'pendiente' && !semDecidir(c); if (decidido) feitos++;
      $$('input[type=radio]', el).forEach((x) => { x.checked = x.value === (r.d || ''); }); por($('textarea', el), r.nota || '');
      if (falta || r.nota) $('.nota', el).hidden = false; $('.nota label', el).textContent = r.d === 'falha' ? a.notaFalha(id) : r.d === 'nv' ? a.notaNv(id) : a.notaSobre(id);
      const erros = c.motivos.filter((x) => /^[GMA]\d+$/.test(x)), dv = $('.deriva', el), txt = c.contradicao ? (c.final === 'falla' ? a.contradiz : a.contradizNv)(c.motivos.map((x) => x.replace(/ \(.*\)$/, '')).join(', ')) : r.d === 'falha' && ligados.length && !descrito(c) && ligados.every((p) => ['nao', 'na'].includes(ler(p).d)) ? a.semErro : !r.d && c.final === 'falla' ? a.ficaFalha(c.motivos.join(', ')) : !r.d && c.final !== 'pendiente' ? `${a.dosTestes} ${c.rotulo}.` : '';
      if (dv.textContent !== txt) dv.textContent = txt; dv.classList.toggle('alerta', c.contradicao || txt === a.semErro);
      const ul = $('.meus', el); ul.hidden = !meus.length; ul.innerHTML = meus.map((x) => `<li><strong>${x.num}</strong> · ${esc(x.titulo || x.prova)} ${x.doAuditor ? `<button type="button" data-a="editar" data-id="${esc(x.id)}">${esc(a.editar)}<span class="oculto"> ${x.num}</span></button> <button type="button" data-a="remover" data-id="${esc(x.id)}">${esc(a.remover)}<span class="oculto"> ${x.num}</span></button>` : ''}</li>`).join('');
      // O critério que se está a decidir não desaparece da lista a meio
      const ok = !f || (f === 'pend' ? !decidido || el.contains(document.activeElement) : el.dataset.est === f); el.hidden = !ok; el.dataset.ok = decidido ? '1' : ''; if (ok) n++;
    }
    $$('.tarefa').forEach((t) => { const l = $$('.crit', t); t.hidden = l.every((x) => x.hidden); $('[data-feitos]', t).textContent = a.feitos(l.filter((x) => x.dataset.ok).length, l.length); if (f && !t.hidden) t.open = true; });
    $('#contac').textContent = a.contaC(n, CRIT.length); $('#nc').textContent = a.deN(feitos, CRIT.length);
  }
  // Um erro que só a ferramenta confirmou ainda não é uma decisão do auditor
  const semDecidir = (c) => c.final === 'falla' && !c.direta && c.motivos.every((x) => { const p = P.find((q) => q.ids.includes(x)); return p && !ler(p).d; });
  // O erro está descrito numa ficha, num teste guiado ou num problema acrescentado
  const descrito = (c) => c.motivos.some((x) => /^[GMA]\d+$/.test(x)) || manuais().some((x) => x.criterios.includes(c.id));
  const precisaNota = (id, c) => { const r = e.criterios[id] || {}; return !r.nota && !c.contradicao && (r.d === 'nv' || (c.final === 'falla' && !descrito(c))); };
  function pintar() {
    const feitos = P.filter((p) => ler(p).d).length, pend = P.find((p) => !ler(p).d), cs = critFinais(), c = $('#comecar');
    $('#np').textContent = a.deN(feitos, P.length); $$('[data-dec]').forEach((x) => { x.innerHTML = selo(ler(porId.get(x.dataset.dec)).d); });
    pintarLista(); pintarCriterios(cs); if (vista === 'rever' && atual) pintarFicha(porId.get(atual)); if (vista === 'final') final(cs);
    const faltaC = [...cs.values()].some((x) => x.final === 'pendiente'); c.textContent = pend ? (feitos ? a.continuar(pend.id) : a.comecar) : faltaC ? a.irCriterios : a.irFinal; c.href = pend ? `#${pend.id}` : faltaC ? '#criterios' : '#final';
  }

  // ---------- navegação
  function mostrar(foco) {
    let h = decodeURIComponent(location.hash.slice(1)); const p = P.find((x) => x.ids.includes(h)), c = /^c-/.test(h) && document.getElementById(h); vista = 'visao';
    if (p) { atual = p.id; vista = 'rever'; } else if (c) vista = 'criterios'; else if (['rever', 'criterios', 'final'].includes(h)) vista = h; else if (h && h !== 'visao') h = '';
    for (const x of ['visao', 'rever', 'criterios', 'final']) $(`#${x}`).hidden = x !== vista;
    $$('#nav a').forEach((x) => { if (x.getAttribute('href') === `#${vista}`) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    FICHAS.forEach((f, id) => { f.hidden = id !== atual; }); if (c && c.hidden) $('#fcri').value = ''; pintar(); if (c) c.closest('details').open = true;
    const nome = vista === 'rever' && atual ? porId.get(atual).codigo : a[vista]; document.title = `${nome} · ${a.titulo} · ${D.projeto}`;
    if ($('.lista')) $('.lista').open = false; // já se escolheu: volta a ver-se só o problema
    if (!foco) return; const t = c ? $('h4', c) : vista === 'rever' && atual ? $('h3', FICHAS.get(atual)) : $(`#${vista} h2`); t.tabIndex = -1; t.focus({ preventScroll: true }); if (c) c.scrollIntoView(); else scrollTo(0, 0);
  }
  const ir = (h) => { if (location.hash === `#${h}`) mostrar(true); else location.hash = h; };

  // ---------- relatório final
  const br = (x) => esc(x).replace(/\n/g, '<br>'), dia = (x) => (x ? x.split('-').reverse().join('/') : ''), pagNomes = (l) => { const fora = D.analisadas.filter((i) => !l.includes(i)), n = D.analisadas.length; return !fora.length ? D.todas : n > 4 && fora.length < 3 && !l.includes(null) ? d.menos(l.length, n, fora.map((i) => D.paginas[i]).join(', ')) : l.map((i) => (i == null ? a.entrePaginas : D.paginas[i])).join(', '); };
  const pagsDe = (p, x) => { const s = new Set(incluidos(p, x).flatMap((o) => (o.pags.length ? o.pags : [null]))); return [...D.analisadas, null].filter((i) => s.has(i)); };
  const doc = () => {
    const l = P.map((p) => ({ p, x: ler(p) })), erros = l.filter(({ p, x }) => x.d === 'erro' || (!x.d && p.classe === 'confirmado' && !x.mudou.length));
    const mm = manuais().map((x) => ({ m: x, sev: x.gravidade, pags: x.pagina === 'todas' ? D.analisadas : x.pagina && x.pagina !== '' ? [Number(x.pagina)] : D.analisadas.length === 1 && x.doAuditor ? D.analisadas : [] }));
    return { l, erros: [...erros.map((q) => ({ ...q, sev: sevDe(q.p, q.x), pags: pagsDe(q.p, q.x) })), ...mm].sort((q, w) => PESO[q.sev] - PESO[w.sev] || w.pags.length - q.pags.length), afastados: l.filter(({ x }) => ['nao', 'na'].includes(x.d)), porVer: l.filter(({ x }) => x.d === 'nv'), porDecidir: l.filter(({ p, x }) => !x.d && !(p.classe === 'confirmado' && !x.mudou.length)) };
  };
  // O que falta para entregar: [texto, destino]
  function faltas(cs, q) {
    const f = [], pend = P.filter((p) => !ler(p).d), cp = [...cs.values()].filter((c) => c.final === 'pendiente' || semDecidir(c)), orfas = V.orfas(D.dados, e);
    if (pend.length) f.push([a.f.problemas(pend.length), pend[0].id]); if (cp.length) f.push([a.f.criterios(cp.length), `c-${cp[0].id}`]);
    for (const { p, x } of q.l) { if ((x.d === 'nv' || (x.d === 'nao' && p.classe === 'confirmado')) && !x.nota) f.push([a.f.notaP(p.codigo), p.id]); if (x.d === 'erro' && contra(p, x) !== null && !x.nota) f.push([a.f.contraP(codigosDe(p, x)), p.id]); if (velha(p, x)) f.push([a.f.evidV(codigosDe(p, x)), p.id]); if (x.d === 'erro' && !x.evid && incluidos(p, x).length && incluidos(p, x).length < p.els.length && !medidos(p, x).length) f.push([a.f.evidP(codigosDe(p, x)), p.id]); if (x.d === 'erro' && !incluidos(p, x).length) f.push([a.f.elementos(p.codigo), p.id]); if (x.d === 'erro' && !x.crits.length) f.push([a.f.crits(p.codigo), p.id]); }
    for (const c of cs.values()) { const el = CRIT.find((x) => x.dataset.c === c.id); if (c.contradicao) f.push([a.f.contra(c.id), `c-${c.id}`]); else if (precisaNota(c.id, c)) f.push([$('.deriva', el).textContent === a.semErro ? a.f.semErro(c.id) : a.f.notaC(c.id), `c-${c.id}`]); }
    for (const x of manuais()) if (x.doAuditor && (!x.titulo || !x.texto || !x.criterios.length)) f.push([a.f.manual(x.num), `c-${x.criterios[0] || CRIT[0].dataset.c}`]); else if (x.doAuditor && !x.pagina && D.analisadas.length > 1) f.push([a.f.pagM(x.num), `c-${x.criterios[0]}`]);
    if (orfas.length) f.push([a.f.orfas(orfas.length), null]); if (!e.auditor) f.push([a.f.auditor, 'auditor']); if (!e.revisto) f.push([a.f.data, 'data']); if (!e.metodo) f.push([a.f.metodo, 'metodo']); return f;
  }
  function final(cs = critFinais()) {
    for (const [id, v] of [['auditor', e.auditor], ['data', e.revisto], ['metodo', e.metodo], ['obs', e.obs]]) por($(`#${id}`), v);
    const q = doc(), f = faltas(cs, q), h = f.length ? `<div class="alerta"><p><strong>${esc(a.falta(f.length))}</strong></p><ul>${f.map(([x, alvo]) => `<li>${alvo ? `<a href="#${esc(alvo)}">${esc(x)}</a>` : `${esc(x)} <button type="button" data-a="orfas">${esc(a.retirar)}</button>`}</li>`).join('')}</ul></div>` : `<p>${esc(a.pronto)}</p>`;
    if ($('#falta').innerHTML !== h) $('#falta').innerHTML = h; documento(cs, q, f.length > 0);
  }
  const div = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : ''), tab = (nome, cols, linhas) => papeis(`<div class="rol" tabindex="0" role="region" aria-label="${esc(nome)}"><table><caption class="oculto">${esc(nome)}</caption><thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => { let i = 0; return l.replace(/<td>/g, () => `<td data-r="${esc(cols[++i])}">`); }).join('')}</tbody></table></div>`);
  const papeis = (h) => h.replace(/<table/g, '<table role="table"').replace(/<(thead|tbody)/g, '<$1 role="rowgroup"').replace(/<tr/g, '<tr role="row"').replace(/<td/g, '<td role="cell"').replace(/<th([^>]*scope="col")/g, '<th role="columnheader"$1').replace(/<th([^>]*scope="row")/g, '<th role="rowheader"$1');
  function documento(cs, q, rascunho) {
    const comEl = $('#todos').checked, lc = [...cs.values()], falha = lc.filter((c) => c.final === 'falla' && !semDecidir(c)), nv = lc.filter((c) => c.final === 'no-verificado'), soCrit = lc.filter((c) => c.final === 'falla' && !descrito(c)), incompleto = q.porDecidir.length > 0 || q.erros.some((x) => x.p && !x.x.d) || lc.some((c) => c.final === 'pendiente'), nP = D.analisadas.length;
    const comFalha = new Set(q.erros.flatMap((x) => (x.p && (x.x.d !== 'erro' || !x.x.crits.length) ? [] : x.pags))); let conc; const incerto = soCrit.length > 0 || q.erros.some((x) => x.m && !x.pags.length);
    if (falha.length) conc = comFalha.has(null) || !comFalha.size ? d.falhaSem(falha.map((c) => c.id).join(', ')) : incerto && comFalha.size < nP ? d.falhaPelo(comFalha.size, nP) : d.falhaN(comFalha.size, nP); else conc = incompleto ? '' : d.semFalhas;
    if (nv.length) conc += ` ${d.naoVer(nv.length, nv.map((c) => c.id).join(', '))}`; if (q.porVer.length) conc += ` ${d.naoVerP(q.porVer.length)}`; if (incompleto) conc = falha.length ? `${conc} ${d.incompleta}` : d.semConclusao;
    const cel = (p, k) => { const x = $(`[data-f=${k}]`, $('template', FICHAS.get(p.id)).content); return x ? x.innerHTML : ''; };
    const anexoC = (s) => (comEl ? s : s.replace(/ ?\((?:lista )?completa (?:no|en el) anexo C\)/g, ` ${d.semLista}`).replace(/ ?(?:A medição está|La medición está) (?:no|en el) anexo C\./g, '').replace(/,? ?(?:no|en el) anexo C/g, ''));
    const nomeDe = ({ p, x, m: k }) => (k ? `${k.num} · ${k.titulo || k.prova}` : `${codigosDe(p, x)} · ${x.titulo || $('[data-c=titulo]', FICHAS.get(p.id)).dataset.origem}`), critsDe = (l) => l.map((c) => esc(D.crit[c])).join('<br>');
    // Com elementos excluídos, «Onde» diz só os que ficam
    const ondeDe = (p, x) => { const l = incluidos(p, x); if (l.length === p.els.length) return anexoC(cel(p, 'onde')); const g = new Map(); for (const o of l) { const k = pagNomes(o.pags.length ? o.pags : [null]); if (!g.has(k)) g.set(k, new Map()); const nm = $('strong', o.li).textContent, y = g.get(k); y.set(nm, (y.get(nm) || 0) + 1); } return `<ul>${[...g].map(([k, v]) => `<li>${esc(k)}: ${[...v].slice(0, 6).map(([y, n]) => esc(d.vezes(y, n))).join(', ')}${v.size > 6 ? `. ${esc(d.maisObs(v.size - 6))}` : ''}</li>`).join('')}</ul>`; };
    // Com elementos excluídos, a evidência da ficha toda já não serve: usa-se a de cada elemento que fica
    const evidDe = (p, x) => { const origem = $('[data-c=evid]', FICHAS.get(p.id)).dataset.origem, m = incluidos(p, x).length < p.els.length ? medidos(p, x) : null, l = x.evid ? x.evid.split('\n') : m ? [...m.slice(0, 8).map(([y, n]) => d.vezes(y, n)), ...(m.length > 8 ? [d.maisObs(m.length - 8)] : [])] : anexoC(origem).split('\n'), h = l.map((y) => y.trim()).filter(Boolean).map(esc); return h.length > 1 ? `<ul>${h.map((y) => `<li>${y}</li>`).join('')}</ul>` : h[0] ? `<p>${h[0]}</p>` : ''; };
    const bloco = (r) => { if (r.m) { const k = r.m; return `<div class="rp"><h4>${esc(nomeDe(r))}</h4>${k.texto ? `<p>${br(k.texto)}</p>` : ''}<dl>${div(a.criterio, critsDe(k.criterios))}${div(a.nSev, esc(a.sev[k.gravidade]))}${div(a.onde, [r.pags.length ? esc(pagNomes(r.pags)) : '', br(k.onde || '')].filter(Boolean).join('. '))}${div(a.verificar, br(k.passos || ''))}${div(a.corrigir, br(k.corrigir || ''))}</dl><p class="sec">${esc(d.encontrado)}.</p>${k.img && V.IMAGEM.test(k.img) ? `<figure><img src="${k.img}" alt="${esc(`${a.nImg.replace(/ \(.*/, '')}: ${k.titulo || k.prova}`)}"></figure>` : ''}</div>`; }
      const { p, x } = r, f = FICHAS.get(p.id), dc = x.d === 'erro'; return `<div class="rp"><h4>${esc(nomeDe(r))}</h4><p>${br(x.texto || $('[data-c=texto]', f).dataset.origem)}</p>${dc ? '' : `<p class="sec">${esc(d.semRev)}</p>`}<dl>${div(a.criterio, critsDe(dc ? x.crits : p.criterios))}${div(a.nSev, esc(a.sev[r.sev]))}${div(d.quem, x.crits.length && x.crits.length < p.criterios.length ? esc(quemDe(p, x)) : cel(p, 'quem'))}${div(a.onde, ondeDe(p, x))}${div(a.evidencia, evidDe(p, x))}${div(a.corrigir, cel(p, 'fix'))}${div(a.programar, cel(p, 'dev'))}${div(d.notaAud, dc && x.nota ? br(x.nota) : '')}${div(d.decididoEm, dc && x.data && x.data !== e.revisto ? dia(x.data) : '')}</dl>${cel(p, 'fig')}</div>`; };
    const linha = (l) => `<tr>${l.map((x, i) => (i ? `<td>${x}</td>` : `<th scope="row">${x}</th>`)).join('')}</tr>`, porPag = D.analisadas.map((i) => [i, q.erros.filter((r) => r.pags.includes(i))]);
    const elementos = q.erros.filter((r) => r.p).map((r) => { const l = new Set(incluidos(r.p, r.x).map((o) => o.n)), c = $('.todos', FICHAS.get(r.p.id)).cloneNode(true); $$('li[data-n]', c).forEach((li) => { if (l.has(`${li.dataset.g} ${li.dataset.k}`)) { li.classList.remove('tirado'); $('.inc', li).remove(); } else li.remove(); }); $$('.gp', c).forEach((g) => { const n = $$('li[data-n]', g).length; if (!n) g.remove(); else $('h5', g).textContent = $('h5', g).textContent.replace(/\(\d+\)$/, `(${n})`); }); return `<h4>${esc(nomeDe(r))}</h4>${$$('.gp', c).map((g) => g.innerHTML).join('')}`; }).join('');
    const topo = ['#incompleta', '#falhadas'].map((s) => ($(s) ? $(s).outerHTML : '')).join('');
    const h = `<h2>${esc(d.titulo)}${rascunho ? ` (${esc(d.rascunho)})` : ''}</h2><p>${esc(D.projeto)}${e.auditor ? ` · ${esc(e.auditor)}` : ''}${e.revisto ? ` · ${dia(e.revisto)}` : ''}</p>${topo}<h3>${esc(d.conclusao)}</h3><p class="veredicto">${conc}</p>${e.obs ? `<p>${br(e.obs)}</p>` : ''}
<h3>${esc(d.resumo)}</h3>${q.erros.length ? `<p>${esc(d.porOnde)}</p>${tab(d.resumo, [a.problema, a.onde, a.nSev, a.criterio], q.erros.map((r) => linha([esc(nomeDe(r)), esc(r.pags.length ? pagNomes(r.pags) : (r.m && r.m.onde) || '—'), esc(a.sev[r.sev]), (r.m ? r.m.criterios : r.x.d ? r.x.crits : r.p.criterios).join('<br>')])))}` : `<p>${esc(d.nenhum)}</p>`}
${q.erros.length && nP > 1 ? `<h3>${esc(d.porPagina)}</h3>${tab(d.porPagina, [a.pagina, a.problema], porPag.map(([i, l]) => linha([esc(D.paginas[i]), l.length ? l.map((r) => esc(r.m ? r.m.num : codigosDe(r.p, r.x))).join('; ') : '—'])))}` : ''}
<h3>${esc(d.aCorrigir(q.erros.length))}</h3>${q.erros.some((x) => x.p && cel(x.p, 'fig')) ? `<p class="sec">${esc(d.capturas)}</p>` : ''}${q.erros.map(bloco).join('') || `<p>${esc(d.nenhum)}</p>`}
${soCrit.length ? `<h3>${esc(d.outros(soCrit.length))}</h3><ul>${soCrit.map((c) => `<li><strong>${esc(D.crit[c.id])}</strong>. ${(e.criterios[c.id] || {}).nota ? br(e.criterios[c.id].nota) : esc(d.semDescricao)}</li>`).join('')}</ul>` : ''}
${q.porDecidir.length ? `<h3>${esc(d.porDecidir(q.porDecidir.length))}</h3><ul>${q.porDecidir.map(({ p }) => `<li>${esc(p.codigo)} · ${esc(p.nome)}</li>`).join('')}</ul>` : ''}
<h3>${esc(d.ambito)}</h3><dl>${div(d.norma, esc(d.normaV))}${div(a.auditor, esc(e.auditor || d.porPreencher))}${div(a.dataRev, dia(e.revisto) || esc(d.porPreencher))}${div(d.analise, esc(D.data))}${div(a.metodo, e.metodo ? br(e.metodo) : esc(d.porPreencher))}${div(a.paginasAn(nP), $('#paginas').innerHTML)}</dl>
<h3>${esc(d.limites)}</h3>${q.porVer.length ? `<ul>${q.porVer.map(({ p, x }) => `<li><strong>${esc(nomeDe({ p, x }))}</strong> (${x.crits.join(', ')}): ${x.nota ? br(x.nota) : esc(d.semMotivo)}</li>`).join('')}</ul>` : ''}${nv.length ? `<ul>${nv.map((c) => `<li><strong>${esc(D.crit[c.id])}</strong>: ${br((e.criterios[c.id] || {}).nota || c.motivos.join(', '))}</li>`).join('')}</ul>` : ''}<p>${esc($('#limites') ? d.limitesX : d.limites0)}</p>${$('#limites') ? $('#limites').innerHTML : ''}
<div class="anexo"><h3>${esc(d.anexo('A', d.aCrit))}</h3>${tab(d.aCrit, [a.criterio, d.resultado, d.motivo], lc.sort((x, y) => x.id.localeCompare(y.id, 'en', { numeric: true })).map((c) => linha([esc(D.crit[c.id]), `<strong>${esc(c.rotulo)}</strong>`, c.direta && !c.contradicao ? [...c.motivos.filter((x) => /^[GMA]\d+$/.test(x)), br((e.criterios[c.id] || {}).nota || '')].filter(Boolean).join('. ') || '—' : esc(c.motivos.join(', ')) || '—'])))}</div>
<h3>${esc(d.anexo('B', d.aAfast))}</h3>${q.afastados.length ? tab(d.aAfast, [d.situacao, a.decisao, d.motivoN], q.afastados.map(({ p, x }) => linha([esc(nomeDe({ p, x })), `${esc(d.rp[x.d])}${x.data ? `<br>${dia(x.data)}` : ''}`, x.nota ? br(x.nota) : esc(d.semMotivo)]))) : `<p>${esc(d.nada)}</p>`}
${comEl && elementos ? `<div class="anexo vercod"><h3>${esc(d.anexo('C', d.aElem))}</h3>${elementos}</div>` : ''}
<h3>${esc(d.anexo(comEl && elementos ? 'D' : 'C', d.aFerr))}</h3><p>${esc(D.ferramentas)}</p>`;
    const r = $('#relatorio'); r.innerHTML = h; $$('a[href^="#"]', r).forEach((x) => x.replaceWith(...x.childNodes)); $$('[id]', r).forEach((x) => x.removeAttribute('id')); $$('.js,[data-inc]', r).forEach((x) => x.remove());
  }

  // ---------- problema acrescentado pelo auditor
  let editar = null, img = null, origem = null, aLer = Promise.resolve();
  function abrirNovo(crit, x, botao) {
    editar = x || null; origem = botao; img = x ? x.img : null; const v = x || { titulo: '', texto: '', criterios: [crit], pagina: D.analisadas.length === 1 ? String(D.analisadas[0]) : '', onde: '', corrigir: '', gravidade: 'media' };
    for (const [k, c] of [['titulo', 'titulo'], ['texto', 'texto'], ['pag', 'pagina'], ['onde', 'onde'], ['fix', 'corrigir'], ['sev', 'gravidade']]) $(`#q-${k}`).value = v[c]; $('#q-crit').value = v.criterios[0] || crit; $('#q-img').value = ''; $('#q-msg').textContent = ''; verImg(); $('#novo').showModal();
  }
  const verImg = () => { $('#q-ver').innerHTML = img ? `<img src="${img}" alt=""><button type="button" data-a="tirarimg">${esc(a.tirarImg)}</button>` : ''; };
  async function porImagem(f) {
    try { const b = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); img = c.toDataURL('image/jpeg', 0.82); $('#q-msg').textContent = ''; verImg(); } catch (x) { $('#q-msg').textContent = a.imgMa; }
  }
  $('#novo form').addEventListener('submit', async () => {
    const ed = editar; await aLer; // a captura pode ainda estar a ser lida
    const v = (k) => $(`#q-${k}`).value.trim(), x = { id: ed ? ed.id : `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, titulo: v('titulo'), texto: v('texto'), criterios: [v('crit')], pagina: v('pag'), onde: v('onde'), corrigir: v('fix'), gravidade: v('sev'), img };
    if (ed) e.manuais = e.manuais.map((q) => (q.id === x.id ? x : q)); else e.manuais.push(x); mudou(); pintar(); dizer(a.pGuardado);
  });
  $('#novo').addEventListener('close', () => { if (origem && origem.isConnected) origem.focus(); });

  // ---------- cópias e ficheiros
  const slug = (D.projeto.replace(/^https?:\/\//, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'site').slice(0, 60);
  const carimbo = () => { const h = new Date(); return `${V.hoje()}-${String(h.getHours()).padStart(2, '0')}${String(h.getMinutes()).padStart(2, '0')}`; };
  function baixar(nome, texto, tipo) { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob([texto], { type: tipo })); x.download = nome; document.body.append(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(x.href), 60000); }
  const quantas = (x) => Object.values(x.decisoes).filter((q) => q.d).length + Object.values(x.criterios).filter((q) => q.d).length + Object.values(x.testes).filter((q) => q.r).length + x.manuais.length, temAlgo = (x) => quantas(x) > 0 || !!(x.auditor || x.metodo || x.obs) || [...Object.values(x.decisoes), ...Object.values(x.criterios), ...Object.values(x.testes)].some((q) => q.nota);
  async function abrirCopia(f) {
    let n; try { const j = JSON.parse(await f.text()); n = V.limpar(j, ID); if (n.chave !== D.dados.chave && j.auditoria !== ID) return dizer(a.copiaOutra); } catch (x) { return dizer(a.copiaMa); }
    if (!temAlgo(n)) return dizer(a.copiaMa); if (temAlgo(e) && !confirm(a.substituir(quantas(e), quantas(n)))) return undefined;
    anterior = e; e = V.migrar(n, D.dados); e.chave = D.dados.chave; mudou(); pintar(); $('#msg').innerHTML = `${esc(a.copiaAberta(quantas(e)))} <button type="button" data-a="anular">${esc(a.anular)}</button>`; return undefined;
  }
  function htmlFinal() {
    const r = $('#relatorio').cloneNode(true), n = `${d.titulo}${$('#falta .alerta') ? ` (${d.rascunho})` : ''} · ${D.projeto}`, corpo = r.innerHTML.replace(/<(\/?)h([2-5])\b/g, (q, f, k) => `<${f}h${k - 1}`);
    return `<!DOCTYPE html>\n<html lang="${document.documentElement.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(n)}</title><style>${$('style').textContent}</style></head><body><main class="larg" id="relatorio">${corpo}</main></body></html>`;
  }

  // ---------- ações
  const marcarEvid = (p, v) => { const n = incluidos(p).length; p.ids.forEach((id) => V.decidir(e, G.get(id), 'evidN', v ? n : undefined)); };
  const daFicha = (el) => { const f = el.closest('.ficha'); return f && porId.get(f.id); }, doCrit = (el) => { const c = el.closest('.crit'); return c && c.dataset.c; };
  document.addEventListener('change', (ev) => {
    const el = ev.target, p = daFicha(el), c = doCrit(el);
    if (p && el.type === 'radio') { gravarDecisao(p, { ...ler(p), d: el.value, novo: true }); pintar(); }
    else if (p && 'inc' in el.dataset) { const x = ler(p), li = el.closest('li'), { n } = p.els.find((o) => o.li === li); if (el.checked) x.fora.delete(n); else x.fora.add(n); gravarDecisao(p, x); pintar(); }
    else if (p && el.dataset.crit) { const x = ler(p); x.crits = $$('[data-crit]', FICHAS.get(p.id)).filter((q) => q.checked).map((q) => q.dataset.crit); gravarDecisao(p, x); pintar(); }
    else if (c && el.type === 'radio') { e.criterios[c] = { nota: '', ...e.criterios[c], d: el.value, data: V.hoje() }; mudou(); pintar(); }
    else if (['fpag', 'fest', 'fdec'].includes(el.id)) pintarLista(); else if (el.id === 'fcri') pintarCriterios(); else if (el.id === 'todos') final();
    else if (el.id === 'abrir' && el.files[0]) { const f = el.files[0]; abrirCopia(f).then(() => { el.value = ''; }); } else if (el.id === 'q-img' && el.files[0]) aLer = porImagem(el.files[0]);
    else if (el.id === 'data') { e.revisto = el.value; mudou(); final(); } else if (['auditor', 'metodo', 'obs'].includes(el.id)) final(); // só ao sair do campo: não se anuncia a cada tecla
  });
  document.addEventListener('input', (ev) => {
    const el = ev.target, p = daFicha(el), c = doCrit(el), k = el.dataset.c;
    if (p && ['nota', 'titulo', 'texto', 'evid', 'sev'].includes(k)) { const v = el.dataset.origem === el.value ? '' : el.value; if (k === 'nota') p.ids.forEach((id) => V.decidir(e, G.get(id), 'nota', v)); else p.ids.forEach((id) => V.decidir(e, G.get(id), k, v)); if (k === 'evid') marcarEvid(p, v); mudou(); if (k === 'evid') pintarFicha(p); }
    else if (c && el.tagName === 'TEXTAREA') { e.criterios[c] = { d: '', ...e.criterios[c], nota: el.value }; mudou(); } else if (['auditor', 'metodo', 'obs'].includes(el.id)) { e[el.id] = el.value; mudou(); }
  });
  $('#novo').addEventListener('paste', (ev) => { const f = [...(ev.clipboardData || {}).files || []].find((x) => /^image\//.test(x.type)); if (f) { ev.preventDefault(); aLer = porImagem(f); } });
  document.addEventListener('click', (ev) => {
    const lk = ev.target.closest('#falta a'); if (lk && ['#auditor', '#data', '#metodo'].includes(lk.getAttribute('href'))) { ev.preventDefault(); $(lk.getAttribute('href')).focus(); return; }
    const li = ev.target.closest('.lista a[data-id]'); if (li && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { ev.preventDefault(); ir(li.dataset.id); return; } // também quando é o problema já aberto
    const b = ev.target.closest('button[data-a]'); if (!b) return; const q = b.dataset.a, p = daFicha(b), c = doCrit(b), l = visiveis(), i = l.findIndex((x) => x.id === atual);
    if (q === 'ant') ir(l[(i + l.length - 1) % l.length].id); else if (q === 'seg') ir(l[(i + 1) % l.length].id);
    else if (q === 'pend') { const r = [...l.slice(i + 1), ...l.slice(0, i)].find((x) => !ler(x).d); ir(r ? r.id : ler(porId.get(atual)).d ? 'criterios' : atual); }
    else if (q === 'limpar' && p) { gravarDecisao(p, { ...ler(p), d: '', fora: new Set(), crits: p.criterios }); pintar(); } else if (q === 'limpar' && c) { e.criterios[c] = { ...e.criterios[c], nota: (e.criterios[c] || {}).nota || '', d: '' }; delete e.criterios[c].data; mudou(); pintar(); }
    else if (q === 'evid') { marcarEvid(p, true); mudou(); pintar(); $('[data-c=nota]', FICHAS.get(p.id)).focus(); }
    else if (q === 'cod') { const x = b.closest('details'); b.setAttribute('aria-pressed', x.classList.toggle('vercod')); } else if (q === 'nota') { const x = $('.nota', b.closest('.crit')); x.hidden = false; $('textarea', x).focus(); }
    else if (q === 'novo') abrirNovo(c, null, b); else if (q === 'editar') abrirNovo(c, e.manuais.find((x) => x.id === b.dataset.id), b); else if (q === 'fechar') $('#novo').close(); else if (q === 'tirarimg') { img = null; verImg(); $('#q-img').focus(); }
    else if (q === 'remover' && confirm(a.removerX)) { const cr = b.closest('.crit'); e.manuais = e.manuais.filter((x) => x.id !== b.dataset.id); mudou(); pintar(); dizer(a.pRemovido); $('[data-a=novo]', cr).focus(); }
    else if (q === 'media') { const f = D.media.filter((x) => !(e.criterios[x] || {}).d && critFinais().get(x).final === 'pendiente'); f.forEach((x) => { e.criterios[x] = { nota: '', ...e.criterios[x], d: 'na', data: V.hoje() }; }); mudou(); pintar(); dizer(a.semMediaOk(f.length)); }
    else if (q === 'tirar') { for (const x of ['#fpag', '#fest', '#fdec']) $(x).value = ''; pintarLista(); $('h3', FICHAS.get(atual)).focus(); } else if (q === 'orfas') { V.orfas(D.dados, e).forEach((x) => { delete e.decisoes[x.chave]; }); mudou(); pintar(); }
    else if (q === 'copia') gravar().then(() => { baixar(`revisao-${slug}-${carimbo()}.json`, JSON.stringify(e, null, 1), 'application/json'); dizer(a.copiaGuardada); }); else if (q === 'anular' && anterior) { e = anterior; anterior = null; mudou(); pintar(); dizer(a.anulado); }
    else if (q === 'recarregar') { sujo = false; location.reload(); } else if (q === 'html') { final(); baixar(`${$('#falta .alerta') ? 'rascunho' : 'relatorio'}-${slug}-${carimbo()}.html`, htmlFinal(), 'text/html'); dizer(a.feito); } else if (q === 'imprimir') { final(); print(); }
  });
  $('.salto').addEventListener('click', (ev) => { ev.preventDefault(); $('#conteudo').focus(); }); // não muda de vista
  addEventListener('hashchange', () => mostrar(true));

  $$('.js').forEach((x) => { x.hidden = false; });
  P.forEach(pintarFicha); alerta(); mostrar(!!location.hash); self.__pronto = true;
})();
