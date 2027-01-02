'use strict';
// Conversa com o servidor da interface: quem está na porta, e pedidos simples à API
const http = require('http');

function pedir(porta, metodo, caminho, { corpo, prazo = 2000 } = {}) {
  return new Promise((ok, falha) => {
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: metodo, agent: false, headers: { 'X-Auditoria': '1', 'Content-Type': 'application/json' } }, (res) => {
      let t = ''; res.setEncoding('utf8'); res.on('data', (c) => { t += c; }); res.on('error', falha);
      res.on('end', () => { clearTimeout(limite); let dados = null; try { dados = JSON.parse(t); } catch (e) { /* não é JSON */ } ok({ codigo: res.statusCode, dados }); });
    });
    const limite = setTimeout(() => req.destroy(Object.assign(new Error('Não respondeu a tempo.'), { code: 'PRAZO' })), prazo); // prazo total, também para respostas que nunca acabam
    req.on('error', (e) => { clearTimeout(limite); falha(e); });
    req.end(corpo ? JSON.stringify(corpo) : undefined);
  });
}
// livre; nossa (com versão e pid); muda (aceita a ligação mas não responde); outra (é de outro programa)
async function estado(porta, prazo) {
  try { const { dados } = await pedir(porta, 'GET', '/api/identidade', { prazo }); return dados && dados.app === 'auditoria-wcag' ? { tipo: 'nossa', versao: dados.versao, pid: dados.pid } : { tipo: 'outra' }; }
  catch (e) { return { tipo: e.code === 'ECONNREFUSED' ? 'livre' : e.code === 'PRAZO' ? 'muda' : 'outra' }; }
}
module.exports = { pedir, estado };
