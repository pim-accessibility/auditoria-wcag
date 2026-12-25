'use strict';
// Validação manual: armazenamento no navegador, estado final dos critérios e secções a juntar ao relatório.
// Corre no navegador e nos testes (Node). Não envia nada para fora.
(function (raiz, fabrica) { if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.Validacao = fabrica(); })(typeof self !== 'undefined' ? self : this, () => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const T = {
    es: { informe: 'Informe de pruebas manuales de accesibilidad WCAG 2.2 A/AA', tituloManual: 'Resultado de las pruebas manuales', introManual: 'Este informe solo recoge pruebas manuales. No incluye ninguna auditoría automática.', titulo: 'Resultado final con validación manual', intro: 'Reúne las pruebas automáticas, las decisiones de quien audita y las pruebas manuales. Si no coincide con el estado automático de más abajo, vale esta sección.', auditor: 'Validación', data: 'Fecha', provas: 'Pruebas manuales hechas', decididos: 'Resultados automáticos decididos', de: 'de', incompleta: 'La validación no está completa: los criterios con pruebas o decisiones por hacer aparecen como pendientes.', criterios: 'Resultado final de los 55 criterios', criterio: 'Criterio', nivel: 'Nivel', final: 'Resultado final', origem: 'Motivo', erros: 'Errores encontrados en las pruebas manuales', nenhum: 'No se anotaron errores.', prova: 'Prueba', onde: 'Dónde', repetir: 'Cómo repetirlo', gravidade: 'Severidad', captura: 'Captura del error', decisoes: 'Decisiones sobre los resultados automáticos', problema: 'Problema', decisao: 'Decisión', nota: 'Nota', lista: 'Pruebas manuales', resultado: 'Resultado', paginas: 'Páginas',
      estados: { falla: 'Con errores', pendiente: 'Pendiente', na: 'No aplica', 'sin-errores': 'Sin errores detectados' }, testes: { passa: 'Pasa', falha: 'Falla', na: 'No aplica', '': 'Por probar' }, d: { erro: 'Es error', nao: 'No es error', na: 'No aplica', '': 'Por decidir' }, g: { alta: 'Alta', media: 'Media', baixa: 'Baja' }, folhas: ['Pruebas manuales', 'Errores manuales', 'Decisiones'], colAuditor: 'Validación del auditor' },
    pt: { informe: 'Relatório de testes manuais de acessibilidade WCAG 2.2 A/AA', tituloManual: 'Resultado dos testes manuais', introManual: 'Este relatório só junta testes manuais. Não inclui nenhuma auditoria automática.', titulo: 'Resultado final com validação manual', intro: 'Junta os testes automáticos, as decisões de quem audita e os testes manuais. Se não coincidir com o estado automático mais abaixo, vale esta secção.', auditor: 'Validação', data: 'Data', provas: 'Testes manuais feitos', decididos: 'Resultados automáticos decididos', de: 'de', incompleta: 'A validação não está completa: os critérios com testes ou decisões por fazer aparecem como pendentes.', criterios: 'Resultado final dos 55 critérios', criterio: 'Critério', nivel: 'Nível', final: 'Resultado final', origem: 'Motivo', erros: 'Erros encontrados nos testes manuais', nenhum: 'Não foram anotados erros.', prova: 'Teste', onde: 'Onde', repetir: 'Como repetir', gravidade: 'Gravidade', captura: 'Captura do erro', decisoes: 'Decisões sobre os resultados automáticos', problema: 'Problema', decisao: 'Decisão', nota: 'Nota', lista: 'Testes manuais', resultado: 'Resultado', paginas: 'Páginas',
      estados: { falla: 'Com erros', pendiente: 'Pendente', na: 'Não se aplica', 'sin-errores': 'Sem erros detetados' }, testes: { passa: 'Passa', falha: 'Falha', na: 'Não se aplica', '': 'Por testar' }, d: { erro: 'É erro', nao: 'Não é erro', na: 'Não se aplica', '': 'Por decidir' }, g: { alta: 'Alta', media: 'Média', baixa: 'Baixa' }, folhas: ['Testes manuais', 'Erros manuais', 'Decisões'], colAuditor: 'Validação do auditor' }
  };

  // Identificador das anotações feitas sem auditoria automática
  const SO_MANUAL = 'so-manual';
  const vazio = (id) => ({ v: 1, auditoria: id, projeto: '', idioma: 'es', auditor: '', testes: {}, decisoes: {}, atualizado: null });
  const teste = (e, id) => e.testes[id] || { r: '', erros: [], nota: '' };
  const preenchido = (x) => !!(x.titulo || x.onde || x.passos || x.img);

  // Lê uma cópia de segurança sem confiar nela: só entram os campos e os valores conhecidos
  function limpar(j, id) {
    if (!j || j.v !== 1 || typeof j.testes !== 'object' || typeof j.decisoes !== 'object') throw new Error('Este ficheiro não é uma cópia de segurança da validação manual.');
    const txt = (s, n = 5000) => (typeof s === 'string' ? s.slice(0, n) : ''); const e = vazio(id); e.auditor = txt(j.auditor, 120); e.projeto = txt(j.projeto, 120); e.idioma = j.idioma === 'pt' ? 'pt' : 'es'; e.atualizado = txt(j.atualizado, 40) || null;
    for (const [k, t] of Object.entries(j.testes)) if (/^T\d{2}$/.test(k) && t) e.testes[k] = { r: ['passa', 'falha', 'na'].includes(t.r) ? t.r : '', nota: txt(t.nota), erros: (Array.isArray(t.erros) ? t.erros : []).slice(0, 100).map((x, i) => ({ id: /^[\w-]{1,40}$/.test(x.id) ? x.id : `e${i}`, titulo: txt(x.titulo), onde: txt(x.onde), passos: txt(x.passos), criterios: (Array.isArray(x.criterios) ? x.criterios : []).filter((c) => /^\d+\.\d+\.\d+$/.test(c)), gravidade: ['alta', 'media', 'baixa'].includes(x.gravidade) ? x.gravidade : 'media', img: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x.img || '') ? x.img : null })) };
    for (const [k, d] of Object.entries(j.decisoes)) if (/^G\d{3}$/.test(k) && d) e.decisoes[k] = { d: ['erro', 'nao', 'na'].includes(d.d) ? d.d : '', nota: txt(d.nota) };
    return e;
  }

  // Critérios de um erro manual: os escolhidos ou, se nenhum, todos os do teste
  const criteriosDe = (t, x) => { const c = (x.criterios || []).filter((i) => t.criterios.includes(i)); return c.length ? c : t.criterios; };

  function contar(dados, testes, e) {
    const pats = dados.patrones.filter((g) => g.estado === 'validar');
    return { testes: testes.length, feitos: testes.filter((t) => teste(e, t.id).r).length, falhas: testes.filter((t) => teste(e, t.id).r === 'falha').length, erros: testes.reduce((n, t) => n + (teste(e, t.id).r === 'falha' ? teste(e, t.id).erros.filter(preenchido).length : 0), 0), decisoes: pats.length, decididos: pats.filter((g) => (e.decisoes[g.id] || {}).d).length };
  }

  // Estado final por critério. «Sem erros detetados» só aparece quando todos os testes do critério foram feitos.
  function criteriosFinais(dados, testes, e, idioma) {
    const t = T[idioma];
    return dados.criterios.map((c) => {
      const motivos = [], pend = [];
      for (const g of dados.patrones.filter((g) => g.criterios.includes(c.id))) {
        const d = (e.decisoes[g.id] || {}).d || '';
        if (d === 'erro' || (g.estado === 'confirmado' && !d)) motivos.push(g.id); else if (g.estado === 'validar' && !d) pend.push(g.id);
      }
      const cob = testes.filter((x) => x.criterios.includes(c.id));
      for (const x of cob) {
        const r = teste(e, x.id); const erros = r.erros.filter(preenchido);
        if (r.r === 'falha') { if (!erros.length || erros.some((q) => criteriosDe(x, q).includes(c.id))) motivos.push(x.nome[idioma]); } else if (!r.r) pend.push(x.nome[idioma]);
      }
      const estado = motivos.length ? 'falla' : pend.length || !cob.length ? 'pendiente' : cob.every((x) => teste(e, x.id).r === 'na') ? 'na' : 'sin-errores';
      return { ...c, final: estado, rotulo: t.estados[estado], motivos: motivos.length ? motivos : pend };
    });
  }

  function errosManuais(testes, e, idioma) {
    let n = 0;
    return testes.flatMap((t) => { const r = teste(e, t.id); return r.r === 'falha' ? r.erros.filter(preenchido).map((x) => ({ ...x, num: `M${String(++n).padStart(3, '0')}`, prova: t.nome[idioma], criterios: criteriosDe(t, x) })) : []; });
  }

  function seccaoHtml(dados, testes, e, idioma, agora = new Date()) {
    const t = T[idioma], n = contar(dados, testes, e), cs = criteriosFinais(dados, testes, e, idioma), er = errosManuais(testes, e, idioma);
    const tab = (cap, cols, linhas) => `<table><caption>${esc(cap)}</caption><thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table>`;
    const conta = (s) => cs.filter((c) => c.final === s).length;
    const linha = (rot, v) => (v ? `<dt>${esc(rot)}</dt><dd style="white-space:pre-line">${esc(v)}</dd>` : '');
    return `<section aria-labelledby="validacao-manual"><h2 id="validacao-manual">${esc(dados.manual ? t.tituloManual : t.titulo)}</h2><p>${esc(dados.manual ? t.introManual : t.intro)}</p>
<ul><li>${esc(t.data)}: ${esc(agora.toLocaleDateString(idioma === 'es' ? 'es-ES' : 'pt-PT'))}</li>${e.auditor ? `<li>${esc(t.auditor)}: ${esc(e.auditor)}</li>` : ''}<li>${esc(t.provas)}: ${n.feitos} ${t.de} ${n.testes}</li>${dados.manual ? '' : `<li>${esc(t.decididos)}: ${n.decididos} ${t.de} ${n.decisoes}</li>`}${Object.keys(t.estados).map((k) => `<li>${esc(t.estados[k])}: ${conta(k)}</li>`).join('')}</ul>
${n.feitos < n.testes || n.decididos < n.decisoes ? `<p class="aviso">${esc(t.incompleta)}</p>` : ''}
<h3>${esc(t.erros)} (${er.length})</h3>${er.length ? er.map((x) => `<article class="problema" aria-labelledby="t-${x.num}"><h4 id="t-${x.num}">${x.num} · ${esc(x.titulo || x.prova)}</h4><dl>${linha(t.criterio, x.criterios.map((i) => { const c = dados.criterios.find((q) => q.id === i); return c ? `${i} ${c.nombre[idioma]} (${c.nivel})` : i; }).join('\n'))}${linha(t.prova, x.prova)}${linha(t.gravidade, t.g[x.gravidade])}${linha(t.onde, x.onde)}${linha(t.repetir, x.passos)}</dl>${x.img ? `<img src="${x.img}" alt="${esc(`${t.captura}: ${x.titulo || x.prova}`)}" style="max-width:100%;height:auto;border:1px solid #767676">` : ''}</article>`).join('') : `<p>${esc(t.nenhum)}</p>`}
<h3>${esc(t.criterios)}</h3>${tab(t.criterios, [t.criterio, t.nivel, t.final, t.origem], cs.map((c) => `<tr><th scope="row">${c.id} ${esc(c.nombre[idioma])}</th><td>${c.nivel}</td><td><strong>${esc(c.rotulo)}</strong></td><td>${c.final === 'falla' || c.final === 'pendiente' ? esc(c.motivos.join(', ') || '—') : '—'}</td></tr>`))}
${dados.patrones.length ? `<h3>${esc(t.decisoes)}</h3>${tab(t.decisoes, [t.problema, t.decisao, t.nota], dados.patrones.map((g) => { const d = e.decisoes[g.id] || {}; return `<tr><th scope="row"><a href="#t-${g.id}">${g.id}</a> · ${esc(g.nombre[idioma])}</th><td>${esc(g.estado === 'confirmado' && !d.d ? t.d.erro : t.d[d.d || ''])}</td><td>${esc(d.nota || '—')}</td></tr>`; }))}` : ''}
<h3>${esc(t.lista)}</h3>${tab(t.lista, [t.prova, t.criterio, t.resultado, t.nota], testes.map((x) => { const r = teste(e, x.id); return `<tr><th scope="row">${esc(x.nome[idioma])}</th><td>${x.criterios.join(', ') || '—'}</td><td>${esc(t.testes[r.r || ''])}</td><td>${esc(r.nota || '—')}</td></tr>`; }))}
</section>`;
  }

  // Relatório completo quando não há auditoria automática
  function paginaManual(dados, testes, e, idioma) {
    const t = T[idioma];
    return `<!DOCTYPE html>
<html lang="${idioma === 'es' ? 'es' : 'pt-PT'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(t.informe)} · ${esc(dados.proyecto)}</title>
<style>body{margin:0 auto;max-width:72rem;padding:1.5rem;font:1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1a1a1a;background:#fff;overflow-wrap:anywhere}h1{font-size:1.9rem;line-height:1.25}h2{border-bottom:2px solid #1a1a1a;padding-bottom:.4rem;margin-top:2rem}table{border-collapse:collapse;width:100%;margin:1rem 0}caption{text-align:left;font-weight:600;padding:.4rem 0}th,td{border:1px solid #767676;padding:.4rem .5rem;text-align:left;vertical-align:top}thead th{background:#f0f0f0}dt{font-weight:600}dd{margin:0 0 .5rem}.problema{border:1px solid #767676;border-left:6px solid #b00020;padding:.5rem 1rem;margin:1rem 0}.aviso{border-left:6px solid #7a4a00;background:#fff3df;padding:.6rem 1rem}@media print{body{font-size:10.5pt;padding:0}.problema,tr{break-inside:avoid}}</style></head>
<body><main><p>${esc(dados.proyecto)}</p><h1>${esc(t.informe)}</h1>${seccaoHtml(dados, testes, e, idioma)}</main></body></html>`;
  }

  // Acrescenta ao Excel da auditoria a coluna do auditor e três folhas
  function preencherExcel(livro, dados, testes, e, idioma) {
    const t = T[idioma]; const cs = criteriosFinais(dados, testes, e, idioma); let feitas = 0;
    livro.eachSheet((h) => { let col = 0; h.getRow(1).eachCell((c, i) => { if (c.value === t.colAuditor) col = i; }); if (!col || feitas) return; h.eachRow((r, i) => { if (i === 1) return; const v = r.getCell(1).value; const id = (/^\d+\.\d+\.\d+/.exec(typeof v === 'object' && v ? v.text || '' : String(v || '')) || [])[0]; const c = cs.find((q) => q.id === id); if (c) { r.getCell(col).value = c.rotulo; feitas++; } }); });
    const folha = (nome, cols, linhas) => { const h = livro.addWorksheet(nome, { views: [{ state: 'frozen', ySplit: 1 }] }); h.columns = cols.map(([header, width]) => ({ header, width })); h.getRow(1).font = { bold: true }; linhas.forEach((l) => h.addRow(l)); h.eachRow((r) => { r.alignment = { wrapText: true, vertical: 'top' }; }); };
    if (dados.manual) folha(idioma === 'es' ? 'Criterios' : 'Critérios', [[t.criterio, 50], [t.nivel, 8], [t.final, 26], [t.origem, 60]], cs.map((c) => [`${c.id} ${c.nombre[idioma]}`, c.nivel, c.rotulo, ['falla', 'pendiente'].includes(c.final) ? c.motivos.join(', ') : '']));
    folha(t.folhas[0], [[t.prova, 34], [t.criterio, 18], [t.resultado, 16], [t.nota, 60]], testes.map((x) => { const r = teste(e, x.id); return [x.nome[idioma], x.criterios.join(', '), t.testes[r.r || ''], r.nota || '']; }));
    folha(t.folhas[1], [['ID', 8], [t.problema, 50], [t.criterio, 18], [t.prova, 30], [t.gravidade, 12], [t.onde, 40], [t.repetir, 50]], errosManuais(testes, e, idioma).map((x) => [x.num, x.titulo, x.criterios.join(', '), x.prova, t.g[x.gravidade], x.onde, x.passos]));
    if (!dados.manual) folha(t.folhas[2], [['ID', 8], [t.problema, 50], [t.criterio, 18], [t.decisao, 16], [t.nota, 60]], dados.patrones.map((g) => { const d = e.decisoes[g.id] || {}; return [g.id, g.nombre[idioma], g.criterios.join(', '), g.estado === 'confirmado' && !d.d ? t.d.erro : t.d[d.d || ''], d.nota || '']; }));
    return feitas;
  }

  // ---------- armazenamento (IndexedDB: aguenta as capturas, ao contrário do localStorage)
  const pedido = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function loja(modo, fn) {
    const a = indexedDB.open('auditoria-wcag', 1); a.onupgradeneeded = () => a.result.createObjectStore('validacoes', { keyPath: 'auditoria' });
    const bd = await pedido(a);
    try { const tx = bd.transaction('validacoes', modo); const r = await pedido(fn(tx.objectStore('validacoes'))); if (modo === 'readwrite') await new Promise((ok, no) => { if (tx.error) no(tx.error); tx.oncomplete = ok; tx.onabort = () => no(tx.error); setTimeout(ok, 1500); }); return r; } finally { bd.close(); }
  }
  const armazem = { ler: (id) => loja('readonly', (l) => l.get(id)), gravar: (e) => loja('readwrite', (l) => l.put(e)), apagar: (id) => loja('readwrite', (l) => l.delete(id)) };

  return { T, SO_MANUAL, paginaManual, esc, vazio, teste, limpar, contar, criteriosFinais, errosManuais, seccaoHtml, preencherExcel, preenchido, armazem };
});
