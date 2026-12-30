// Prepara una versión nueva de la web:
//   1. Escribe lo que cambia en NOVEDADES.md, en un apartado «## 1.1».
//   2. node herramientas/publicar.js 1.1            → la prepara (commit y etiqueta), sin publicar nada
//      node herramientas/publicar.js 1.1 --publicar → y además la sube a GitHub: a tus amigas les saldrá el aviso
// Quien no la tenga usa instalador/Instalar_Videojuegos.cmd, que descarga siempre la última versión.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const RAIZ = path.join(__dirname, '..');
const WEB = path.join(RAIZ, 'web');
const [version, opcion] = process.argv.slice(2);
const git = (...argumentos) => execFileSync('git', ['-C', RAIZ, ...argumentos], { encoding: 'utf8' }).trim();
const parar = motivo => { console.error(motivo); process.exit(1); };

// 1.1 para lo que se nota al usarla; 1.1.1 para un retoque pequeño
if (!/^\d+\.\d+(\.\d+)?$/.test(version || '')) parar('Falta el número de versión. Ejemplo: node herramientas/publicar.js 1.1');
const etiqueta = `v${version}`;
if (!git('tag', '-l', etiqueta)) preparar();
else console.log(`La ${version} ya estaba preparada.`);

if (opcion === '--publicar') {
  // Primero la etiqueta, con los archivos; después main, que es donde las webs miran si hay versión nueva
  git('push', 'origin', etiqueta);
  git('push', '-u', 'origin', 'main');
  console.log(`Publicada la ${version}.`);
}

function preparar() {
  if (git('status', '--porcelain', '--', ':!NOVEDADES.md')) parar('Hay cambios sin commit. Guárdalos antes de preparar la versión');
  // La pantalla sale de la app: si allí ha cambiado algo que aquí no está, se para
  try { execFileSync(process.execPath, [path.join(__dirname, 'traer-de-la-app.js'), '--comprobar'], { stdio: ['ignore', 'ignore', 'inherit'] }); } catch { process.exit(1); }

  const novedades = (fs.readFileSync(path.join(RAIZ, 'NOVEDADES.md'), 'utf8').split(/^## /m).find(t => t.split('\n')[0].trim() === version) || '')
    .split('\n').filter(linea => linea.startsWith('- ')).map(linea => linea.slice(2).trim());
  if (!novedades.length) parar(`Escribe antes las novedades de la ${version} en NOVEDADES.md`);

  // La huella de cada archivo: con ella, el instalador y las actualizaciones comprueban que ha llegado bien.
  // Se le pregunta a Git cuáles son: así nunca entra nada de web/data
  const nombres = git('-c', 'core.quotepath=false', 'ls-files', 'web').split('\n').map(n => n.slice('web/'.length)).filter(n => n !== 'version.json');
  nombres.filter(n => n.endsWith('.js')).forEach(n => execFileSync(process.execPath, ['--check', path.join(WEB, n)]));
  const archivos = Object.fromEntries(nombres.map(n => [n, crypto.createHash('sha256').update(fs.readFileSync(path.join(WEB, n))).digest('hex')]));
  const { origen } = JSON.parse(fs.readFileSync(path.join(WEB, 'version.json'), 'utf8'));
  fs.writeFileSync(path.join(WEB, 'version.json'), JSON.stringify({ version, origen, novedades, archivos }, null, 2) + '\n');

  git('add', 'NOVEDADES.md', 'web/version.json');
  git('commit', '-q', '-m', `Versión ${version}\n\n${novedades.map(n => `- ${n}`).join('\n')}\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`);
  git('tag', etiqueta);
  console.log(`Preparada la ${version}, sin publicar.`);
}
