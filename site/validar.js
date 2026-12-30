'use strict';
(async () => {
  const V = window.Validacao, { esc } = V, $ = (s, r = document) => r.querySelector(s);
  // Sem auditoria no endereço, a checklist funciona sozinha
  const manual = !new URLSearchParams(location.search).get('auditoria');
  const id = manual ? V.SO_MANUAL : new URLSearchParams(location.search).get('auditoria');
  const parar = (m) => { $('#projeto').textContent = m; $('#projeto').className = 'mensagem erro'; };
  if (!/^[\w-]+$/.test(id)) return parar('Escolha primeiro uma auditoria na página inicial.');
  $('#voltar').href = manual ? './' : `./?auditoria=${id}`;

  // No GitHub os relatórios estão em relatorios/; no computador, em historico/
  let base, dados, testes, e, lida = null;
  if (manual) { try { dados = { manual: true, proyecto: '', idioma: 'es', paginas: [], patrones: [], criterios: await (await fetch('criterios.json')).json() }; } catch (x) { return parar('Não foi possível ler os critérios. Recarregue a página.'); } } else for (const b of [`relatorios/${id}/`, `historico/${id}/`]) { try { const r = await fetch(`${b}validacao.json`, { cache: 'no-store' }); if (r.ok) { dados = await r.json(); base = b; break; } } catch (x) { /* tenta o outro */ } }
  if (!dados) return parar('Esta auditoria não existe ou foi feita com uma versão anterior do kit. Repita a auditoria para fazer os testes manuais.');
  try { testes = await (await fetch('testes.json')).json(); if (manual) testes = testes.filter((t) => !['T01', 'T02'].includes(t.id)); /* só confirmam a auditoria automática */ } catch (x) { return parar('Não foi possível ler a lista de testes. Recarregue a página.'); }
  try { const g = await V.armazem.ler(id); e = g ? V.migrar(V.limpar(g, id), dados) : V.vazio(id); lida = V.versaoDe(g); /* se a leitura falhar, fica null e nada é escrito por cima */ } catch (x) { e = V.vazio(id); $('#alerta').textContent = 'Este navegador não deixa guardar as anotações. Guarde uma cópia de segurança antes de fechar.'; }
  if (dados.chave) e.chave = dados.chave; // a cópia feita aqui também abre no relatório do auditor
  let idioma = manual ? e.idioma : dados.idioma; const relatorio = `${base}informe-${idioma}.html`;
  if (manual) {
    $('#projeto').textContent = 'Checklist sem auditoria automática. Se depois fizer a auditoria do mesmo site, pode levar estas anotações para lá.';
    $('#so-manual').hidden = false; $('#sec-decisoes').hidden = true; $('#parte-decisoes').hidden = true; $('#t-final').textContent = '2. Relatório final'; $('#final-texto').textContent = 'Junta os testes manuais e os erros que apontou.';
  } else {
    $('#projeto').innerHTML = `<strong>${esc(dados.proyecto)}</strong> · <a href="${relatorio}">Ver o relatório automático</a>`;
    document.title = `Testes manuais · ${dados.proyecto}`;
    if (dados.incompleta) { $('#incompleta').textContent = 'Auditoria automática incompleta: algumas análises falharam ou não terminaram. Veja o aviso no início do relatório antes de decidir.'; $('#incompleta').hidden = false; }
  }

  // ---------- guardar
  let relogio = null, sujo = false, conflito = false, sair = false, fila = Promise.resolve();
  const reg = (tid) => (e.testes[tid] = e.testes[tid] || { r: '', erros: [], nota: '' });
  // Uma gravação de cada vez; devolve false se as anotações não ficaram guardadas
  const gravar = () => (fila = fila.then(gravarJa));
  async function gravarJa() {
    clearTimeout(relogio); relogio = null; if (conflito) return false; if (!sujo) return true; sujo = false; e.atualizado = new Date().toISOString();
    try {
      const r = await V.armazem.gravar(e, lida); if (r.conflito) { sujo = true; avisarConflito(); return false; }
      lida = r.versao; $('#guardado').textContent = `Guardado neste navegador às ${new Date().toLocaleTimeString('pt-PT', { timeStyle: 'short' })}.`; $('#alerta').textContent = ''; return true;
    } catch (x) { sujo = true; $('#alerta').textContent = 'Não foi possível guardar neste navegador. Guarde já uma cópia de segurança.'; return false; }
  }
  // Outro separador gravou entretanto: não se escreve por cima
  function avisarConflito() {
    conflito = true; $('#guardado').textContent = 'As últimas alterações não estão guardadas.';
    $('#alerta').textContent = 'Esta checklist foi alterada noutro separador. Para não apagar essas anotações, as deste separador deixaram de ser guardadas.';
    $('#conflito').hidden = false;
  }
  $('#conflito-copia').addEventListener('click', () => guardarCopia());
  $('#conflito-recarregar').addEventListener('click', () => confirmar('Recarregar a página?', 'Mostra as anotações do outro separador. As alterações deste separador que não foram guardadas perdem-se, a não ser que guarde primeiro uma cópia.', 'Recarregar', () => { sair = true; location.reload(); }));
  function mudou() { sujo = true; clearTimeout(relogio); relogio = setTimeout(gravar, 400); contas(); }
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gravar(); });
  addEventListener('beforeunload', (ev) => { if (sujo && !sair) { gravar(); ev.preventDefault(); } });

  const fases = [...new Set(testes.map((t) => t.fase.pt))];
  function contas() {
    const n = V.contar(dados, testes, e);
    $('#progresso').textContent = `${n.feitos} de ${n.testes} testes feitos · ${n.falhas} com falhas · ${n.erros} ${n.erros === 1 ? 'erro apontado' : 'erros apontados'}${manual ? '' : ` · ${n.decididos} de ${n.decisoes} resultados decididos`}`;
    const f = n.testes - n.feitos, d = n.decisoes - n.decididos;
    $('#final-estado').textContent = f || d ? `Ainda faltam ${f} testes${manual ? '' : ` e ${d} decisões`}. Pode gerar o relatório agora: esses critérios aparecem como pendentes.` : n.reconfirmar ? `Há ${n.reconfirmar} ${n.reconfirmar === 1 ? 'decisão ou nota' : 'decisões ou notas'} a reconfirmar. Os critérios com decisões por reconfirmar aparecem como pendentes.` : manual ? 'Todos os testes estão feitos.' : 'Todos os testes e decisões estão feitos.';
    fases.forEach((x, i) => { const l = testes.filter((t) => t.fase.pt === x); $(`#conta-${i}`).textContent = `(${l.filter((t) => V.teste(e, t.id).r).length} de ${l.length})`; });
  }

  // ---------- testes
  const R = [['', 'Por testar'], ['passa', 'Passa'], ['falha', 'Falha'], ['na', 'Não se aplica']];
  const nomeCrit = (i) => { const c = dados.criterios.find((q) => q.id === i); return c ? `${i} ${c.nombre.pt}` : i; };
  const radios = (nome, ops, v) => `<div class="opcoes">${ops.map(([k, r]) => `<div class="opcao"><input type="radio" id="${nome}-${k || 'x'}" name="${nome}" value="${k}"${k === v ? ' checked' : ''}><label for="${nome}-${k || 'x'}">${r}</label></div>`).join('')}</div>`;
  function htmlErro(t, x, i) {
    const p = `${t.id}-${x.id}`;
    return `<div class="erro-manual" role="group" aria-labelledby="${p}-h" data-erro="${x.id}"><h5 id="${p}-h">Erro ${i + 1}</h5>
      <div class="campo"><label for="${p}-t">O que está mal</label><textarea id="${p}-t" data-c="titulo" rows="2" maxlength="${V.LIMITE_TEXTO}">${esc(x.titulo)}</textarea></div>
      <div class="campo"><label for="${p}-o">Onde (página e elemento)</label><input type="text" id="${p}-o" data-c="onde" maxlength="${V.LIMITE_TEXTO}" value="${esc(x.onde)}"></div>
      <div class="campo"><label for="${p}-p">Como repetir (opcional)</label><textarea id="${p}-p" data-c="passos" rows="2" maxlength="${V.LIMITE_TEXTO}">${esc(x.passos)}</textarea></div>
      ${t.criterios.length > 1 ? `<fieldset><legend>Critérios que falham</legend><div class="opcoes">${t.criterios.map((c) => `<div class="opcao"><input type="checkbox" id="${p}-${c}" data-crit="${c}"${x.criterios.includes(c) ? ' checked' : ''}><label for="${p}-${c}">${esc(nomeCrit(c))}</label></div>`).join('')}</div><p class="ajuda">Se não escolher nenhum, contam todos.</p></fieldset>` : ''}
      <div class="campo"><label for="${p}-g">Gravidade</label><select id="${p}-g" data-c="gravidade">${[['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']].map(([k, r]) => `<option value="${k}"${k === x.gravidade ? ' selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="campo"><label for="${p}-i">Captura de ecrã (opcional)</label><p class="ajuda" id="${p}-ia">Escolha um ficheiro ou cole a imagem em «O que está mal».</p><input type="file" id="${p}-i" data-img accept="image/*" aria-describedby="${p}-ia"><div data-ver>${x.img ? htmlImg(x, i) : ''}</div></div>
      <button type="button" class="botao secundario pequeno" data-tirar-erro>Remover erro ${i + 1}<span class="visualmente-oculto"> de ${esc(t.nome.pt)}</span></button></div>`;
  }
  const htmlImg = (x, i) => `<img src="${x.img}" alt="Captura do erro ${i + 1}"><button type="button" class="botao secundario pequeno" data-tirar-img>Remover captura</button>`;
  const desenharErros = (t) => { $(`#erros-${t.id}`).innerHTML = V.teste(e, t.id).erros.map((x, i) => htmlErro(t, x, i)).join(''); };
  function desenharTestes() {
    $('#testes').innerHTML = fases.map((f, i) => `<div class="grupo" data-fase="${i}"><h3>${esc(f)} <span id="conta-${i}"></span></h3>${testes.filter((t) => t.fase.pt === f).map((t) => { const r = V.teste(e, t.id); return `<fieldset class="teste ${r.r}" data-teste="${t.id}"><legend><h4>${esc(t.nome.pt)}</h4></legend>
      <p><strong>Como testar:</strong> ${esc(t.como)}</p><p><strong>Deve acontecer:</strong> ${esc(t.esperado)}</p>
      <p class="ajuda">${t.criterios.length ? `Critérios: ${t.criterios.map((c) => esc(nomeCrit(c))).join('; ')}. ` : ''}${manual ? '' : t.relatorio === 'Só manual' ? 'Só teste manual.' : ['Teclado', 'NVDA', 'Leitor de ecrã virtual'].includes(t.relatorio) ? `Lista completa no Excel: folha «${esc(t.relatorio)}».` : `No relatório: ${esc(t.relatorio)}.`}</p>
      ${radios(`r-${t.id}`, R, r.r)}
      <div id="erros-${t.id}">${r.erros.map((x, j) => htmlErro(t, x, j)).join('')}</div>
      <button type="button" class="botao secundario pequeno" data-novo-erro>Apontar erro<span class="visualmente-oculto"> em ${esc(t.nome.pt)}</span></button>
      <div class="campo"><label for="nota-${t.id}">Nota (opcional)</label><textarea class="nota" id="nota-${t.id}" data-nota rows="1" maxlength="${V.LIMITE_TEXTO}">${esc(r.nota)}</textarea></div></fieldset>`; }).join('')}</div>`).join('');
  }
  const doTeste = (el) => { const f = el.closest('[data-teste]'); return f && testes.find((t) => t.id === f.dataset.teste); };
  const doErro = (el) => { const b = el.closest('[data-erro]'); return b && V.teste(e, doTeste(el).id).erros.find((x) => x.id === b.dataset.erro); };
  const pagina1 = (dados.paginas.find((p) => !p.falha) || {}).url || '';
  function novoErro(t) { const r = reg(t.id); r.erros.push({ id: `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, titulo: '', onde: dados.paginas.length === 1 ? pagina1 : '', passos: '', criterios: [], gravidade: 'media', img: null }); desenharErros(t); return r.erros[r.erros.length - 1]; }
  function marcar(t, v) { const r = reg(t.id); r.r = v; $(`[data-teste="${t.id}"]`).className = `teste ${v}`; const b = $(`#r-${t.id}-${v || 'x'}`); if (!b.checked) b.checked = true; }

  $('#testes').addEventListener('change', async (ev) => {
    const a = ev.target, t = doTeste(a); if (!t) return;
    if (a.type === 'radio') { marcar(t, a.value); if (a.value === 'falha' && !reg(t.id).erros.length) novoErro(t); mudou(); }
    else if (a.dataset.crit) { const x = doErro(a); x.criterios = t.criterios.filter((c) => (c === a.dataset.crit ? a.checked : x.criterios.includes(c))); mudou(); }
    else if (a.dataset.c === 'gravidade') { doErro(a).gravidade = a.value; mudou(); }
    else if ('img' in a.dataset && a.files[0]) { await porImagem(a, a.files[0]); a.value = ''; }
  });
  $('#testes').addEventListener('input', (ev) => { const a = ev.target, t = doTeste(a); if (!t) return; if ('nota' in a.dataset) { reg(t.id).nota = a.value; mudou(); } else if (a.dataset.c && a.dataset.c !== 'gravidade') { doErro(a)[a.dataset.c] = a.value; mudou(); } });
  $('#testes').addEventListener('paste', (ev) => { const f = [...(ev.clipboardData || {}).files || []].find((x) => /^image\//.test(x.type)); if (f && ev.target.closest('[data-erro]')) { ev.preventDefault(); porImagem(ev.target, f); } });
  $('#testes').addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return; const t = doTeste(b);
    if ('novoErro' in b.dataset) { marcar(t, 'falha'); const x = novoErro(t); mudou(); $(`#${t.id}-${x.id}-t`).focus(); }
    else if ('tirarImg' in b.dataset) { doErro(b).img = null; const c = b.closest('.campo'); $('[data-ver]', c).innerHTML = ''; $('input', c).focus(); mudou(); }
    else if ('tirarErro' in b.dataset) { const x = doErro(b); const tirar = () => { const r = reg(t.id); r.erros = r.erros.filter((y) => y !== x); desenharErros(t); mudou(); $(`[data-teste="${t.id}"] [data-novo-erro]`).focus(); }; if (V.preenchido(x)) confirmar('Remover este erro?', 'O texto e a captura são apagados.', 'Remover', tirar); else tirar(); }
  });

  // Reduz a captura para o relatório não ficar enorme
  async function porImagem(el, f) {
    const x = doErro(el), bloco = el.closest('[data-erro]');
    try {
      const m = await createImageBitmap(f); const k = Math.min(1, 1600 / Math.max(m.width, m.height)); const c = document.createElement('canvas'); c.width = Math.round(m.width * k); c.height = Math.round(m.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(m, 0, 0, c.width, c.height);
      x.img = c.toDataURL('image/jpeg', 0.82); $('[data-ver]', bloco).innerHTML = htmlImg(x, [...bloco.parentElement.children].indexOf(bloco)); $('#alerta').textContent = ''; mudou();
    } catch (er) { $('#alerta').textContent = 'Não foi possível ler esta imagem. Use um ficheiro PNG ou JPEG.'; }
  }

  // O filtro só se aplica quando é escolhido: um teste não desaparece no momento em que o marca
  $('#mostrar').addEventListener('change', () => {
    const v = $('#mostrar').value; let n = 0;
    document.querySelectorAll('[data-teste]').forEach((f) => { const r = V.teste(e, f.dataset.teste).r; f.hidden = v === 'fazer' ? !!r : v === 'falha' ? r !== 'falha' : false; if (!f.hidden) n++; });
    document.querySelectorAll('[data-fase]').forEach((f) => { f.hidden = ![...f.querySelectorAll('[data-teste]')].some((x) => !x.hidden); });
    $('#filtro-estado').textContent = `${n} ${n === 1 ? 'teste visível' : 'testes visíveis'}.`;
  });

  // ---------- decisões
  const DEC = { erro: 'É erro', nao: 'Não é erro', na: 'Não se aplica', nv: 'Não verificado', '': 'sem decisão' };
  const antiga = (a) => `Decisão anterior: <strong>${DEC[a.d || '']}</strong>.${a.nota ? ` Nota anterior: <span style="white-space:pre-line">${esc(a.nota)}</span>` : ''}`;
  // Decisões que deixaram de se aplicar: o padrão mudou (fica no próprio bloco) ou já não existe (só na lista)
  function desenharReconfirmar() {
    const mudadas = dados.patrones.filter((g) => { const d = V.decisaoDe(e, g); return d.reconfirmar || d.notaAntiga; }), soltas = V.orfas(dados, e), n = mudadas.length + soltas.length;
    $('#reconfirmar').innerHTML = !n ? '' : `<div class="aviso"><h3 id="t-reconfirmar" tabindex="-1">Decisões e notas a reconfirmar (${n})</h3><p>Os resultados automáticos mudaram depois destas decisões e notas. As decisões antigas não contam: os critérios ficam pendentes até decidir outra vez.</p>
      <ul>${mudadas.map((g) => `<li><a href="#d-${g.id}">${g.id} · ${esc(g.nombre.pt)}</a>${V.decisaoDe(e, g).notaAntiga ? ' (só tinha uma nota)' : ''}: os elementos afetados mudaram.</li>`).join('')}${soltas.map((o) => `<li>${esc(o.rotulo)}${o.nome ? ` · ${esc(o.nome.pt)}` : ''}${o.criterios.length ? ` (${o.criterios.map((c) => esc(nomeCrit(c))).join('; ')})` : ''}: já não corresponde a nenhum resultado. ${antiga(o)} <button type="button" class="botao secundario pequeno" data-retirar="${esc(o.chave)}">Retirar da lista<span class="visualmente-oculto">: ${esc(o.rotulo)}</span></button></li>`).join('')}</ul></div>`;
  }
  $('#reconfirmar').addEventListener('click', (ev) => { const b = ev.target.closest('[data-retirar]'); if (b) confirmar('Retirar esta decisão?', 'A decisão e a nota antigas são apagadas. O critério deixa de ficar pendente por causa delas.', 'Retirar', () => { delete e.decisoes[b.dataset.retirar]; desenharReconfirmar(); mudou(); ($('#t-reconfirmar') || $('#t-decisoes')).focus(); }); });
  function desenharDecisoes() {
    desenharReconfirmar();
    // Contam-se códigos G: no relatório, uma ficha pode juntar vários
    const alarme = (g) => g.classe === 'alarme';
    const bloco = (titulo, l) => `<h3>${titulo} (${l.length} ${l.length === 1 ? 'código' : 'códigos'})</h3>${l.length ? l.map((g) => { const d = V.decisaoDe(e, g); const conf = g.estado === 'confirmado'; return `<fieldset class="teste" id="d-${g.id}" tabindex="-1" data-decisao="${g.id}"><legend><h4>${g.id} · ${esc(g.nombre.pt)}</h4></legend>
      <p class="ajuda">Critérios: ${g.criterios.map((c) => esc(nomeCrit(c))).join('; ')}. Elementos: ${g.veces}.${g.classe === 'forte' ? ' Indício forte.' : ''}</p><p><a href="${relatorio}#t-${g.id}">Ver ${g.id} no relatório</a></p>
      ${d.anterior ? `<p class="aviso">${d.reconfirmar || d.notaAntiga ? `<span data-reconf><strong>A reconfirmar:</strong> os elementos afetados mudaram depois ${d.reconfirmar ? 'da decisão' : 'da nota'}. </span>` : ''}${antiga(d.anterior)}</p>` : ''}
      ${radios(`d-${g.id}`, conf ? [['', 'Sem decisão (conta como erro)'], ['erro', 'É erro'], ['nao', 'Não é erro'], ['na', 'Não se aplica'], ['nv', 'Não verificado']] : [['', 'Por decidir'], ['erro', 'É erro'], ['nao', 'Não é erro'], ['na', 'Não se aplica'], ['nv', 'Não verificado']], d.reconfirmar && conf ? null : d.d)}
      <div class="campo"><label for="dn-${g.id}">Nota (opcional)</label><textarea class="nota" id="dn-${g.id}" rows="1" maxlength="${V.LIMITE_TEXTO}">${esc(d.nota)}</textarea></div></fieldset>`; }).join('') : '<p>Nenhum.</p>'}`;
    $('#decisoes').innerHTML = bloco('Por confirmar', dados.patrones.filter((g) => g.estado === 'validar' && !alarme(g))) + (dados.patrones.some(alarme) ? bloco('Prováveis falsos alarmes', dados.patrones.filter(alarme)) : '') + bloco('Problemas confirmados pela ferramenta', dados.patrones.filter((g) => g.estado === 'confirmado'));
  }
  $('#decisoes').addEventListener('input', (ev) => { const f = ev.target.closest('[data-decisao]'); if (!f) return; const g = dados.patrones.find((x) => x.id === f.dataset.decisao); V.decidir(e, g, ev.target.type === 'radio' ? 'd' : 'nota', ev.target.value); const r = $('[data-reconf]', f); if (r) { const x = V.decisaoDe(e, g); if (!x.reconfirmar && !x.notaAntiga) r.remove(); } desenharReconfirmar(); mudou(); });

  // ---------- relatório final
  const nome = manual ? 'testes-manuais' : `auditoria-final-${id}`;
  function descarregar(blob, n) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = n; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  const paraDados = (b) => new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = () => no(l.error); l.readAsDataURL(b); });
  async function htmlFinal() {
    if (manual) { dados.proyecto = e.projeto; return V.paginaManual(dados, testes, e, idioma); }
    const r = await fetch(relatorio); if (!r.ok) throw new Error(`erro ${r.status}`);
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    // Um só ficheiro: as capturas passam para dentro do HTML
    const cache = new Map();
    for (const i of doc.querySelectorAll('img[src^="evidencias/"]')) {
      const s = i.getAttribute('src');
      try { if (!cache.has(s)) { const q = await fetch(base + s); if (!q.ok) throw new Error(); cache.set(s, await paraDados(await q.blob())); } i.src = cache.get(s); i.removeAttribute('loading'); } catch (x) { /* fica o texto alternativo */ }
      const a = i.closest('a'); if (a && /^evidencias\//.test(a.getAttribute('href') || '')) a.replaceWith(...a.childNodes);
    }
    // As vistas ampliadas não vão no ficheiro: ficam sem ligação
    for (const a of doc.querySelectorAll('a[href^="evidencias/"]')) a.replaceWith(...a.childNodes);
    // A validação manual entra antes das secções numeradas
    V.juntarAoRelatorio(doc, dados, testes, e, idioma);
    return `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`;
  }
  const carregarScript = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('não foi possível carregar o Excel')); document.head.append(s); });
  async function tarefa(b, feito, fn) {
    const av = $('#final-aviso'); if (b.getAttribute('aria-disabled')) return; b.setAttribute('aria-disabled', 'true'); av.className = ''; av.textContent = 'A preparar o relatório…';
    try { await gravar(); await fn(); av.textContent = feito; } catch (x) { av.className = 'mensagem erro'; av.textContent = `Não foi possível criar o relatório (${x.message}). Recarregue a página e tente outra vez.`; } finally { b.removeAttribute('aria-disabled'); }
  }
  $('#final-html').addEventListener('click', (ev) => tarefa(ev.currentTarget, 'Relatório HTML transferido.', async () => descarregar(new Blob([await htmlFinal()], { type: 'text/html' }), `${nome}.html`)));
  const imprimir = async (anexos) => {
    const antigo = $('#impressao'); if (antigo) antigo.remove();
    const f = document.createElement('iframe'); f.id = 'impressao'; f.title = 'Relatório para impressão'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.style.cssText = 'position:fixed;left:-10000px;width:1000px;height:800px;border:0';
    f.src = URL.createObjectURL(new Blob([await htmlFinal()], { type: 'text/html' })); document.body.append(f);
    await new Promise((ok) => { f.onload = ok; });
    if (anexos && !f.contentDocument.querySelector('.so-anexos')) { f.remove(); throw new Error('esta auditoria é anterior aos anexos separados: «Guardar como PDF» traz tudo'); }
    f.contentDocument.body.classList.toggle('pdf-anexos', anexos);
    // Em papel não há nada para abrir: o que sair impresso sai aberto
    f.contentDocument.querySelectorAll('details').forEach((d) => { d.open = true; }); await Promise.all([...f.contentDocument.images].map((i) => i.decode().catch(() => {})));
    const titulo = document.title; document.title = anexos ? `${nome}-anexos` : nome; f.contentWindow.focus(); f.contentWindow.print(); document.title = titulo;
  };
  $('#final-pdf').addEventListener('click', (ev) => tarefa(ev.currentTarget, 'Janela de impressão aberta.', () => imprimir(false)));
  $('#final-anexos').addEventListener('click', (ev) => tarefa(ev.currentTarget, 'Janela de impressão aberta.', () => imprimir(true)));
  $('[data-so-auditoria]').hidden = manual;
  $('#final-xlsx').addEventListener('click', (ev) => tarefa(ev.currentTarget, 'Excel transferido.', async () => {
    if (!window.ExcelJS) await carregarScript('vendor/exceljs.min.js');
    const l = new window.ExcelJS.Workbook();
    if (!manual) { const r = await fetch(`${base}informe-${idioma}.xlsx`); if (!r.ok) throw new Error(`erro ${r.status}`); await l.xlsx.load(await r.arrayBuffer()); } V.preencherExcel(l, dados, testes, e, idioma);
    descarregar(new Blob([await l.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${nome}.xlsx`);
  }));
  $('#nome-projeto').addEventListener('input', (ev) => { e.projeto = ev.target.value; mudou(); });
  $('#lingua').addEventListener('change', (ev) => { idioma = e.idioma = ev.target.value; mudou(); });
  $('#auditor').addEventListener('input', (ev) => { e.auditor = ev.target.value; mudou(); });

  // ---------- cópia de segurança e apagar
  function confirmar(titulo, texto, sim, fn) { $('#t-confirmar').textContent = titulo; $('#d-confirmar').textContent = texto; const b = $('#confirmar-sim'); b.textContent = sim; b.onclick = () => { $('#confirmar').close(); fn(); }; $('#confirmar').showModal(); $('#confirmar-nao').focus(); }
  $('#confirmar-nao').addEventListener('click', () => $('#confirmar').close());
  const temNotas = () => Object.values(e.testes).some((t) => t.r || t.nota || t.erros.length) || Object.values(e.decisoes).some((d) => d.d || d.nota) || Object.keys(e.criterios).length > 0 || e.manuais.length > 0 || !!e.projeto;
  const trocar = async (novo, msg) => { e = novo; if (dados.chave) e.chave = dados.chave; tudo(); sujo = true; const ok = await gravar(); $('#final-aviso').className = ok ? '' : 'mensagem erro'; $('#final-aviso').textContent = ok ? msg : 'A página mudou, mas a alteração não ficou guardada neste navegador. Veja o aviso no início.'; };
  async function guardarCopia() { await gravar(); descarregar(new Blob([JSON.stringify(e)], { type: 'application/json' }), `copia-testes-manuais-${id}.json`); $('#final-aviso').className = ''; $('#final-aviso').textContent = 'Cópia guardada.'; }
  $('#copia-guardar').addEventListener('click', guardarCopia);
  $('#copia-abrir').addEventListener('click', () => $('#copia-ficheiro').click());
  $('#copia-ficheiro').addEventListener('change', async (ev) => {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; let j, n;
    try { j = JSON.parse(await f.text()); n = V.limpar(j, id); } catch (x) { $('#final-aviso').className = 'mensagem erro'; $('#final-aviso').textContent = 'Este ficheiro não é uma cópia de segurança dos testes manuais.'; return; }
    // As decisões só valem na auditoria onde foram decididos
    const outra = j.auditoria !== id && !(dados.chave && n.chave === dados.chave); if (outra) Object.assign(n, { decisoes: {}, criterios: {}, manuais: [], metodo: '', obs: '', revisto: '' }); else V.migrar(n, dados); if (dados.chave) n.chave = dados.chave;
    const msg = outra ? 'Cópia aberta. Vem de outra auditoria, por isso ficaram de fora as decisões sobre os resultados automáticos e sobre os critérios, e os problemas acrescentados no relatório do auditor.' : 'Cópia aberta.';
    if (temNotas()) confirmar('Substituir as anotações atuais?', 'O que está nesta página é trocado pelo conteúdo da cópia.', 'Substituir', () => trocar(n, msg)); else trocar(n, msg);
  });
  $('#apagar').addEventListener('click', () => confirmar('Apagar as suas anotações?', 'Apaga os resultados, os erros e as capturas desta página neste navegador. Não é possível recuperar.', 'Apagar', () => trocar(V.vazio(id), 'Anotações apagadas.')));

  // Anotações feitas antes de haver auditoria
  if (!manual) {
    try {
      const g = await V.armazem.ler(V.SO_MANUAL);
      if (g && Object.values(g.testes).some((t) => t.r || t.erros.length)) {
        $('#trazer').hidden = false;
        $('#trazer-sim').addEventListener('click', () => { const n = V.limpar(g, id); n.decisoes = {}; confirmar('Trazer as anotações da checklist?', `São as anotações ${g.projeto ? `de «${g.projeto}»` : 'feitas sem auditoria'}. Substituem o que está nesta página; a checklist original não muda.`, 'Trazer', () => { trocar(n, ''); $('#trazer').hidden = true; $('#t-testes').focus(); }); });
      }
    } catch (x) { /* sem armazenamento */ }
  }

  function tudo() { desenharTestes(); desenharDecisoes(); $('#auditor').value = e.auditor; $('#nome-projeto').value = e.projeto; $('#lingua').value = e.idioma; if (manual) idioma = e.idioma; $('#mostrar').value = 'todos'; $('#filtro-estado').textContent = ''; contas(); }
  tudo(); $('#conteudo').hidden = false;
  if (e.atualizado) $('#guardado').textContent = `Última alteração: ${new Date(e.atualizado).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}.`;
})();
