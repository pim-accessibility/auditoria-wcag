'use strict';
// Estado, progresso e tempos de cada auditoria, a partir das fases reais da execução no GitHub (auditar.yml) e da ficha publicada.
// Sem DOM nem rede, para se poder testar; usado por app.js. Nada é estimado: a percentagem conta tarefas terminadas.
(function (raiz, fazer) { if (typeof module === 'object' && module.exports) module.exports = fazer(); else raiz.Acompanhar = fazer(); })(typeof self !== 'undefined' ? self : this, () => {
  const ESTADOS = { aguardar: 'A aguardar', iniciar: 'A iniciar', executar: 'Em execução', analisar: 'A analisar páginas', relatorio: 'A gerar relatório', concluida: 'Concluída', 'com-erros': 'Concluída com erros', falhou: 'Falhou', cancelada: 'Cancelada', interrompida: 'Interrompida' };
  const FINAIS = ['concluida', 'com-erros', 'falhou', 'cancelada', 'interrompida'];
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const terminou = (j) => !!j && j.status === 'completed';
  const correu = (j) => terminou(j) && j.conclusion !== 'skipped';
  const maisRecente = (l) => l.filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] || null;

  // Páginas do lote k de n: a mesma repartição alternada de bin/auditar.js (doLote)
  const noLote = (total, k, n) => { let c = 0; for (let i = 0; i < total; i++) if (i % n === k - 1) c++; return c; };

  // Dados do pedido (issue criada pela página). null se não for legível
  function lerPedido(corpo) {
    try { const j = JSON.parse(/```json\s*([\s\S]*?)```/.exec(corpo || '')[1]); return { urls: j.html ? [String(j.html.nome || 'Ficheiro HTML')] : [...new Set((j.urls || []).map(String))], pedido: j.pedido || null }; } catch (e) { return null; }
  }
  // A issue que deu origem à execução: mesmo título, criada até cinco minutos antes
  const issueDe = (run, issues) => issues.find((i) => i.title === run.display_title && Date.parse(run.created_at) - Date.parse(i.created_at) >= -5000 && Date.parse(run.created_at) - Date.parse(i.created_at) < 300000) || null;

  // Auditoria a decorrer, ou terminada no GitHub mas ainda sem ficha publicada. total: número de páginas, ou null se não se sabe
  function daExecucao(run, jobs, total) {
    const j = jobs || [], de = (re) => j.find((x) => re.test(x.name));
    const pedido = de(/^pedido$/), nvda = de(/^nvda$/), vo = de(/^voiceover$/), pdf = de(/^pdf$/), relatorio = de(/^relatorio$/), guardar = de(/^guardar$/), pagina = de(/^pagina\b/);
    const lotes = j.map((x) => ({ x, k: +(/^analisar \((\d+)\)$/.exec(x.name) || [])[1] })).filter((l) => l.k);
    const n = total && lotes.length ? lotes.length : 0;
    // O relatório analisa as páginas quando o pedido não tem lotes
    const soma = (f) => (n ? lotes.filter((l) => f(l.x)).reduce((s, l) => s + noLote(total, l.k, n), 0) : f(relatorio) ? total : 0);
    const paginas = total ? { feitas: soma((x) => terminou(x) && x.conclusion === 'success'), total } : null;
    // Tarefas previstas: ler o pedido, cada página, as leituras do NVDA e do VoiceOver e os PDF (se pedidos), o relatório, guardá-lo e publicá-lo
    let progresso = null;
    if (terminou(pedido)) {
      const leitores = [nvda, vo].filter((x) => x && x.conclusion !== 'skipped'), comPdf = pdf && pdf.conclusion !== 'skipped', unidades = total || lotes.length;
      const feitas = 1 + (total ? soma(terminou) : lotes.filter((l) => terminou(l.x)).length) + leitores.filter(terminou).length + (comPdf && terminou(pdf) ? 1 : 0) + [relatorio, guardar, pagina].filter(correu).length;
      const previstas = 1 + unidades + leitores.length + (comPdf ? 1 : 0) + 3;
      progresso = { feitas, total: previstas, percentagem: Math.floor((100 * feitas) / previstas) };
    }
    const base = { inicio: run.run_started_at || run.created_at, fim: null, paginas, progresso, detalhe: '',
      atualizada: maisRecente([run.created_at, ...j.flatMap((x) => [x.started_at, x.completed_at, ...(x.steps || []).flatMap((s) => [s.started_at, s.completed_at])])]) };
    const com = (estado, detalhe, extra) => ({ ...base, estado, detalhe: detalhe || '', ...extra });
    if (run.status === 'completed') {
      if (run.conclusion === 'success') return com('relatorio', 'A publicar na página');
      const m = { cancelled: 'A execução foi cancelada', timed_out: 'A execução passou o tempo máximo' };
      return com('falhou', m[run.conclusion] || 'A execução parou com um erro', { fim: run.updated_at || base.atualizada });
    }
    if (run.status !== 'in_progress' || !j.length) return com(run.status === 'in_progress' ? 'iniciar' : 'aguardar', run.status === 'in_progress' ? '' : 'Na fila do GitHub');
    if (relatorio && relatorio.status === 'in_progress' && !lotes.length) return com('executar', 'Análise e relatório na mesma máquina');
    if (relatorio && (relatorio.status === 'in_progress' || terminou(relatorio))) return com('relatorio', pagina ? 'A publicar na página' : guardar ? 'A guardar' : '');
    const passo = (x) => (x.steps || []).some((s) => s.name === 'Analisar o lote' && s.status !== 'queued' && s.status !== 'pending');
    if (lotes.some((l) => !terminou(l.x))) return lotes.some((l) => terminou(l.x) || passo(l.x)) ? com('analisar') : com('iniciar', 'A preparar as máquinas');
    if (lotes.length && nvda && !terminou(nvda)) return com('executar', 'Páginas analisadas. Falta a leitura com o NVDA');
    if (lotes.length && vo && !terminou(vo)) return com('executar', 'Páginas analisadas. Falta a leitura com o VoiceOver');
    if (lotes.length && pdf && !terminou(pdf)) return com('executar', 'Páginas analisadas. Falta validar os PDF');
    return com(lotes.length ? 'relatorio' : 'iniciar');
  }

  // Início: o da ficha; nas auditorias antigas, o do identificador (AAAAMMDD-HHMM, em UTC)
  function inicioDe(f) {
    if (f.inicio) return f.inicio;
    const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)-/.exec(f.id || ''); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00.000Z` : null;
  }
  // Auditoria publicada
  function daFicha(f) {
    const base = { inicio: inicioDe(f), fim: f.terminada || f.criada, atualizada: f.terminada || f.criada, progresso: null, paginas: null };
    if (f.estado !== 'concluida') return { ...base, estado: ['cancelada', 'interrompida'].includes(f.estado) ? f.estado : 'falhou', detalhe: f.erro || '' };
    const s = f.resumen || {}, falhadas = (f.falhadas || []).length, total = (f.urls || []).length || s.paginas || 0, feitas = Math.max(0, total - falhadas), motivos = [];
    if (falhadas) motivos.push(`${plural(falhadas, 'página não analisada', 'páginas não analisadas')}`);
    if (s.incompleta) {
      const parcial = new Set([...(s.incompleta.qualweb || []), ...(s.incompleta.navegador || [])]).size;
      if (parcial) motivos.push(`análise parcial em ${plural(parcial, 'página', 'páginas')}`);
      if (s.incompleta.avisos) motivos.push(plural(s.incompleta.avisos, 'aviso de análise', 'avisos de análise'));
    }
    for (const [k, n] of [['nvda', 'NVDA'], ['voiceover', 'VoiceOver']]) if (s[k] && s[k].paginas < feitas) motivos.push(`o ${n} leu ${s[k].paginas} de ${plural(feitas, 'página', 'páginas')}`);
    if (f.pdfs && f.pdfs.estado === 'erro') motivos.push('os PDF não foram validados'); else if (f.pdfs && f.pdfs.estado === 'incompleta') motivos.push(f.pdfs.porAnalisar ? `${f.pdfs.porAnalisar} PDF por analisar` : 'análise parcial dos PDF');
    if ((f.emFalta || []).length) motivos.push(`sem ${f.emFalta.map((x) => ({ pdf: 'PDF', xlsx: 'Excel', auditor: 'o relatório do auditor' }[x] || x)).join(' nem ')}`);
    return { ...base, paginas: { feitas, total }, estado: motivos.length || s.incompleta ? 'com-erros' : 'concluida', detalhe: motivos.join('; ') };
  }

  function duracao(ms) {
    if (!(ms >= 0)) return '—';
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h} h ${m} min` : m ? `${m} min` : `${s} s`;
  }
  // Espera até à próxima consulta, em ms. A API pública dá 60 consultas por hora: reparte as que restam até à renovação
  function intervalo({ ativas, consultas = 1, restantes = null, renova = 0, agora }) {
    const base = ativas ? 60000 : 300000; if (restantes === null) return base;
    const falta = Math.max(0, renova - agora); if (!falta) return base;
    if (restantes <= 2) return falta + 2000;
    return Math.max(base, Math.ceil((falta * consultas) / (restantes - 2)));
  }
  return { ESTADOS, FINAIS, noLote, lerPedido, issueDe, daExecucao, daFicha, inicioDe, duracao, intervalo };
});
