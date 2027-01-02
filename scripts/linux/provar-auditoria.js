#!/usr/bin/env node
'use strict';
// Prova, pela API local, que a ferramenta aberta faz uma auditoria completa de um HTML e a fecha bem.
// Uso: node scripts/linux/provar-auditoria.js   (com AUDITORIA_PORTA e AUDITORIA_DADOS iguais aos da ferramenta)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pedir, estado } = require('../../src/interface/porta');

const PORTA = Number(process.env.AUDITORIA_PORTA) || 4787, VERSAO = require('../../package.json').version;
const DADOS = path.resolve(process.env.AUDITORIA_DADOS || path.join(os.homedir(), 'Auditorias-WCAG'));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// Uma imagem sem alternativa: o relatório tem de trazer pelo menos um problema
const HTML = '<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Página de prova</title></head><body><main><h1>Página de prova</h1><p>Texto com acentos: ação.</p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="40" height="40"><a href="#fim">Ir para o fim</a><p id="fim">Fim</p></main></body></html>';
const api = async (metodo, caminho, corpo) => { const r = await pedir(PORTA, metodo, caminho, { corpo, prazo: 30000 }); assert.strictEqual(r.codigo, 200, `${metodo} ${caminho}: ${r.codigo} ${JSON.stringify(r.dados)}`); return r.dados; };

(async () => {
  let e; for (let i = 0; i < 60 && (e = await estado(PORTA)).tipo !== 'nossa'; i++) await esperar(500);
  assert.strictEqual(e.tipo, 'nossa', 'a ferramenta não respondeu em /api/identidade'); assert.strictEqual(e.versao, VERSAO);
  console.log(`Ferramenta aberta: versão ${e.versao}, processo ${e.pid}`);

  const { id: subida } = await api('POST', '/api/subidas');
  const envio = await fetch(`http://127.0.0.1:${PORTA}/api/subidas/${subida}/ficheiro?caminho=prova.html`, { method: 'PUT', headers: { 'X-Auditoria': '1' }, body: HTML }); assert.strictEqual(envio.status, 200);
  const { id } = await api('POST', '/api/auditorias', { subida, idioma: 'pt', projeto: 'Prova', leitor: true });
  const limite = Date.now() + 10 * 60000; let t;
  while ((t = (await api('GET', '/api/estado')).trabalho)) { assert.ok(Date.now() < limite, 'a auditoria não acabou a tempo'); await esperar(1000); }

  const pasta = path.join(DADOS, id), meta = JSON.parse(fs.readFileSync(path.join(pasta, 'auditoria.json'), 'utf8'));
  assert.strictEqual(meta.estado, 'concluida', `${meta.erro}\n${fs.readFileSync(path.join(pasta, 'auditoria.log'), 'utf8').slice(-3000)}`);
  for (const [f, inicio] of [['informe-pt.html', '<!'], ['informe-pt.pdf', '%PDF'], ['informe-pt.xlsx', 'PK']]) {
    const r = await fetch(`http://127.0.0.1:${PORTA}/historico/${id}/${f}`), b = Buffer.from(await r.arrayBuffer());
    assert.strictEqual(r.status, 200, f); assert.ok(b.length > 2000 && b.toString('latin1').trimStart().toLowerCase().startsWith(inicio.toLowerCase()), `${f} não é o ficheiro esperado`);
    console.log(`${f}: ${b.length} bytes`);
  }
  const r = JSON.parse(fs.readFileSync(path.join(pasta, 'resultados.json'), 'utf8')), texto = JSON.stringify(r);
  assert.ok(texto.includes('1.1.1'), 'a imagem sem alternativa não aparece nos resultados');
  assert.ok(r.paginas.length === 1 && !r.paginas[0].falha && !r.resumen.incompleta, `auditoria incompleta: ${JSON.stringify(r.resumen.incompleta || r.paginas)}`);
  assert.ok((r.resumen.leitor || {}).frases > 0, 'o leitor de ecrã virtual não leu a página');
  await api('POST', '/api/encerrar', { cancelar: false });
  for (let i = 0; i < 60 && fs.existsSync(path.join(DADOS, '.trinco')); i++) await esperar(500);
  assert.strictEqual((await estado(PORTA)).tipo, 'livre', 'a porta ficou ocupada'); assert.ok(!fs.existsSync(path.join(DADOS, '.trinco')), 'o trinco ficou na pasta de dados');
  console.log('Auditoria completa e ferramenta fechada.');
})().catch((e) => { console.error(`FALHOU: ${e.message}`); process.exitCode = 1; });
