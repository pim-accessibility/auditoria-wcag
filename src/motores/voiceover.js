'use strict';
// VoiceOver neste Mac: diz se está pronto a usar e lê as páginas num processo à parte (scripts/voiceover/ler.js).
// A sessão de um login passa de um processo para o outro em memória, nunca pelo disco.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fork, execFileSync } = require('child_process');
const PASTA = path.join(__dirname, '../../scripts/voiceover');
const PERMISSAO = '/private/var/db/Accessibility/.VoiceOverAppleScriptEnabled';

const MOTIVOS = {
  mac: 'O VoiceOver só existe em Mac.',
  preparar: 'Falta preparar o VoiceOver. No Terminal, na pasta da ferramenta: npm run preparar-voiceover',
  permissao: 'Falta uma permissão. Abra o Utilitário VoiceOver, escolha «Geral» e ative «Permitir que o VoiceOver seja controlado com AppleScript».',
  teclas: 'O Mac não deixa a ferramenta enviar teclas ao VoiceOver. Feche-a e abra-a pelo atalho «Auditoria WCAG». Se este aviso continuar, autorize «Auditoria WCAG» em Definições do Sistema › Privacidade e segurança › Acessibilidade.'
};
const BOAS_VINDAS = 'Antes da primeira leitura, ligue o VoiceOver com Cmd + F5. Se aparecer a janela de boas-vindas, marque para não a voltar a mostrar e escolha «Usar VoiceOver». Desligue-o com Cmd + F5.';
// O que o Guidepup diz em inglês, dito de forma a saber o que fazer
const ERROS = [[/not running|cannot be started/i, `O VoiceOver não arrancou. ${BOAS_VINDAS}`], [/unable to send keys/i, MOTIVOS.teclas], [/unable to activate/i, 'O navegador de testes não passou para a frente. Em Definições do Sistema › Privacidade e segurança › Automação, confirme que «Auditoria WCAG» pode controlar o que lá aparece.']];
const explicar = (erro) => { const e = erro && ERROS.find(([re]) => re.test(erro)); return e ? e[1] : erro; };
// Perguntas ao macOS, sem abrir pedidos nem mudar nada: «null» quando não se consegue saber
const perguntar = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return null; } };
const MAC = {
  teclas: () => ({ true: true, false: false })[perguntar('/usr/bin/osascript', ['-l', 'JavaScript', '-e', 'ObjC.import("CoreGraphics"); ObjC.bindFunction("CGPreflightPostEventAccess", ["bool", []]); String(!!$.CGPreflightPostEventAccess())'])] ?? null,
  boasVindas: () => perguntar('/usr/bin/defaults', ['read', 'com.apple.VoiceOverTraining', 'doNotShowSplashScreen']) !== '1'
};
// O Playwright não oferece o Chrome para testes em macOS 13, mas a versão do macOS 14 funciona a partir do 13.0.
// Com PLAYWRIGHT_BROWSERS_PATH=0, o browser fica em scripts/voiceover/node_modules
function ambiente({ versao = os.release(), arq = process.arch, env = process.env } = {}) {
  const antigo = parseInt(versao, 10) === 22 ? { PLAYWRIGHT_HOST_PLATFORM_OVERRIDE: arq === 'arm64' ? 'mac14-arm64' : 'mac14' } : {};
  return { ...antigo, ...env, PLAYWRIGHT_BROWSERS_PATH: '0' };
}
function estado({ plataforma = process.platform, pasta = PASTA, permissao = PERMISSAO, mac = MAC } = {}) {
  const falta = plataforma !== 'darwin' ? 'mac' : !fs.existsSync(path.join(pasta, 'node_modules/.preparado')) ? 'preparar' : !fs.existsSync(permissao) ? 'permissao' : mac.teclas() === false ? 'teclas' : null;
  return { disponivel: !falta, falta, motivo: falta && MOTIVOS[falta], aviso: !falta && mac.boasVindas() ? BOAS_VINDAS : null };
}

// Devolve sempre um resultado: se algo falhar, traz o motivo, que o relatório mostra
function ler(paginas, { avisar = () => {}, escrever = console.log, script = path.join(PASTA, 'ler.js'), prazo = 60 * 60000 } = {}) {
  return new Promise((ok) => {
    let filho = null, fim = false, t = null, lidas = []; // o que já foi lido não se perde se o resto falhar
    const matar = () => { try { filho.kill('SIGTERM'); } catch (e) { /* já saiu */ } };
    const acabar = (r) => { if (fim) return; fim = true; clearTimeout(t); process.off('exit', matar); ok({ ...r, erro: explicar(r.erro), paginas: (r.paginas || []).map((p) => (p.erro ? { ...p, erro: explicar(p.erro) } : p)) }); };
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
module.exports = { estado, ler, ambiente, explicar };
