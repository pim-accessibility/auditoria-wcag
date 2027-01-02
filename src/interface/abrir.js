'use strict';
// Em Linux: abrir o browser e mostrar avisos sem terminal. Cada programa corre desligado do launcher, sem pipes,
// porque o xdg-open pode ficar vivo enquanto o browser estiver aberto
const { spawn } = require('child_process');

// true se o programa acabou bem ou continua aberto ao fim do prazo; false se não existe ou falhou
function lancar(cmd, args, prazo = 5000) {
  return new Promise((ok) => {
    let filho; try { filho = spawn(cmd, args, { detached: true, stdio: 'ignore' }); } catch (e) { return ok(false); }
    const t = setTimeout(() => { filho.unref(); ok(true); }, prazo);
    filho.once('error', () => { clearTimeout(t); ok(false); });
    filho.once('exit', (codigo) => { clearTimeout(t); ok(codigo === 0); });
  });
}
async function primeiro(lista, tentar = lancar) { for (const [cmd, ...args] of lista) if (await tentar(cmd, args)) return cmd; return null; }

const abrirEndereco = (url, tentar) => primeiro([['xdg-open', url], ['gio', 'open', url]], tentar);
// Primeiro as janelas, que ficam à vista até serem fechadas; uma notificação desaparece
const TITULO = 'Auditoria WCAG';
const mostrar = (texto, tentar = (cmd, args) => lancar(cmd, args, 1500)) => primeiro([['zenity', '--info', '--no-markup', `--title=${TITULO}`, `--text=${texto}`], ['kdialog', '--title', TITULO, '--msgbox', texto], ['notify-send', '--urgency=critical', TITULO, texto]], tentar);
// Devolve se o browser abriu. Se não, o endereço aparece na consola e, se houver com quê, numa janela
async function abrirOuMostrar(url, { escrever = console.log, tentar } = {}) {
  if (await abrirEndereco(url, tentar)) return true;
  const texto = `A ferramenta está aberta, mas não foi possível abrir o browser. Abra o browser e escreva este endereço: ${url}`;
  escrever(texto); await mostrar(texto, tentar); return false;
}
module.exports = { abrirOuMostrar, mostrar, lancar };
