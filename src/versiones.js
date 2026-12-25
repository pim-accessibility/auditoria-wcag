'use strict';
// Versiones exactas de cada herramienta, para el informe y la trazabilidad de cada resultado.
const path = require('path');
const fs = require('fs');

function version(paquete) {
  // Algunos paquetes no exportan package.json: se lee desde el directorio del módulo
  let dir = path.dirname(require.resolve(paquete));
  for (let i = 0; i < 6; i++) {
    const p = path.join(dir, 'package.json');
    if (fs.existsSync(p)) { const j = JSON.parse(fs.readFileSync(p, 'utf8')); if (j.name === paquete) return j.version; }
    dir = path.dirname(dir);
  }
  return 'desconocida';
}

const v = {
  core: version('@qualweb/core'), act: version('@qualweb/act-rules'), wcag: version('@qualweb/wcag-techniques'),
  bp: version('@qualweb/best-practices'), driver: version('@qualweb/playwright-driver'),
  leitor: version('@guidepup/virtual-screen-reader'),
  axe: require('axe-core').version, playwright: version('playwright'), herramienta: require('../package.json').version
};
module.exports = {
  ...v,
  qualweb: `core ${v.core} · act-rules ${v.act} · wcag-techniques ${v.wcag} · best-practices ${v.bp}`,
  axeTexto: `axe-core ${v.axe}`,
  playwrightTexto: `playwright ${v.playwright}`
};
