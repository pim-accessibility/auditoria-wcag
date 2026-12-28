'use strict';
// Corre a auditoria do pedido e prepara a pasta a publicar: relatórios, capturas, ZIP e ficha.json.
// Uma auditoria falhada também é publicada, com o motivo, para a página nunca ficar à espera sem resposta.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const JSZip = require('jszip');
const { motivo } = require('../../src/carregar');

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

async function executar({ pedido: p, trabalho, publicar, execucao, nvda }) {
  fs.mkdirSync(publicar, { recursive: true });
  const ficha = { id: p.id, pedido: p.pedido || null, issue: p.issue || null, projeto: p.projeto, criada: new Date().toISOString(), idioma: p.idioma, urls: p.urls, estado: 'erro', execucao: execucao || null };
  if (p.erro) ficha.erro = p.erro;
  else {
    const args = ['--idioma', p.idioma, '--projeto', p.projeto, '--saida', trabalho];
    for (const u of p.urls) args.push('--url', u);
    if (!p.leitor) args.push('--sem-leitor');
    if (p.nvda) {
      // Pedido com NVDA mas sem ficheiro: o relatório tem de o dizer
      let f = nvda;
      if (!f || !fs.existsSync(f)) { f = `${trabalho}-nvda.json`; fs.writeFileSync(f, JSON.stringify({ erro: 'A execução em Windows falhou antes de o NVDA ler as páginas.', paginas: [] })); }
      args.push('--nvda', f);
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
        zip.file(n, fs.readFileSync(de));
      }
      fs.copyFileSync(path.join(trabalho, 'validacao.json'), path.join(publicar, 'validacao.json'));
      fs.writeFileSync(path.join(publicar, 'relatorio.zip'), await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
      Object.assign(ficha, { estado: 'concluida', resumen: res.resumen,
        falhadas: res.paginas.filter((x) => x.falha).map((x) => ({ url: x.url, motivo: motivo(x.falha, 'pt') })),
        // Um formato que falhou não entra na ficha como se existisse
        ficheiros: Object.fromEntries([...['html', 'pdf', 'xlsx'].map((x) => [x, `informe-${p.idioma}.${x}`]).filter(([, n]) => nomes.includes(n)), ['zip', 'relatorio.zip']]) });
      const emFalta = ['pdf', 'xlsx'].filter((x) => !ficha.ficheiros[x]); if (emFalta.length) ficha.emFalta = emFalta;
    }
  }
  fs.writeFileSync(path.join(publicar, 'ficha.json'), JSON.stringify(ficha, null, 1));
  return ficha;
}

if (require.main === module) {
  const [pedido, trabalho, publicar, nvda] = process.argv.slice(2);
  executar({ pedido: JSON.parse(fs.readFileSync(pedido, 'utf8')), trabalho, publicar, nvda, execucao: process.env.URL_EXECUCAO })
    .then((f) => console.log(`\n${f.estado}${f.erro ? `: ${f.erro}` : ''}`)).catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { executar };
