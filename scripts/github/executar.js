'use strict';
// Fases da auditoria no GitHub:
//   executar.js lote <pedido.json> <k> <pasta>                                 analisa o lote k (uma máquina por lote)
//   executar.js <pedido.json> <trabalho> <publicar> [nvda.json] [pasta dos lotes] [pasta dos PDF] [voiceover.json]   junta os lotes, ou faz tudo se o pedido não tiver lotes
// Corre a auditoria do pedido e prepara a pasta a publicar: relatórios, capturas, ZIP e ficha.json.
// Uma auditoria falhada também é publicada, com o motivo, para a página nunca ficar à espera sem resposta.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const JSZip = require('jszip');
const { motivo } = require('../../src/carregar');
const { gravarHtml } = require('./pedido');
const relatorioPdfs = require('../../src/pdf/relatorio');

function correr(args) {
  return new Promise((ok) => {
    const f = spawn(process.execPath, [path.join(__dirname, '../../bin/auditar.js'), ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let erro = '';
    f.stdout.on('data', (d) => process.stdout.write(d));
    f.stderr.on('data', (d) => { erro += d; process.stderr.write(d); });
    f.on('close', (codigo) => ok({ codigo, erro: (/Erro: (.*)/.exec(erro) || [])[1] || erro.trim().split('\n')[0] }));
  });
}
function listar(d, base = d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listar(path.join(d, e.name), base) : [path.relative(base, path.join(d, e.name)).split(path.sep).join('/')])); }

// O texto do pedido só passa como argumento de um processo, nunca por um shell
const argsAnalise = (p) => ['--idioma', p.idioma, '--projeto', p.projeto, ...p.urls.flatMap((u) => ['--url', u]), ...(p.leitor ? [] : ['--sem-leitor'])];
async function analisarLote({ pedido: p, lote, pasta }) {
  const r = await correr([...argsAnalise(p), '--lote', `${lote}/${p.lotes}`, '--saida', pasta]);
  if (r.codigo !== 0) throw new Error(r.erro || 'A análise do lote terminou com um erro.');
}

// Relatório dos PDF, à parte do das páginas. Se a validação falhou, o relatório e a ficha dizem-no. Devolve o nome do ficheiro
function juntarPdfs({ pedido: p, pasta, publicar, ficha }) {
  const ler = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
  const recolha = pasta ? ler(path.join(pasta, 'recolha.json')) : null, feitos = pasta && fs.existsSync(path.join(pasta, 'relatorios')) ? listar(path.join(pasta, 'relatorios')).filter((n) => /(^|\/)resultados\.json$/.test(n)).sort() : [];
  // Um ficheiro por cada parte validada; um PDF de uma parte que falhou fica como «por analisar»
  const lidos = feitos.map((n) => ler(path.join(pasta, 'relatorios', n))).filter((x) => x && Array.isArray(x.documentos));
  const resultados = lidos.length ? { ...lidos[0], documentos: lidos.flatMap((x) => x.documentos).sort((a, z) => (a.nome < z.nome ? -1 : 1)), verapdf_versao: lidos.map((x) => x.verapdf_versao).find(Boolean) || '', verapdf_erro: lidos.map((x) => x.verapdf_erro).find(Boolean) || '' } : null, nome = `pdfs-${p.idioma}.html`;
  ficha.pdfs = relatorioPdfs.resumir(recolha, resultados);
  fs.writeFileSync(path.join(publicar, nome), relatorioPdfs.gerar({ recolha, resultados, idioma: p.idioma, projeto: p.projeto, data: new Date().toISOString().slice(0, 16).replace('T', ' ') }));
  return nome;
}

async function executar({ pedido: p, trabalho, publicar, execucao, nvda, voiceover, lotes, pdfs }) {
  fs.mkdirSync(publicar, { recursive: true });
  const ficha = { id: p.id, pedido: p.pedido || null, issue: p.issue || null, projeto: p.projeto, ...(p.inicio ? { inicio: p.inicio } : {}), criada: new Date().toISOString(), idioma: p.idioma, urls: p.html ? [p.html.nome] : p.urls, estado: 'erro', execucao: execucao || null };
  let nomePdfs = null; if (p.pdfs && !p.erro) try { nomePdfs = juntarPdfs({ pedido: p, pasta: pdfs, publicar, ficha }); } catch (e) { ficha.pdfs = { estado: 'erro' }; console.error('PDF:', e.message); } // nunca impede o relatório das páginas
  if (p.erro) ficha.erro = p.erro;
  else {
    const args = [...(p.lotes ? ['--juntar', lotes, '--idioma', p.idioma, '--projeto', p.projeto] : argsAnalise(p)), ...(p.html ? ['--html', gravarHtml(p.html, `${trabalho}-html`)] : []), '--saida', trabalho];
    if (p.nvda) {
      // Pedido com NVDA mas sem ficheiro: o relatório tem de o dizer
      let f = nvda;
      if (!f || !fs.existsSync(f)) { f = `${trabalho}-nvda.json`; fs.writeFileSync(f, JSON.stringify({ erro: 'A execução em Windows falhou antes de o NVDA ler as páginas.', paginas: [] })); }
      args.push('--nvda', f);
    }
    if (p.voiceover) {
      let f = voiceover;
      if (!f || !fs.existsSync(f)) { f = `${trabalho}-voiceover.json`; fs.writeFileSync(f, JSON.stringify({ erro: 'A execução em Mac falhou antes de o VoiceOver ler as páginas.', paginas: [] })); }
      args.push('--voiceover', f);
    }
    const r = await correr(args);
    if (r.codigo !== 0) ficha.erro = r.erro || 'A auditoria terminou com um erro. Ver o registo da execução.';
    else {
      const res = JSON.parse(fs.readFileSync(path.join(trabalho, 'resultados.json'), 'utf8'));
      const zip = new JSZip();
      const nomes = listar(trabalho).filter((n) => /^informe-/.test(n) || /^evidencias\/.*\.jpg$/.test(n));
      for (const n of nomes) {
        const de = path.join(trabalho, n), para = path.join(publicar, n);
        fs.mkdirSync(path.dirname(para), { recursive: true }); fs.copyFileSync(de, para);
        zip.file(n, fs.readFileSync(de), { compression: /\.(jpg|xlsx)$/.test(n) ? 'STORE' : 'DEFLATE' }); // imagens e Excel já vêm comprimidos
      }
      if (nomePdfs) zip.file(nomePdfs, fs.readFileSync(path.join(publicar, nomePdfs)));
      fs.copyFileSync(path.join(trabalho, 'validacao.json'), path.join(publicar, 'validacao.json'));
      fs.writeFileSync(path.join(publicar, 'relatorio.zip'), await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
      Object.assign(ficha, { estado: 'concluida', resumen: res.resumen,
        falhadas: res.paginas.filter((x) => x.falha).map((x) => ({ url: p.html ? x.nombre : x.url, motivo: motivo(x.falha, 'pt') })),
        // Um formato que falhou não entra na ficha como se existisse
        ficheiros: Object.fromEntries([...[...['html', 'pdf', 'xlsx'].map((x) => [x, `informe-${p.idioma}.${x}`]), ['anexos', `informe-${p.idioma}-anexos.pdf`], ['auditor', `informe-${p.idioma}-auditor.html`]].filter(([, n]) => nomes.includes(n)), ['zip', 'relatorio.zip']]) });
      const emFalta = ['pdf', 'xlsx', 'auditor'].filter((x) => !ficha.ficheiros[x]); if (emFalta.length) ficha.emFalta = emFalta;
    }
  }
  if (nomePdfs) ficha.ficheiros = { ...ficha.ficheiros, pdfs: nomePdfs };
  ficha.terminada = new Date().toISOString();
  fs.writeFileSync(path.join(publicar, 'ficha.json'), JSON.stringify(ficha, null, 1));
  return ficha;
}

if (require.main === module) {
  const a = process.argv.slice(2), ler = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  (a[0] === 'lote' ? analisarLote({ pedido: ler(a[1]), lote: a[2], pasta: a[3] })
    : executar({ pedido: ler(a[0]), trabalho: a[1], publicar: a[2], nvda: a[3], lotes: a[4], pdfs: a[5], voiceover: a[6], execucao: process.env.URL_EXECUCAO })
      .then((f) => console.log(`\n${f.estado}${f.erro ? `: ${f.erro}` : ''}`))).catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { executar, analisarLote };
