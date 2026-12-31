'use strict';
// VoiceOver neste Mac: diz se está pronto a usar e lê as páginas num processo à parte (scripts/voiceover/ler.js).
// A sessão de um login passa de um processo para o outro em memória, nunca pelo disco.
const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { ambiente } = require('../../scripts/voiceover/preparar');
const PASTA = path.join(__dirname, '../../scripts/voiceover');
const PERMISSAO = '/private/var/db/Accessibility/.VoiceOverAppleScriptEnabled';

const MOTIVOS = {
  mac: 'O VoiceOver só existe em Mac.',
  preparar: 'Falta preparar o VoiceOver. No Terminal, na pasta da ferramenta: npm run preparar-voiceover',
  permissao: 'Falta uma permissão. Abra o Utilitário VoiceOver, escolha «Geral» e ative «Permitir que o VoiceOver seja controlado com AppleScript».'
};
function estado({ plataforma = process.platform, pasta = PASTA, permissao = PERMISSAO } = {}) {
  const falta = plataforma !== 'darwin' ? 'mac' : !fs.existsSync(path.join(pasta, 'node_modules/.preparado')) ? 'preparar' : !fs.existsSync(permissao) ? 'permissao' : null;
  return { disponivel: !falta, falta, motivo: falta && MOTIVOS[falta] };
}

// Devolve sempre um resultado: se algo falhar, traz o motivo, que o relatório mostra
function ler(paginas, { avisar = () => {}, escrever = console.log, script = path.join(PASTA, 'ler.js'), prazo = 60 * 60000 } = {}) {
  return new Promise((ok) => {
    let filho = null, fim = false, t = null, lidas = []; // o que já foi lido não se perde se o resto falhar
    const matar = () => { try { filho.kill('SIGTERM'); } catch (e) { /* já saiu */ } };
    const acabar = (r) => { if (fim) return; fim = true; clearTimeout(t); process.off('exit', matar); ok(r); };
    try { filho = fork(script, ['--ipc'], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: ambiente() }); } catch (e) { return ok({ erro: e.message, paginas: [] }); }
    process.on('exit', matar); // cancelar a auditoria também desliga o VoiceOver
    t = setTimeout(() => { matar(); acabar({ erro: 'O VoiceOver não terminou a tempo.', paginas: lidas }); }, prazo);
    for (const s of [filho.stdout, filho.stderr]) s.on('data', (d) => String(d).split('\n').filter((l) => l.trim()).forEach((l) => escrever(l)));
    filho.on('message', (m) => { if (m.pagina !== undefined) avisar(m.pagina); if (m.parcial) lidas = m.parcial.paginas; if (m.resultado) acabar(m.resultado); });
    filho.on('error', (e) => acabar({ erro: e.message, paginas: [] }));
    filho.on('close', (c) => acabar({ erro: `O VoiceOver parou antes de terminar (código ${c}).`, paginas: lidas }));
    filho.send({ paginas: paginas.map((p) => ({ url: p.url, nome: p.mostrar || p.url, login: p.login, almacenamiento: p.almacenamiento, manterCookies: p.manterCookies })) }, () => {});
  });
}
module.exports = { estado, ler };
