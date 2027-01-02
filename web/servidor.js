// Videojuegos: tu biblioteca de Steam en una web. Se abre con «Abrir Videojuegos.cmd». No necesita instalar paquetes.
//   videojuegos.js → lee Steam (nunca escribe en él) y guarda lo que apuntas; es el mismo de la app de Isi
//   partidas.js → guarda qué días juegas a cada juego y cuántas horas; también es el de la app
//   hltb.js → importa los juegos terminados de tu lista de HowLongToBeat
//   data/ → lo tuyo: lo que apuntas, qué es cada colección tuya y las portadas descargadas
//   version.json → qué versión es esta y de dónde salen las nuevas
// Solo responde a este ordenador (127.0.0.1): nadie más de tu red puede entrar.

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const PUERTO = Number(process.env.PUERTO) || 3211;
const DIRECCION = `http://127.0.0.1:${PUERTO}/`;
const PUBLICO = path.join(__dirname, 'publico');
const VERSION = path.join(__dirname, 'version.json');
const DATOS = path.join(__dirname, 'data');
const ANTERIOR = path.join(DATOS, 'version-anterior'); // copia de la versión de antes de actualizar
const REINICIAR = 75; // con este código de salida, el vigilante vuelve a arrancar la web
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

// Dónde está instalado Steam: lo dice Windows. Si no, se mira en la carpeta de siempre
function buscarSteam() {
  try {
    const texto = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return texto.match(/REG_SZ\s+(.+)/)[1].trim();
  } catch { return ''; }
}
process.env.STEAM_CARPETA ||= buscarSteam();
fs.mkdirSync(DATOS, { recursive: true });
const videojuegos = require('./videojuegos'); // después de saber dónde está Steam
const partidas = require('./partidas');
const hltb = require('./hltb');
const { leerDatos, guardarDatos } = require('./datos');

// Un error que se le explica a quien usa la web
class Aviso extends Error {}

// ---------- Tus colecciones de Steam ----------
// Cada persona ordena su Steam a su manera y les pone el nombre que quiere. Aquí se dice, una vez, qué es cada una:
//   data/videojuegos-colecciones.json → [['backlog', 'pendiente'], ['caza de logros', 'completado', true], ['terror', 'aparte', false, 'Terror']]
// En ese orden manda la primera si un juego está en varias: jugando, completado, pendiente y, al final, los logros.
// Las que van «aparte» salen en su propia pestaña. Si ninguna es de pendientes, sale toda la biblioteca (videojuegos.js)

const DESTINOS = ['jugando', 'completado', 'pendiente', 'logros', 'aparte'];
// Lo que parece por su nombre, para proponerlo ya marcado. Se mira en este orden
const PISTAS = [
  ['pendiente', /sin (terminar|acabar|empezar|jugar)|pendient|por jugar|backlog|to play|unplayed|unfinished/],
  ['logros', /logro|achievement|100\s?%|trofeo/],
  ['jugando', /jugando|playing|en curso|a medias|ahora/],
  ['completado', /complet|terminad|acabad|pasad|finished|beaten/],
];
const parece = nombre => {
  if (/^logros pendientes$/i.test(nombre)) return 'logros';
  return (PISTAS.find(([, pista]) => pista.test(nombre.toLowerCase())) || [null])[0];
};

function verColecciones() {
  let suyas;
  try {
    // Por «Ocultos» no se pregunta: si los has escondido en Steam, aquí tampoco se ven
    suyas = videojuegos.leerColecciones(videojuegos.leerCuenta().carpeta, (nombre, clave) => (clave === 'user-collections.hidden' ? '' : nombre));
    delete suyas[''];
  } catch (error) {
    console.error('No se pudo leer Steam:', error.message);
    throw new Aviso('No encuentro Steam en este ordenador. Tiene que estar instalado y haberse abierto con tu cuenta');
  }
  const guardadas = leerDatos(videojuegos.ARCHIVO_COLECCIONES, null);
  const elegida = nombre => {
    const [, estado, deLogros] = guardadas.find(([suyo]) => suyo === nombre.toLowerCase()) || [];
    return deLogros ? 'logros' : estado || null;
  };
  return {
    elegidas: Boolean(guardadas),
    // Las vacías no sirven; así tampoco salen las dinámicas, que Steam rellena sola y aquí no se pueden leer
    colecciones: Object.entries(suyas).filter(([, ids]) => ids.length).sort(([a], [b]) => a.localeCompare(b, 'es')).map(([nombre, ids]) => ({ nombre, juegos: ids.length, portadas: ids.slice(0, 6), destino: guardadas ? elegida(nombre) : parece(nombre) })),
  };
}

// elegidas: { nombre de la colección: uno de DESTINOS, o null si no se quiere ver }
async function guardarColecciones(elegidas) {
  const pares = Object.entries(elegidas || {}).filter(([, destino]) => destino !== null);
  if (pares.some(([, destino]) => !DESTINOS.includes(destino))) throw new Aviso('Eso no se puede elegir');
  pares.sort(([, a], [, b]) => DESTINOS.indexOf(a) - DESTINOS.indexOf(b));
  guardarDatos(videojuegos.ARCHIVO_COLECCIONES, pares.map(([nombre, destino]) => {
    if (destino === 'logros') return [nombre.toLowerCase(), 'completado', true];
    return destino === 'aparte' ? [nombre.toLowerCase(), destino, false, nombre] : [nombre.toLowerCase(), destino];
  }));
  return videojuegos.leer();
}

// ---------- Actualizaciones ----------
// En GitHub, version.json de la rama «main» dice cuál es la última versión y la huella (sha256) de cada archivo.
// Los archivos se bajan de la etiqueta de esa versión («v1.2»). Solo se cambia algo si han llegado todos y bien.

const leerVersion = () => JSON.parse(fs.readFileSync(VERSION, 'utf8'));
const huella = contenido => crypto.createHash('sha256').update(contenido).digest('hex');

async function bajar(direccion) {
  const respuesta = await fetch(direccion, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (!respuesta.ok) throw new Aviso(`GitHub ha respondido ${respuesta.status}. Prueba dentro de unos minutos`);
  return Buffer.from(await respuesta.arrayBuffer());
}

// «1.10» es más nueva que «1.9»
function esMasNueva(a, b) {
  const [x, y] = [a, b].map(v => String(v).split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

// La versión publicada, si es más nueva que esta; si no, null
async function buscarNueva() {
  const actual = leerVersion();
  const publicada = JSON.parse(await bajar(`${actual.origen}/main/web/version.json`));
  return esMasNueva(publicada.version, actual.version) ? publicada : null;
}

async function verVersion() {
  const { version, novedades } = leerVersion();
  const nueva = await buscarNueva().catch(() => null); // sin internet no pasa nada: ya se mirará otro día
  return { version, novedades, nueva: nueva && { version: nueva.version, novedades: nueva.novedades } };
}

async function actualizar() {
  const actual = leerVersion();
  const nueva = await buscarNueva();
  if (!nueva) throw new Aviso('Ya tienes la última versión');
  const archivos = Object.entries(nueva.archivos);
  // Solo archivos de la web: nunca los datos ni nada de fuera de esta carpeta
  if (!archivos.every(([nombre]) => /^(publico\/)?\w[\w .-]*$/.test(nombre))) throw new Aviso('La versión nueva no es válida');
  const bajados = await Promise.all(archivos.map(async ([nombre, suHuella]) => {
    const contenido = await bajar(`${actual.origen}/v${nueva.version}/web/${encodeURI(nombre)}`);
    if (huella(contenido) !== suHuella) throw new Aviso(`«${nombre}» no ha llegado bien. No se ha cambiado nada: prueba otra vez`);
    return [nombre, contenido];
  }));
  bajados.push(['version.json', Buffer.from(JSON.stringify({ ...nueva, origen: actual.origen }, null, 2) + '\n')]);

  fs.rmSync(ANTERIOR, { recursive: true, force: true });
  for (const nombre of [...Object.keys(actual.archivos), 'version.json']) {
    fs.mkdirSync(path.dirname(path.join(ANTERIOR, nombre)), { recursive: true });
    if (fs.existsSync(path.join(__dirname, nombre))) fs.copyFileSync(path.join(__dirname, nombre), path.join(ANTERIOR, nombre));
  }
  try {
    bajados.forEach(([nombre, contenido]) => fs.writeFileSync(path.join(__dirname, nombre), contenido));
  } catch (error) {
    volverALaAnterior();
    throw error;
  }
  setTimeout(() => process.exit(REINICIAR), 500); // da tiempo a responder al navegador
  return { version: nueva.version };
}

const volverALaAnterior = () => fs.cpSync(ANTERIOR, __dirname, { recursive: true });

// ---------- Servidor ----------

async function leerCuerpo(req) {
  let texto = '';
  for await (const trozo of req) texto += trozo;
  return JSON.parse(texto || '{}');
}

async function api(req, { pathname, searchParams }) {
  const ruta = decodeURIComponent(pathname);
  if (req.method === 'GET') {
    if (ruta === '/api/videojuegos') {
      partidas.intentar(); // así sale también la partida que acabas de cerrar
      return videojuegos.leer();
    }
    if (ruta === '/api/videojuegos/buscar') return videojuegos.buscar((searchParams.get('texto') || '').trim().slice(0, 100));
    const [, deLogros] = ruta.match(/^\/api\/videojuegos\/(m?\d{1,15})\/logros$/) || [];
    if (deLogros) return videojuegos.logrosDe(deLogros);
    if (ruta === '/api/colecciones') return verColecciones();
    if (ruta === '/api/version') return verVersion();
  }
  // Los cambios solo se aceptan en JSON: así otra página web no puede mandarlos a escondidas
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new Aviso('Petición no válida');
  const cuerpo = await leerCuerpo(req);
  const id = path.basename(ruta);
  const que = `${req.method} ${ruta}`;
  if (que === 'POST /api/videojuegos') return videojuegos.anadir(cuerpo);
  if (que === 'PUT /api/videojuegos/proximos') return videojuegos.ordenarProximos(cuerpo.ids);
  if (que === `PUT /api/videojuegos/${id}`) return videojuegos.cambiar(id, cuerpo);
  if (que === `DELETE /api/videojuegos/${id}`) return videojuegos.quitar(id);
  if (que === 'PUT /api/colecciones') return guardarColecciones(cuerpo.elegidas);
  if (que === 'POST /api/hltb') return hltb.preparar(cuerpo.texto);
  if (que === 'PUT /api/hltb') return hltb.guardar(cuerpo.decisiones);
  if (que === 'PUT /api/actualizar') return actualizar();
  throw new Aviso('Petición no válida');
}

// Los archivos de la web (path.basename impide salirse de su carpeta) y las imágenes: /videojuegos-imagen/portada/387290
async function archivo(ruta, res) {
  const [, tipo, id] = ruta.match(/^\/videojuegos-imagen\/(portada|fondo)\/(\d{1,10})$/) || [];
  const sitio = id ? await videojuegos.imagen(id, tipo) : path.join(PUBLICO, path.basename(ruta) || 'index.html');
  const contenido = sitio && await fs.promises.readFile(sitio).catch(() => null);
  if (!contenido) { res.writeHead(404); return res.end('No encontrado'); }
  res.writeHead(200, {
    'Content-Type': TIPOS[path.extname(sitio).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': id ? 'max-age=86400' : 'no-cache',
  });
  res.end(contenido);
}

const servidor = http.createServer(async (req, res) => {
  const responder = (estado, datos) => {
    res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(datos));
  };
  try {
    const url = new URL(req.url, DIRECCION);
    if (url.pathname.startsWith('/api/')) {
      const datos = await api(req, url);
      responder(200, datos?.proximos ? partidas.conDias(datos) : datos); // la biblioteca, con los días jugados a cada juego
    } else await archivo(decodeURIComponent(url.pathname), res);
  } catch (error) {
    const explicado = error instanceof Aviso || error instanceof videojuegos.ErrorVideojuegos || error instanceof hltb.ErrorLista;
    if (!explicado) console.error(error);
    responder(explicado ? 400 : 500, { error: error.message });
  }
});

const abrirNavegador = () => {
  if (!process.argv.includes('--sin-navegador')) return arrancar('explorer.exe', [DIRECCION]).catch(() => {});
};
servidor.on('error', async error => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.log('La web ya estaba abierta.');
  await abrirNavegador();
  process.exit(0);
});

// El programa que se abre es un vigilante: arranca la web (este mismo archivo, con --web) y la vuelve a arrancar tras
// actualizarse. Si la versión nueva no consigue arrancar, recupera la anterior.
function vigilar(argumentos, recienActualizada = false) {
  const inicio = Date.now();
  const web = spawn(process.execPath, [__filename, '--web', ...argumentos], { stdio: 'inherit' });
  web.on('exit', codigo => {
    if (codigo === REINICIAR) {
      console.log('Actualizada. Volviendo a abrir...');
      return vigilar(['--sin-navegador'], true);
    }
    if (codigo && recienActualizada && Date.now() - inicio < 15000) {
      console.log('La versión nueva no arranca: se vuelve a la anterior.');
      volverALaAnterior();
      return vigilar(['--sin-navegador']);
    }
    process.exit(codigo ?? 1);
  });
}

if (!process.argv.includes('--web')) vigilar(process.argv.slice(2));
else {
  servidor.listen(PUERTO, '127.0.0.1', () => {
    console.log(`Videojuegos en marcha: ${DIRECCION}\nDeja esta ventana abierta mientras uses la web.`);
    partidas.empezar();
    abrirNavegador();
  });
}
