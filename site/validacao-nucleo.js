'use strict';
// Validação manual: armazenamento no navegador, estado final dos critérios e secções a juntar ao relatório.
// Corre no navegador e nos testes (Node). Não envia nada para fora.
(function (raiz, fabrica) { if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.Validacao = fabrica(); })(typeof self !== 'undefined' ? self : this, () => {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const T = {
    es: { informe: 'Informe de pruebas manuales de accesibilidad WCAG 2.2 A/AA', tituloManual: 'Resultado de las pruebas manuales', introManual: 'Este informe solo recoge pruebas manuales. No incluye ninguna auditoría automática.', titulo: 'Resultado final con validación manual', intro: 'Reúne las pruebas automáticas, las decisiones de quien audita y las pruebas manuales. Si no coincide con el estado automático de más abajo, vale esta sección.', auditor: 'Validación', data: 'Fecha', provas: 'Pruebas manuales hechas', decididos: 'Resultados automáticos decididos', de: 'de', incompleta: 'La validación no está completa: los criterios con pruebas o decisiones por hacer aparecen como pendientes.', criterios: 'Resultado final de los 55 criterios', criterio: 'Criterio', nivel: 'Nivel', final: 'Resultado final', origem: 'Motivo', erros: 'Errores encontrados en las pruebas manuales', nenhum: 'No se anotaron errores.', prova: 'Prueba', onde: 'Dónde', repetir: 'Cómo repetirlo', gravidade: 'Severidad', captura: 'Captura del error', decisoes: 'Decisiones sobre los resultados automáticos', problema: 'Problema', decisao: 'Decisión', nota: 'Nota', lista: 'Pruebas manuales', reconfirmar: 'A reconfirmar', notaAnterior: 'Nota anterior', antes: 'antes', mudou: 'el resultado automático cambió después de la decisión', notaMudou: 'el resultado automático cambió después de la nota', semRevisao: 'Confirmado por la herramienta, sin decisión del auditor', resultado: 'Resultado', paginas: 'Páginas',
      estados: { falla: 'Con errores', pendiente: 'Pendiente', na: 'No aplica', 'sin-errores': 'Sin errores detectados', cumple: 'Cumple', 'no-verificado': 'No verificado' }, acontece: 'Qué ocurre', corrigir: 'Cómo corregir', deNota: 'decisión del auditor', semNota: 'falta la nota del auditor', excluidos: (n) => `${n} ${n === 1 ? 'elemento excluido' : 'elementos excluidos'} por el auditor`, testes: { passa: 'Pasa', falha: 'Falla', na: 'No aplica', '': 'Por probar' }, d: { erro: 'Es error', nao: 'No es error', na: 'No aplica', nv: 'No verificado', '': 'Por decidir' }, g: { alta: 'Alta', media: 'Media', baixa: 'Baja' }, folhas: ['Pruebas del auditor', 'Errores manuales', 'Decisiones'], colunas: ['Decisión del auditor', 'Auditor', 'Fecha', 'Nota', 'Criterio WCAG'], colAuditor: 'Validación del auditor' },
    pt: { informe: 'Relatório de testes manuais de acessibilidade WCAG 2.2 A/AA', tituloManual: 'Resultado dos testes manuais', introManual: 'Este relatório só junta testes manuais. Não inclui nenhuma auditoria automática.', titulo: 'Resultado final com validação manual', intro: 'Junta os testes automáticos, as decisões de quem audita e os testes manuais. Se não coincidir com o estado automático mais abaixo, vale esta secção.', auditor: 'Validação', data: 'Data', provas: 'Testes manuais feitos', decididos: 'Resultados automáticos decididos', de: 'de', incompleta: 'A validação não está completa: os critérios com testes ou decisões por fazer aparecem como pendentes.', criterios: 'Resultado final dos 55 critérios', criterio: 'Critério', nivel: 'Nível', final: 'Resultado final', origem: 'Motivo', erros: 'Erros encontrados nos testes manuais', nenhum: 'Não foram anotados erros.', prova: 'Teste', onde: 'Onde', repetir: 'Como repetir', gravidade: 'Gravidade', captura: 'Captura do erro', decisoes: 'Decisões sobre os resultados automáticos', problema: 'Problema', decisao: 'Decisão', nota: 'Nota', lista: 'Testes manuais', reconfirmar: 'A reconfirmar', notaAnterior: 'Nota anterior', antes: 'antes', mudou: 'o resultado automático mudou depois da decisão', notaMudou: 'o resultado automático mudou depois da nota', semRevisao: 'Confirmado pela ferramenta, sem decisão do auditor', resultado: 'Resultado', paginas: 'Páginas',
      estados: { falla: 'Com erros', pendiente: 'Pendente', na: 'Não se aplica', 'sin-errores': 'Sem erros detetados', cumple: 'Cumpre', 'no-verificado': 'Não verificado' }, acontece: 'O que acontece', corrigir: 'Como corrigir', deNota: 'decisão do auditor', semNota: 'falta a nota do auditor', excluidos: (n) => `${n} ${n === 1 ? 'elemento excluído' : 'elementos excluídos'} pelo auditor`, testes: { passa: 'Passa', falha: 'Falha', na: 'Não se aplica', '': 'Por testar' }, d: { erro: 'É erro', nao: 'Não é erro', na: 'Não se aplica', nv: 'Não verificado', '': 'Por decidir' }, g: { alta: 'Alta', media: 'Média', baixa: 'Baixa' }, folhas: ['Testes do auditor', 'Erros manuais', 'Decisões'], colunas: ['Decisão do auditor', 'Auditor', 'Data', 'Nota', 'Critério WCAG'], colAuditor: 'Validação do auditor' }
  };

  // Identificador das anotações feitas sem auditoria automática
  const SO_MANUAL = 'so-manual';
  // Limite dos campos de texto (maxlength). Ao abrir, um texto antigo mais longo não é cortado: LIMITE_ABRIR só trava ficheiros absurdos
  const LIMITE_TEXTO = 5000, LIMITE_ABRIR = 200000;
  // v2: decisões por uid + huella. Em v1 eram pelo número G…, que muda ao regenerar
  const vazio = (id) => ({ v: 2, auditoria: id, projeto: '', idioma: 'es', auditor: '', testes: {}, decisoes: {}, criterios: {}, manuais: [], metodo: '', obs: '', revisto: '', chave: '', atualizado: null });
  const teste = (e, id) => e.testes[id] || { r: '', erros: [], nota: '' };
  const preenchido = (x) => !!(x.titulo || x.onde || x.passos || x.img);

  const REDACAO = ['titulo', 'texto', 'evid', 'evidN', 'sev'], CRIT = /^\d+\.\d+\.\d+$/, DIA = /^\d{4}-\d{2}-\d{2}$/, RESULTADOS = ['cumpre', 'falha', 'na', 'nv'], IMAGEM = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const hoje = () => { const h = new Date(); return [h.getFullYear(), h.getMonth() + 1, h.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };

  // Lê uma cópia de segurança sem confiar nela: só entram os campos e os valores conhecidos
  function limpar(j, id) {
    if (!j || ![1, 2].includes(j.v) || !j.testes || !j.decisoes || typeof j.testes !== 'object' || typeof j.decisoes !== 'object') throw new Error('Este ficheiro não é uma cópia de segurança da validação manual.');
    const txt = (s, n = LIMITE_ABRIR) => (typeof s === 'string' ? s.slice(0, n) : ''); const e = vazio(id); e.auditor = txt(j.auditor, 120); e.projeto = txt(j.projeto, 120); e.idioma = j.idioma === 'pt' ? 'pt' : 'es'; e.atualizado = txt(j.atualizado, 40) || null;
    for (const [k, t] of Object.entries(j.testes)) if (/^T\d{2}$/.test(k) && t) e.testes[k] = { r: ['passa', 'falha', 'na'].includes(t.r) ? t.r : '', nota: txt(t.nota), erros: (Array.isArray(t.erros) ? t.erros : []).slice(0, 100).map((x, i) => ({ id: /^[\w-]{1,40}$/.test(x.id) ? x.id : `e${i}`, titulo: txt(x.titulo), onde: txt(x.onde), passos: txt(x.passos), criterios: (Array.isArray(x.criterios) ? x.criterios : []).filter((c) => /^\d+\.\d+\.\d+$/.test(c)), gravidade: ['alta', 'media', 'baixa'].includes(x.gravidade) ? x.gravidade : 'media', img: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x.img || '') ? x.img : null })) };
    e.metodo = txt(j.metodo); e.obs = txt(j.obs); e.revisto = /^\d{4}-\d{2}-\d{2}$/.test(j.revisto || '') ? j.revisto : ''; e.chave = /^[0-9a-f]{16}$/.test(j.chave || '') ? j.chave : '';
    for (const [k, c] of Object.entries(j.criterios && typeof j.criterios === 'object' ? j.criterios : {})) if (CRIT.test(k) && c && typeof c === 'object') e.criterios[k] = { d: RESULTADOS.includes(c.d) ? c.d : '', nota: txt(c.nota), ...(DIA.test(c.data || '') ? { data: c.data } : {}) };
    e.manuais = (Array.isArray(j.manuais) ? j.manuais : []).filter((x) => x && typeof x === 'object').slice(0, 300).map((x, i) => ({ id: /^[\w-]{1,40}$/.test(x.id) ? x.id : `m${i}`, titulo: txt(x.titulo), texto: txt(x.texto), onde: txt(x.onde), pagina: /^(\d{1,4}|todas)$/.test(String(x.pagina)) ? String(x.pagina) : '', corrigir: txt(x.corrigir), criterios: (Array.isArray(x.criterios) ? x.criterios : []).filter((c) => CRIT.test(c)), gravidade: ['alta', 'media', 'baixa'].includes(x.gravidade) ? x.gravidade : 'media', img: IMAGEM.test(x.img || '') ? x.img : null }));
    const base = (d) => ({ d: ['erro', 'nao', 'na', 'nv'].includes(d.d) ? d.d : '', nota: txt(d.nota), ...(/^\d{4}-\d{2}-\d{2}$/.test(d.data || '') ? { data: d.data } : {}) });
    for (const [k, d] of Object.entries(j.decisoes)) if (/^(G\d{3,6}|P[0-9a-f]{1,64})$/.test(k) && d) {
      const x = e.decisoes[k] = base(d);
      if (/^[0-9a-f]{8,64}$/.test(d.huella || '')) x.huella = d.huella;
      if (/^G\d{3,6}$/.test(d.rotulo || '')) x.rotulo = d.rotulo;
      if (Array.isArray(d.criterios)) x.criterios = d.criterios.filter((c) => /^\d+\.\d+\.\d+$/.test(c));
      if (d.nome && typeof d.nome === 'object') x.nome = { es: txt(d.nome.es, 300), pt: txt(d.nome.pt, 300) };
      if (d.pendente === true) x.pendente = true;
      if (Array.isArray(d.fora)) x.fora = d.fora.filter((k) => /^[0-9a-f]{12}$/.test(k));
      if (Array.isArray(d.crits)) x.crits = d.crits.filter((c) => CRIT.test(c));
      for (const c of ['titulo', 'texto', 'evid']) if (d[c]) x[c] = txt(d[c]);
      if (Number.isInteger(d.evidN) && d.evidN > 0) x.evidN = d.evidN; // quantos elementos havia quando o auditor escreveu a evidência
      if (['alta', 'media', 'baixa'].includes(d.sev)) x.sev = d.sev;
      if (d.anterior && typeof d.anterior === 'object') x.anterior = base(d.anterior);
    }
    return e;
  }

  // ---------- decisões: gravadas pelo uid do padrão, com a huella das ocorrências vistas. Auditorias antigas sem uid usam o id
  const chave = (g) => g.uid || g.id;
  const comTexto = (x) => !!(x && (x.d || x.nota));
  // Decisão e notas de uma entrada, com o que ficou guardado de versões anteriores: nenhuma nota se perde por os elementos mudarem mais do que uma vez
  const historico = (x) => { const a = x.anterior || {}; return { d: x.pendente ? a.d || '' : x.d || '', nota: [...new Set([a.nota, x.nota].filter(Boolean))].join('\n') }; };
  // O que vale agora para este padrão. Se as ocorrências mudaram, a decisão antiga só fica para consulta (anterior)
  function decisaoDe(e, g) {
    const x = e.decisoes[chave(g)];
    if (!x) return { d: '', nota: '', reconfirmar: false, notaAntiga: false, anterior: null };
    // O título e o texto que o auditor escreveu para o cliente ficam sempre; os elementos excluídos e os critérios só valem para as ocorrências que viu
    const redacao = Object.fromEntries(REDACAO.filter((k) => x[k]).map((k) => [k, x[k]]));
    if (!g.huella || x.huella === g.huella) return { ...redacao, ...(x.fora ? { fora: x.fora } : {}), ...(x.crits ? { crits: x.crits } : {}), d: x.pendente ? '' : x.d, nota: x.nota || '', reconfirmar: !!x.pendente, notaAntiga: false, anterior: x.anterior || null, ...(x.data && !x.pendente ? { data: x.data } : {}) };
    const a = historico(x);
    // Uma nota sem decisão não muda o estado do critério, mas também se avisa: foi escrita sobre outros elementos
    return { ...redacao, d: '', nota: '', reconfirmar: !!a.d, notaAntiga: !a.d && !!a.nota, anterior: comTexto(a) ? a : null };
  }
  // Grava uma decisão ou uma nota. Uma nota sozinha não reconfirma a decisão antiga
  function decidir(e, g, campo, valor) {
    const a = decisaoDe(e, g), x = { d: a.d, nota: a.nota }; for (const k of [...REDACAO, 'fora', 'crits']) if (a[k]) x[k] = a[k];
    if (campo === 'd' && valor === 'erro' && x.fora && x.fora.length >= g.veces) delete x.fora; // «É erro» com todos os elementos excluídos não quer dizer nada
    if (g.uid) { Object.assign(x, { huella: g.huella, rotulo: g.id, criterios: g.criterios, nome: g.nombre }); if (a.anterior) x.anterior = a.anterior; if (a.reconfirmar && campo !== 'd') x.pendente = true; }
    // O dia em que se decidiu, na hora local de quem decide
    x[campo] = valor; const data = campo === 'd' ? valor && hoje() : a.data; if (data) x.data = data;
    return (e.decisoes[chave(g)] = x);
  }
  // Decisões cujo padrão já não existe: não se aplicam a nenhum outro e ficam a reconfirmar até serem retiradas
  function orfas(dados, e) {
    const vivas = new Set(dados.patrones.map(chave));
    return Object.entries(e.decisoes).filter(([k, x]) => !vivas.has(k) && (comTexto(x) || comTexto(x.anterior))).map(([k, x]) => ({ chave: k, rotulo: x.rotulo || k, nome: x.nome || null, criterios: x.criterios || [], ...historico(x) }));
  }
  // Anotações com números G… numa auditoria que já tem uid: passa as de correspondência exata; as outras ficam a reconfirmar
  function migrar(e, dados) {
    if (!dados.patrones.some((g) => g.uid)) return e;
    for (const k of Object.keys(e.decisoes)) {
      if (!/^G/.test(k)) continue;
      const m = (dados.migracao || {})[k], x = e.decisoes[k];
      Object.assign(x, { rotulo: k }, m ? { criterios: m.criterios } : {}, m && m.nombre ? { nome: m.nombre } : {});
      if (m && m.uid && !e.decisoes[m.uid]) { e.decisoes[m.uid] = { ...x, huella: m.huella }; delete e.decisoes[k]; }
    }
    return e;
  }

  // Critérios de um erro manual: os escolhidos ou, se nenhum, todos os do teste
  const criteriosDe = (t, x) => { const c = (x.criterios || []).filter((i) => t.criterios.includes(i)); return c.length ? c : t.criterios; };

  function contar(dados, testes, e) {
    const pats = dados.patrones.filter((g) => g.estado === 'validar');
    return { testes: testes.length, feitos: testes.filter((t) => teste(e, t.id).r).length, falhas: testes.filter((t) => teste(e, t.id).r === 'falha').length, erros: testes.reduce((n, t) => n + (teste(e, t.id).r === 'falha' ? teste(e, t.id).erros.filter(preenchido).length : 0), 0), decisoes: pats.length, decididos: pats.filter((g) => decisaoDe(e, g).d).length, reconfirmar: dados.patrones.filter((g) => { const d = decisaoDe(e, g); return d.reconfirmar || d.notaAntiga; }).length + orfas(dados, e).length };
  }

  // Estado final por critério. «Sem erros detetados» só aparece quando todos os testes do critério foram feitos.
  function criteriosFinais(dados, testes, e, idioma) {
    const t = T[idioma], soltas = orfas(dados, e).filter((o) => o.d);
    return dados.criterios.map((c) => {
      const motivos = [], pend = [], semVer = [];
      for (const g of dados.patrones.filter((g) => g.criterios.includes(c.id))) {
        const { d, reconfirmar, crits } = decisaoDe(e, g);
        if (reconfirmar) pend.push(`${g.id} (${t.reconfirmar.toLowerCase()})`);
        else if ((d === 'erro' && (!crits || crits.includes(c.id))) || (g.estado === 'confirmado' && !d)) motivos.push(g.id); else if (d === 'nv') semVer.push(`${g.id} (${t.d.nv.toLowerCase()})`); else if (g.estado === 'validar' && !d) pend.push(g.id);
      }
      for (const o of soltas) if (o.criterios.includes(c.id)) pend.push(`${o.rotulo} (${t.reconfirmar.toLowerCase()})`);
      const cob = testes.filter((x) => x.criterios.includes(c.id));
      for (const x of cob) {
        const r = teste(e, x.id); const erros = r.erros.filter(preenchido);
        if (r.r === 'falha') { if (!erros.length || erros.some((q) => criteriosDe(x, q).includes(c.id))) motivos.push(x.nome[idioma]); } else if (!r.r) pend.push(x.nome[idioma]);
      }
      errosManuais(testes, e, idioma).filter((x) => x.doAuditor && x.criterios.includes(c.id)).forEach((x) => motivos.push(x.num));
      // A decisão direta do auditor sobre o critério dispensa os testes guiados, mas nunca apaga um erro que ele próprio confirmou
      const m = (e.criterios || {})[c.id], direta = m && m.d, porVer = ['cumpre', 'na'].includes(direta) && semVer.length > 0, contradicao = !!direta && direta !== 'falha' && (motivos.length > 0 || porVer);
      // Nem dá por cumprido o que ele próprio disse que não conseguiu verificar
      if (porVer && !motivos.length) return { ...c, final: 'no-verificado', rotulo: t.estados['no-verificado'], motivos: semVer, direta, contradicao };
      if (direta && (direta === 'falha' || !motivos.length)) { const f = { falha: 'falla', cumpre: 'cumple', na: 'na', nv: 'no-verificado' }[direta]; return { ...c, final: f, rotulo: t.estados[f], motivos: [...motivos, m.nota || (['falha', 'nv'].includes(direta) ? t.semNota : t.deNota)], direta, contradicao: false }; }
      if (!motivos.length && !pend.length && semVer.length) return { ...c, final: 'no-verificado', rotulo: t.estados['no-verificado'], motivos: semVer, contradicao: false };
      const estado = motivos.length ? 'falla' : pend.length || !cob.length ? 'pendiente' : cob.every((x) => teste(e, x.id).r === 'na') ? 'na' : 'sin-errores';
      return { ...c, final: estado, rotulo: t.estados[estado], motivos: motivos.length ? motivos : [...pend, ...semVer], ...(direta ? { direta } : {}), contradicao };
    });
  }

  // Linhas da tabela de decisões, com as que ficaram a reconfirmar: [padrão ou null, rótulo, nome, critérios, decisão, nota]
  function linhasDecisoes(dados, e, idioma) {
    const t = T[idioma], antiga = (a) => (a ? `${t.antes}: ${t.d[a.d || '']}; ${t.mudou}` : t.mudou);
    return [...dados.patrones.map((g) => { const d = decisaoDe(e, g); return [g, g.id, g.nombre[idioma], g.criterios, d.reconfirmar ? `${t.reconfirmar} (${antiga(d.anterior)})` : `${g.estado === 'confirmado' && !d.d ? t.semRevisao : t.d[d.d]}${d.notaAntiga ? ` (${t.notaMudou})` : ''}`, [d.nota, d.d === 'erro' && d.fora && d.fora.length ? t.excluidos(d.fora.length) : '', d.anterior && d.anterior.nota ? `${t.notaAnterior}: ${d.anterior.nota}` : ''].filter(Boolean).join('\n')]; }),
      ...orfas(dados, e).map((o) => [null, o.rotulo, o.nome ? o.nome[idioma] : '—', o.criterios, `${t.reconfirmar} (${antiga(o)})`, o.nota])];
  }

  function errosManuais(testes, e, idioma) {
    let n = 0;
    const num = () => `M${String(++n).padStart(3, '0')}`; // M: testes guiados. A: acrescentados pelo auditor. Cada série tem a sua contagem
    // Os dos testes guiados e, a seguir, os que o auditor acrescentou no relatório
    return [...testes.flatMap((t) => { const r = teste(e, t.id); return r.r === 'falha' ? r.erros.filter(preenchido).map((x) => ({ ...x, num: num(), prova: t.nome[idioma], criterios: criteriosDe(t, x) })) : []; }),
      ...(e.manuais || []).filter((x) => x.titulo || x.texto).map((x, i) => ({ ...x, num: `A${String(i + 1).padStart(3, '0')}`, prova: '', passos: '', doAuditor: true }))];
  }

  function seccaoHtml(dados, testes, e, idioma, agora = new Date()) {
    const t = T[idioma], n = contar(dados, testes, e), cs = criteriosFinais(dados, testes, e, idioma), er = errosManuais(testes, e, idioma);
    const tab = (cap, cols, linhas) => `<table><caption>${esc(cap)}</caption><thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table>`;
    const conta = (s) => cs.filter((c) => c.final === s).length;
    const linha = (rot, v) => (v ? `<dt>${esc(rot)}</dt><dd style="white-space:pre-line">${esc(v)}</dd>` : '');
    return `<section aria-labelledby="validacao-manual"><h2 id="validacao-manual">${esc(dados.manual ? t.tituloManual : t.titulo)}</h2><p>${esc(dados.manual ? t.introManual : t.intro)}</p>
<ul><li>${esc(t.data)}: ${esc(agora.toLocaleDateString(idioma === 'es' ? 'es-ES' : 'pt-PT'))}</li>${e.auditor ? `<li>${esc(t.auditor)}: ${esc(e.auditor)}</li>` : ''}<li>${esc(t.provas)}: ${n.feitos} ${t.de} ${n.testes}</li>${dados.manual ? '' : `<li>${esc(t.decididos)}: ${n.decididos} ${t.de} ${n.decisoes}</li>`}${Object.keys(t.estados).map((k) => `<li>${esc(t.estados[k])}: ${conta(k)}</li>`).join('')}</ul>
${(n.feitos < n.testes && cs.some((c) => c.final === 'pendiente')) || n.decididos < n.decisoes || n.reconfirmar ? `<p class="aviso">${esc(t.incompleta)}</p>` : ''}
<h3>${esc(t.erros)} (${er.length})</h3>${er.length ? er.map((x) => `<article class="problema" aria-labelledby="t-${x.num}"><h4 id="t-${x.num}">${x.num} · ${esc(x.titulo || x.prova)}</h4><dl>${linha(t.criterio, x.criterios.map((i) => { const c = dados.criterios.find((q) => q.id === i); return c ? `${i} ${c.nombre[idioma]} (${c.nivel})` : i; }).join('\n'))}${linha(t.prova, x.prova)}${linha(t.gravidade, t.g[x.gravidade])}${linha(t.onde, x.onde)}${linha(t.acontece, x.texto)}${linha(t.repetir, x.passos)}${linha(t.corrigir, x.corrigir)}</dl>${x.img ? `<img src="${x.img}" alt="${esc(`${t.captura}: ${x.titulo || x.prova}`)}" style="max-width:100%;height:auto;border:1px solid #767676">` : ''}</article>`).join('') : `<p>${esc(t.nenhum)}</p>`}
<h3>${esc(t.criterios)}</h3>${tab(t.criterios, [t.criterio, t.nivel, t.final, t.origem], cs.map((c) => `<tr><th scope="row">${c.id} ${esc(c.nombre[idioma])}</th><td>${c.nivel}</td><td><strong>${esc(c.rotulo)}</strong></td><td>${['falla', 'pendiente', 'no-verificado'].includes(c.final) ? esc(c.motivos.join(', ') || '—') : '—'}</td></tr>`))}
${dados.patrones.length || n.reconfirmar ? `<h3>${esc(t.decisoes)}</h3>${tab(t.decisoes, [t.problema, t.decisao, t.nota], linhasDecisoes(dados, e, idioma).map(([g, id, nome, , dec, nota]) => `<tr><th scope="row">${g ? `<a href="#t-${g.id}">${g.id}</a>` : esc(id)} · ${esc(nome)}</th><td>${esc(dec)}</td><td>${esc(nota || '—')}</td></tr>`))}` : ''}
<h3>${esc(t.lista)}</h3>${tab(t.lista, [t.prova, t.criterio, t.resultado, t.nota], testes.map((x) => { const r = teste(e, x.id); return `<tr><th scope="row">${esc(x.nome[idioma])}</th><td>${x.criterios.join(', ') || '—'}</td><td>${esc(t.testes[r.r || ''])}</td><td>${esc(r.nota || '—')}</td></tr>`; }))}
</section>`;
  }

  // Junta a validação ao relatório automático já aberto («doc»): primeiro na página e primeiro no índice, seja qual for a marcação do índice
  function juntarAoRelatorio(doc, dados, testes, e, idioma) {
    const indice = doc.querySelector('nav ol, nav ul');
    if (indice) { indice.style.listStyle = 'none'; const li = doc.createElement('li'); li.innerHTML = `<a href="#validacao-manual">${esc(T[idioma].titulo)}</a>`; indice.prepend(li); }
    const principal = doc.querySelector('main') || doc.body; principal.insertAdjacentHTML('afterbegin', seccaoHtml(dados, testes, e, idioma)); principal.firstElementChild.classList.add('so-principal');
    if (!doc.querySelector('meta[charset]')) doc.head.insertAdjacentHTML('afterbegin', '<meta charset="utf-8">');
  }

  // Relatório completo quando não há auditoria automática
  function paginaManual(dados, testes, e, idioma) {
    const t = T[idioma];
    return `<!DOCTYPE html>
<html lang="${idioma === 'es' ? 'es' : 'pt-PT'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(t.informe)} · ${esc(dados.proyecto)}</title>
<style>body{margin:0 auto;max-width:72rem;padding:1.5rem;font:1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1a1a1a;background:#fff;overflow-wrap:anywhere}h1{font-size:1.9rem;line-height:1.25}h2{border-bottom:2px solid #1a1a1a;padding-bottom:.4rem;margin-top:2rem}table{border-collapse:collapse;width:100%;margin:1rem 0}caption{text-align:left;font-weight:600;padding:.4rem 0}th,td{border:1px solid #767676;padding:.4rem .5rem;text-align:left;vertical-align:top}thead th{background:#f0f0f0}dt{font-weight:600}dd{margin:0 0 .5rem}.problema{border:1px solid #767676;border-left:6px solid #b00020;padding:.5rem 1rem;margin:1rem 0}.aviso{border-left:6px solid #7a4a00;background:#fff3df;padding:.6rem 1rem}@media print{body{font-size:10.5pt;padding:0}.problema,tr{break-inside:avoid}}</style></head>
<body><main><p>${esc(dados.proyecto)}</p><h1>${esc(t.informe)}</h1>${seccaoHtml(dados, testes, e, idioma)}</main></body></html>`;
  }

  // As folhas B, C e C4 já trazem as colunas da decisão: preenchem-se com o que o auditor decidiu, com as mesmas palavras da folha «Decisões»
  function preencherFichas(livro, dados, e, idioma, cs) {
    const t = T[idioma], [cDec, cAud, cData, cNota, cCrit] = t.colunas, linhas = new Map(linhasDecisoes(dados, e, idioma).filter(([g]) => g).map(([g, , , , dec, nota]) => [g.id, { dec, nota, d: decisaoDe(e, g) }]));
    livro.eachSheet((h) => {
      const col = {}; h.getRow(1).eachCell((c, i) => { col[c.value] = i; }); if (!col[cDec] || !/^(B|C|C4)\. /.test(h.name)) return;
      const texto = (c) => (c.value && typeof c.value === 'object' ? c.value.text || (c.value.richText || []).map((x) => x.text).join('') : String(c.value || ''));
      h.eachRow((r, i) => {
        if (i === 1) return; const por = (n, v) => { if (v && col[n]) r.getCell(col[n]).value = v; };
        if (/^C4\. /.test(h.name)) { const c = cs.find((q) => texto(r.getCell(col[cCrit] || 2)).startsWith(`${q.id} `)); if (c) { por(cDec, c.rotulo); por(cNota, c.motivos.join(', ')); if (c.final !== 'pendiente') por(cAud, e.auditor); } return; }
        const ids = (texto(r.getCell(col['Código G'] || 1)).match(/G\d{3,6}/g) || []).filter((id) => linhas.has(id)), l = ids.map((id) => [id, linhas.get(id)]); if (!l.length) return;
        const junto = (f) => { const v = l.map(([id, x]) => [id, f(x)]).filter(([, x]) => x); return new Set(v.map(([, x]) => x)).size === 1 && v.length === l.length ? v[0][1] : v.map(([id, x]) => `${id}: ${x}`).join('\n'); };
        por(cDec, junto((x) => x.dec)); por(cNota, junto((x) => x.nota)); por(cData, junto((x) => x.d.data)); if (l.some(([, x]) => x.d.d)) por(cAud, e.auditor);
      });
    });
  }

  // Acrescenta ao Excel da auditoria a coluna do auditor e três folhas
  function preencherExcel(livro, dados, testes, e, idioma) {
    const t = T[idioma]; const cs = criteriosFinais(dados, testes, e, idioma); let feitas = 0;
    livro.eachSheet((h) => { let col = 0; h.getRow(1).eachCell((c, i) => { if (c.value === t.colAuditor) col = i; }); if (!col || feitas) return; h.eachRow((r, i) => { if (i === 1) return; const v = r.getCell(1).value; const id = (/^\d+\.\d+\.\d+/.exec(typeof v === 'object' && v ? v.text || '' : String(v || '')) || [])[0]; const c = cs.find((q) => q.id === id); if (c) { r.getCell(col).value = c.rotulo; feitas++; } }); });
    preencherFichas(livro, dados, e, idioma, cs);
    const folha = (nome, cols, linhas) => { const h = livro.addWorksheet(nome, { views: [{ state: 'frozen', ySplit: 1 }] }); h.columns = cols.map(([header, width]) => ({ header, width })); h.getRow(1).font = { bold: true }; linhas.forEach((l) => h.addRow(l)); h.eachRow((r) => { r.alignment = { wrapText: true, vertical: 'top' }; }); };
    if (dados.manual) folha(idioma === 'es' ? 'Criterios' : 'Critérios', [[t.criterio, 50], [t.nivel, 8], [t.final, 26], [t.origem, 60]], cs.map((c) => [`${c.id} ${c.nombre[idioma]}`, c.nivel, c.rotulo, ['falla', 'pendiente', 'no-verificado'].includes(c.final) ? c.motivos.join(', ') : '']));
    folha(t.folhas[0], [[t.prova, 34], [t.criterio, 18], [t.resultado, 16], [t.nota, 60]], testes.map((x) => { const r = teste(e, x.id); return [x.nome[idioma], x.criterios.join(', '), t.testes[r.r || ''], r.nota || '']; }));
    folha(t.folhas[1], [['ID', 8], [t.problema, 50], [t.criterio, 18], [t.prova, 30], [t.gravidade, 12], [t.onde, 40], [t.repetir, 50]], errosManuais(testes, e, idioma).map((x) => [x.num, x.titulo, x.criterios.join(', '), x.prova, t.g[x.gravidade], x.onde, [x.texto, x.passos, x.corrigir].filter(Boolean).join('\n')]));
    if (!dados.manual) folha(t.folhas[2], [['ID', 8], [t.problema, 50], [t.criterio, 18], [t.decisao, 16], [t.nota, 60]], linhasDecisoes(dados, e, idioma).map(([, id, nome, crit, dec, nota]) => [id, nome, crit.join(', '), dec, nota]));
    return feitas;
  }

  // ---------- armazenamento (IndexedDB: aguenta as capturas, ao contrário do localStorage)
  const pedido = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function loja(modo, fn) {
    const a = indexedDB.open('auditoria-wcag', 1); a.onupgradeneeded = () => a.result.createObjectStore('validacoes', { keyPath: 'auditoria' });
    const bd = await pedido(a);
    try {
      const tx = bd.transaction('validacoes', modo);
      // Só está gravado quando a transação termina: sem confirmação não se diz «guardado»
      const fim = new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error || new Error('gravação anulada')); }); fim.catch(() => {});
      const r = await fn(tx.objectStore('validacoes'), tx);
      await fim; return r;
    } finally { bd.close(); }
  }
  // Versão do que está gravado (null se não há nada). Um separador com código antigo só muda «atualizado»
  const versaoDe = (g) => (g ? `${g.revisao || 0}|${g.atualizado || ''}` : null);
  // Decide se pode escrever por cima do que está gravado, sabendo a versão que este separador leu
  function decidirGravacao(guardada, lida, nova) {
    if (versaoDe(guardada) !== lida) return { conflito: true };
    return { conflito: false, registo: { ...nova, revisao: ((guardada && guardada.revisao) || 0) + 1 } };
  }
  const armazem = {
    ler: (id) => loja('readonly', (l) => pedido(l.get(id))),
    // Compara e escreve na mesma transação. Devolve { conflito, versao }
    gravar: (e, lida) => loja('readwrite', (l) => new Promise((ok, no) => {
      const g = l.get(e.auditoria); g.onerror = () => no(g.error);
      g.onsuccess = () => { try { const r = decidirGravacao(g.result, lida, e); if (r.conflito) return ok({ conflito: true }); const p = l.put(r.registo); p.onsuccess = () => ok({ conflito: false, versao: versaoDe(r.registo) }); p.onerror = () => no(p.error); } catch (x) { no(x); } };
    })),
    apagar: (id) => loja('readwrite', (l) => pedido(l.delete(id)))
  };

  return { LIMITE_TEXTO, IMAGEM, hoje, chave, decisaoDe, decidir, orfas, migrar, versaoDe, decidirGravacao, T, SO_MANUAL, paginaManual, esc, vazio, teste, limpar, contar, criteriosFinais, errosManuais, seccaoHtml, juntarAoRelatorio, preencherExcel, preenchido, armazem };
});
