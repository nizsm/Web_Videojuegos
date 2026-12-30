// Videojuegos: tu biblioteca de Steam (horas, última vez, colecciones y portadas) más lo que apuntas tú.
// No va a Notion. Steam se lee de los archivos que guarda en este PC (sin clave ni contraseña) y NUNCA se escribe en ellos.
//   data/videojuegos.json → lo tuyo (fuera de Git):
//     { "proximos": ["387290", …],               ← la cola, en orden (como mucho MAX_PROXIMOS)
//       "aMedias": ["1145350"],                 ← los de la cola que ya estaban empezados al ponerlos («me lo tengo que acabar»)
//       "juegos": { "387290": { "duracion": 12,  ← horas de la historia principal, según HowLongToBeat
//                               "completista": 31.5,  ← horas para terminarlo al 100 % (el «Completionist» de esa web)
//                               "anio": 2024,    ← año en que lo terminaste (si no, el de la última vez que jugaste)
//                               "estado": "pendiente", "steamDecia": "jugando" },  ← estado puesto en la app
//                               "tienda": "GOG",       ← dónde lo tienes, si no es en Steam (una de TIENDAS)
//                               "portada": "https://…",  ← portada elegida con «Cambiar portada» (o encontrada en SteamGridDB)
//                               "aproximada": true,  ← la duración es orientativa (sale con ≈); se quita al corregirla
//                               "salida": "2027-02-12",  ← cuándo sale, si aún no lo tienes en Steam
//                               "terminado": "2024-01-12", "horas": 19.1,  ← de tu lista de HowLongToBeat (herramientas/videojuegos-hltb.js)
//                   "m1767000000000": { "nombre": "…", "estado": "jugando" } } }   ← añadido a mano, sin Steam
//     El estado de la app vale mientras Steam siga diciendo lo mismo que cuando lo cambiaste ("steamDecia").
//     Si después mueves el juego de colección en Steam, manda Steam: gana siempre el último cambio.
//   data/videojuegos-steam.json → copia de lo último leído de Steam y los nombres (fuera de Git; se rehace sola)
//   data/videojuegos-portadas/ → las portadas que Steam no tiene en este PC (fuera de Git)

const fs = require('fs');
const path = require('path');
const { leerDatos, guardarDatos, guardarCache } = require('./datos');

const DATOS = path.join(__dirname, 'data');
const ARCHIVO = path.join(DATOS, 'videojuegos.json');
const ARCHIVO_STEAM = path.join(DATOS, 'videojuegos-steam.json');
const ARCHIVO_COLECCIONES = path.join(DATOS, 'videojuegos-colecciones.json'); // solo lo tiene la web de las amigas: qué es cada colección suya
const PORTADAS = path.join(DATOS, 'videojuegos-portadas');
const STEAM = process.env.STEAM_CARPETA || path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam');
const TIENDA = 'https://store.steampowered.com/api';
const CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps';
const FICHAS = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/'; // pública, sin clave
const STEAMGRIDDB = process.env.STEAMGRIDDB_URL || 'https://www.steamgriddb.com/api/v2'; // gratis, con tu clave (STEAMGRIDDB_CLAVE en .env)
const CDN_ICONOS = 'https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps'; // los iconos de los logros
const CDN_FICHAS = 'https://shared.cloudflare.steamstatic.com/store_item_assets';
const MAX_PROXIMOS = 10; // en pantalla se ven 6 puestos y, al llenarlos, se van añadiendo de uno en uno
// Siempre con estos nombres (los mismos que en index.html); «Fuera de Steam» es para cualquier otro sitio
const TIENDAS = ['Battle.net', 'Consola', 'EA App', 'Epic Games', 'GOG', 'Rockstar Games', 'Ubisoft Connect', 'Xbox (PC)', 'Fuera de Steam'];
const ESTADOS = ['jugando', 'pendiente', 'completado'];
// Tus colecciones de Steam: [nombre, estado, true si es la de los logros que faltan]. Si un juego está en varias, gana la primera de esta lista
// (los que solo están en «Logros Pendientes» ya están terminados: les faltan los logros).
// En la web de las amigas también puede haber ['terror', 'aparte', false, 'Terror']: una colección que se ve en su propia pestaña
const COLECCIONES = [['jugando', 'jugando'], ['completados', 'completado'], ['pendientes', 'pendiente'], ['logros pendientes', 'completado', true]];
const misColecciones = () => leerDatos(ARCHIVO_COLECCIONES, COLECCIONES);
// Estado de los juegos de los que solo se sabe que los tienes. Se les pone uno de ESTADOS desde la pantalla
const SIN_CLASIFICAR = 'sin';

// Error causado por los datos de la petición: server.js responde con 400
class ErrorVideojuegos extends Error {}

const esId = id => /^m?\d{1,15}$/.test(id);

// ---------- Archivos ----------

const leerMio = () => ({ proximos: [], juegos: {}, ...leerDatos(ARCHIVO, {}) });
const guardarMio = mio => guardarDatos(ARCHIVO, mio);
// La copia de Steam se rehace sola: si está dañada, se empieza de nuevo
function leerCopiaSteam() {
  try {
    return { juegos: {}, nombres: {}, tipos: {}, ...leerDatos(ARCHIVO_STEAM, {}) };
  } catch {
    return { juegos: {}, nombres: {}, tipos: {} };
  }
}

// ---------- Steam ----------

// Los archivos .vdf de Steam: "clave" "valor" o "clave" { … }. Las claves, en minúsculas porque Steam las mezcla
function leerVdf(texto) {
  const raiz = {};
  const pila = [raiz];
  let clave = null;
  for (const [, cadena, llave] of texto.matchAll(/"((?:[^"\\]|\\.)*)"|([{}])/g)) {
    const actual = pila[pila.length - 1];
    if (llave === '{') { actual[clave] = {}; pila.push(actual[clave]); clave = null; }
    else if (llave === '}') { pila.pop(); clave = null; }
    else if (clave === null) clave = cadena.toLowerCase();
    else { actual[clave] = cadena; clave = null; }
  }
  return raiz;
}

// En este PC puede haber entrado más de una cuenta: la tuya es la que tiene más juegos
function leerCuenta() {
  const cuentas = fs.readdirSync(path.join(STEAM, 'userdata')).map(nombre => path.join(STEAM, 'userdata', nombre, 'config'))
    .filter(carpeta => fs.existsSync(path.join(carpeta, 'localconfig.vdf')))
    .map(carpeta => {
      const vdf = leerVdf(fs.readFileSync(path.join(carpeta, 'localconfig.vdf'), 'utf8'));
      return { carpeta, apps: vdf.userlocalconfigstore?.software?.valve?.steam?.apps || {} };
    });
  return cuentas.sort((a, b) => Object.keys(b.apps).length - Object.keys(a.apps).length)[0];
}

// { nombre en minúsculas: [ids] }; para tener los nombres tal cual (o su clave en Steam), se pasa otra función
function leerColecciones(carpeta, comoClave = nombre => nombre.toLowerCase()) {
  const archivo = path.join(carpeta, 'cloudstorage', 'cloud-storage-namespace-1.json');
  const colecciones = {};
  if (!fs.existsSync(archivo)) return colecciones; // nunca ha hecho ninguna
  for (const [clave, dato] of JSON.parse(fs.readFileSync(archivo, 'utf8'))) {
    if (!clave.startsWith('user-collections.') || dato.is_deleted || !dato.value) continue;
    const { name, added } = JSON.parse(dato.value);
    if (name) colecciones[comoClave(name, clave)] = (added || []).map(String);
  }
  return colecciones;
}

function diaLocal(segundos) {
  const d = new Date(segundos * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let cuentaSteam = null; // carpeta de tu cuenta, para las portadas que hayas puesto tú

// Lee Steam → { juegos: { id: { horas, ultima, estado, logros } }, colecciones, faltan, sueltos }, con los juegos de tus colecciones de estado.
// Si falta una colección que antes estaba (le has cambiado el nombre o la has borrado), sus juegos no desaparecen: se usa
// la lista de la última vez (vistas) y su nombre va en «faltan», para avisar.
// Quien no tiene colección de pendientes ve toda su biblioteca (sueltos): lo que no ha abierto nunca, en pendientes, y lo
// que ha jugado, sin clasificar, porque Steam no dice si lo terminó. Esos llevan «porDefecto»: lo que se diga en la pantalla manda
function leerSteam(vistas = {}) {
  const { carpeta, apps } = leerCuenta();
  cuentaSteam = carpeta;
  const colecciones = leerColecciones(carpeta);
  const suyas = misColecciones();
  const nombres = suyas.map(([nombre]) => nombre);
  const faltan = nombres.filter(nombre => !colecciones[nombre] && vistas[nombre]?.length);
  const listas = Object.fromEntries(nombres.map(nombre => [nombre, colecciones[nombre] || vistas[nombre] || []]));
  const logros = new Set(suyas.filter(([, , deLogros]) => deLogros).flatMap(([nombre]) => listas[nombre]));
  const juegos = {};
  const apuntar = (id, estado, porDefecto) => {
    if (juegos[id]) return;
    const { playtime, lastplayed } = apps[id] || {};
    juegos[id] = {
      horas: Math.round((Number(playtime) || 0) / 6) / 10,
      ultima: Number(lastplayed) > 86400 ? diaLocal(Number(lastplayed)) : null, // Steam pone 0 o 86400 si no se ha jugado
      estado,
      logros: logros.has(id),
      ...(porDefecto && { porDefecto }),
    };
  };
  const todos = !suyas.some(([, estado]) => estado === 'pendiente');
  const apuntarSuelto = id => apuntar(id, todos && !Number(apps[id]?.playtime) ? 'pendiente' : SIN_CLASIFICAR, true);
  // Primero las que siguen en Steam: si has movido un juego a otra colección, manda esa y no la que falta
  [...suyas].sort(([a], [b]) => faltan.includes(a) - faltan.includes(b))
    .filter(([, estado]) => estado !== 'aparte')
    .forEach(([nombre, estado]) => listas[nombre].forEach(id => apuntar(id, estado)));
  suyas.filter(([, estado]) => estado === 'aparte').forEach(([nombre]) => listas[nombre].forEach(apuntarSuelto));
  const sueltos = todos ? biblioteca(carpeta, apps).filter(id => !juegos[id]) : [];
  sueltos.forEach(apuntarSuelto);
  // Y los que has metido tú desde la app, si además están en tu Steam
  Object.keys(leerMio().juegos).filter(id => apps[id]).forEach(id => apuntar(id, null));
  return { juegos, colecciones: listas, faltan, sueltos };
}

// Todo lo que tienes, lo hayas abierto o no: Steam guarda aquí la portada de cada cosa. También hay DLC y programas
// (los quita soloJuegos). Los que has ocultado en Steam, no
function biblioteca(carpeta, apps) {
  const portadas = path.join(STEAM, 'appcache', 'librarycache');
  const conPortada = fs.existsSync(portadas) ? fs.readdirSync(portadas).filter(nombre => /^\d{1,10}$/.test(nombre)) : [];
  const ocultos = new Set(leerColecciones(carpeta, (nombre, clave) => clave)['user-collections.hidden']);
  ocultos.add('250820'); // SteamVR: la tienda lo cuenta como juego
  return [...new Set([...conPortada, ...Object.keys(apps)])].filter(id => !ocultos.has(id));
}

// Los archivos .bin de Steam son como los .vdf, pero en binario: tipo de dato (1 byte), nombre y valor; el tipo 8 cierra
function leerBin(archivo) {
  const datos = fs.readFileSync(archivo);
  let sitio = 0;
  const texto = () => { const fin = datos.indexOf(0, sitio); const t = datos.toString('utf8', sitio, fin); sitio = fin + 1; return t; };
  const grupo = () => {
    const valores = {};
    while (sitio < datos.length) {
      const tipo = datos[sitio++];
      if (tipo === 8) break;
      const nombre = texto();
      if (tipo === 0) valores[nombre] = grupo();
      else if (tipo === 1) valores[nombre] = texto();
      else if (tipo === 2 || tipo === 3) { valores[nombre] = datos.readUInt32LE(sitio); sitio += 4; }
      else if (tipo === 7 || tipo === 10) sitio += 8; // números de 64 bits: no hacen falta
      else throw new Error(`Tipo desconocido en ${archivo}`);
    }
    return valores;
  };
  return Object.values(grupo())[0];
}

// Los logros de un juego → [{ nombre, pide, oculto, conseguido, fecha, icono }], o null si Steam no los tiene en este PC.
// Steam los guarda de 32 en 32: cada número es un grupo y cada uno de sus bits, un logro (1 = conseguido)
function logrosDe(id) {
  if (!cuentaSteam) cuentaSteam = leerCuenta().carpeta;
  const cuenta = path.basename(path.dirname(cuentaSteam));
  const archivo = nombre => path.join(STEAM, 'appcache', 'stats', `${nombre}_${id}.bin`);
  try {
    const grupos = leerBin(archivo('UserGameStatsSchema')).stats;
    const mios = leerBin(archivo(`UserGameStats_${cuenta}`));
    const enEspanol = texto => (typeof texto === 'string' ? texto : texto?.spanish || texto?.english || '');
    const lista = Object.entries(grupos).flatMap(([grupo, { bits }]) => Object.entries(bits || {}).map(([bit, { display = {} }]) => {
      const conseguido = Boolean((mios[grupo]?.data >>> bit) & 1);
      const cuando = conseguido && mios[grupo].AchievementTimes?.[bit];
      const icono = (!conseguido && display.icon_gray) || display.icon;
      return {
        nombre: enEspanol(display.name),
        pide: enEspanol(display.desc),
        oculto: Boolean(Number(display.hidden)),
        conseguido,
        fecha: cuando ? diaLocal(cuando) : null,
        icono: icono ? `${CDN_ICONOS}/${id}/${icono}` : null,
      };
    }));
    return lista.length ? lista : null;
  } catch {
    return null;
  }
}

// [los que tienes, los que hay], o null
function contarLogros(id) {
  const lista = logrosDe(id);
  return lista && [lista.filter(l => l.conseguido).length, lista.length];
}

async function pedir(direccion) {
  const respuesta = await fetch(direccion, { signal: AbortSignal.timeout(8000) });
  if (!respuesta.ok) throw new Error(`Steam respondió ${respuesta.status}`);
  return respuesta;
}

// Las fichas de unos juegos en la tienda, con sus imágenes y su fecha de salida (también si aún no han salido)
async function fichasDeTienda(ids) {
  const consulta = { ids: ids.map(id => ({ appid: Number(id) })), context: { language: 'english', country_code: 'ES' }, data_request: { include_assets: true, include_release: true } };
  const datos = await (await pedir(`${FICHAS}?${new URLSearchParams({ input_json: JSON.stringify(consulta) })}`)).json();
  return datos.response?.store_items || [];
}
const fichaDeTienda = async id => (await fichasDeTienda([id]))[0] || {};
const imagenDeFicha = ({ asset_url_format: formato }, archivo) => `${CDN_FICHAS}/${formato.replace('${FILENAME}', archivo)}`;

// Diseños hechos por la gente en SteamGridDB → [{ url, miniatura, titulo, de }], los 50 mejor valorados.
// Con el id de Steam se va directo al juego; si no lo conoce (o no hay id), se busca por el nombre
const ESTILOS = { alternate: 'Alternativa', blurred: 'Difuminada', material: 'Minimalista', no_logo: 'Sin logo', white_logo: 'Logo blanco' };
const FILTROS = '?dimensions=600x900,660x930,342x482&types=static&nsfw=false'; // verticales, sin animar
async function pedirSteamGridDB(ruta) {
  const respuesta = await fetch(STEAMGRIDDB + ruta, { headers: { Authorization: `Bearer ${process.env.STEAMGRIDDB_CLAVE}` }, signal: AbortSignal.timeout(8000) });
  if (respuesta.status === 401) throw new ErrorVideojuegos('SteamGridDB no acepta tu clave: revísala en el archivo .env');
  if (respuesta.status === 404) return [];
  if (!respuesta.ok) throw new ErrorVideojuegos(`SteamGridDB no responde ahora (error ${respuesta.status})`);
  return (await respuesta.json()).data || [];
}
async function disenosSteamGridDB(texto, id) {
  let disenos = /^\d{1,10}$/.test(id) ? await pedirSteamGridDB(`/grids/steam/${id}${FILTROS}`) : [];
  if (!disenos.length) {
    const juegos = await pedirSteamGridDB(`/search/autocomplete/${encodeURIComponent(texto)}`);
    const juego = juegos.find(j => j.name.toLowerCase() === texto.toLowerCase()) || juegos[0];
    if (juego) disenos = await pedirSteamGridDB(`/grids/game/${juego.id}${FILTROS}`);
  }
  return disenos.map(d => ({ url: d.url, miniatura: d.thumb, titulo: ESTILOS[d.style] || 'Diseño', de: `SteamGridDB${d.author?.name ? ` · ${d.author.name}` : ''}` }));
}

// Lo que enseña «Cambiar portada» → { opciones, aviso }: solo SteamGridDB (así lo pidió Isi el 30/12)
async function portadasParaElegir(texto, id) {
  if (!process.env.STEAMGRIDDB_CLAVE) return { opciones: [], aviso: 'Falta tu clave gratuita de SteamGridDB en el archivo .env.' };
  try {
    return { opciones: await disenosSteamGridDB(texto, id), aviso: '' };
  } catch (error) {
    return { opciones: [], aviso: error instanceof ErrorVideojuegos ? error.message : 'No se ha podido conectar con SteamGridDB.' };
  }
}
// La de un juego añadido solo con el nombre: únicamente si se llama igual, para no poner la de otro.
// Si falla, se añade sin portada y se le puede poner después
async function portadaDe(nombre) {
  if (!process.env.STEAMGRIDDB_CLAVE) return null;
  const igual = texto => texto.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  try {
    const juego = (await pedirSteamGridDB(`/search/autocomplete/${encodeURIComponent(nombre)}`)).find(j => igual(j.name) === igual(nombre));
    return juego ? (await pedirSteamGridDB(`/grids/game/${juego.id}${FILTROS}`))[0]?.url || null : null;
  } catch { return null; }
}

// El día en que sale, solo si aún no ha salido y la tienda da el día exacto (no «2027» o «primavera»)
async function salidaDe(id) {
  try {
    const { release } = await fichaDeTienda(id);
    return release?.is_coming_soon && release.coming_soon_display === 'date_full' ? diaLocal(release.steam_release_date) : null;
  } catch { return null; } // sin internet: se puede poner a mano en su ficha
}

const limpio = nombre => nombre.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();

// Los nombres no están en esos archivos: se piden a la tienda de Steam una sola vez por juego
async function completarNombres(nombres, ids) {
  let nuevos = 0;
  // Si son muchos (la primera vez), de 100 en 100: de uno en uno, Steam corta al pasar de unos 200
  const sinNombre = ids.filter(id => !nombres[id]);
  for (let i = 0; sinNombre.length > 20 && i < sinNombre.length; i += 100) {
    const consulta = { ids: sinNombre.slice(i, i + 100).map(id => ({ appid: Number(id) })), context: { language: 'spanish', country_code: 'ES' }, data_request: {} };
    try {
      const datos = await (await pedir(`${FICHAS}?${new URLSearchParams({ input_json: JSON.stringify(consulta) })}`)).json();
      (datos.response?.store_items || []).filter(ficha => ficha.success === 1 && ficha.name).forEach(ficha => { nombres[ficha.appid] = limpio(ficha.name); nuevos += 1; });
    } catch { /* se intentan abajo */ }
  }
  const faltan = ids.filter(id => !nombres[id]);
  const trabajador = async () => {
    for (let id = faltan.shift(); id; id = faltan.shift()) {
      try {
        const ficha = (await (await pedir(`${TIENDA}/appdetails?appids=${id}&filters=basic&l=spanish&cc=es`)).json())[id];
        if (ficha?.success) { nombres[id] = limpio(ficha.data.name); nuevos += 1; }
      } catch { /* sin internet o demasiadas peticiones: se intenta la próxima vez */ }
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabajador));
  return nuevos;
}

// De los sueltos, los que no son juegos (DLC, demos, bandas sonoras, programas…). Se pregunta a la tienda una vez por cada uno,
// de 100 en 100, y de paso se apunta su nombre. Los que no se sepan todavía (sin internet) también quedan fuera
async function noSonJuegos(ids, { tipos, nombres }) {
  const porMirar = ids.filter(id => tipos[id] === undefined);
  const grupos = Array.from({ length: Math.ceil(porMirar.length / 100) }, (_, i) => porMirar.slice(i * 100, (i + 1) * 100));
  await Promise.all(grupos.map(async grupo => {
    const consulta = { ids: grupo.map(id => ({ appid: Number(id) })), context: { language: 'spanish', country_code: 'ES' }, data_request: {} };
    try {
      const datos = await (await pedir(`${FICHAS}?${new URLSearchParams({ input_json: JSON.stringify(consulta) })}`)).json();
      const fichas = new Map((datos.response?.store_items || []).map(ficha => [String(ficha.appid), ficha]));
      grupo.forEach(id => {
        const { success, type, name } = fichas.get(id) || {};
        tipos[id] = success === 1 && name && !/dedicated server/i.test(name) ? type || 0 : -1; // 0 es un juego; -1, algo que ya no está en la tienda
        if (tipos[id] === 0) nombres[id] ||= limpio(name);
      });
    } catch { /* se intenta la próxima vez */ }
  }));
  return ids.filter(id => tipos[id] !== 0);
}

// Lee Steam y guarda la copia. Si no se puede (Steam sin instalar o escribiendo justo ahora), vale la copia anterior
async function sincronizar() {
  const copia = leerCopiaSteam();
  const antes = JSON.stringify(copia);
  let aviso = null;
  try {
    const { juegos, colecciones, faltan, sueltos } = leerSteam(copia.colecciones);
    if (sueltos.length) (await noSonJuegos(sueltos, copia)).forEach(id => { delete juegos[id]; });
    // Steam puede vaciar esa carpeta: si un dato falta, vale el de la última vez
    Object.entries(juegos).forEach(([id, juego]) => { juego.conseguidos = contarLogros(id) || copia.juegos[id]?.conseguidos || null; });
    Object.assign(copia, { juegos, colecciones });
    if (faltan.length) {
      const cuales = faltan.map(nombre => `«${nombre.replace(/(^| )\p{L}/gu, letra => letra.toUpperCase())}»`).join(' y ');
      aviso = `En Steam ya no está tu colección ${cuales}. Sus juegos siguen aquí como estaban, pero no se actualizarán hasta que vuelva a llamarse así`;
    }
  } catch (error) {
    console.error('No se pudo leer Steam:', error.message);
    aviso = 'No se ha podido leer Steam: se ve lo último que se leyó';
  }
  await completarNombres(copia.nombres, Object.keys(copia.juegos));
  if (JSON.stringify(copia) !== antes) guardarCache(ARCHIVO_STEAM, copia);
  return { ...copia, aviso };
}

// ---------- Lectura ----------

// Junta Steam y lo tuyo → [{ id, nombre, estado, horas, ultima, logros, conseguidos, todosLogros, duracion, completista, aproximada, anio, terminado, salida, tienda, portada, enSteam, porDefecto }]
function juntar(steam, nombres, mio) {
  const ids = new Set([...Object.keys(steam), ...Object.keys(mio.juegos)]);
  return [...ids].map(id => {
    const deSteam = steam[id];
    const apuntado = mio.juegos[id] || {};
    const mandaLaApp = apuntado.estado && (!deSteam || deSteam.porDefecto || deSteam.estado === (apuntado.steamDecia ?? null));
    return {
      id,
      nombre: apuntado.nombre || nombres[id] || `Juego ${id}`,
      estado: mandaLaApp ? apuntado.estado : deSteam?.estado || null,
      horas: deSteam?.horas || apuntado.horas || 0, // las de Steam; si no hay, las que apuntaste en HowLongToBeat
      ultima: deSteam?.ultima || null,
      logros: Boolean(deSteam?.logros),
      conseguidos: deSteam?.conseguidos || null, // [los que tienes, los que hay]
      todosLogros: deSteam?.conseguidos ? deSteam.conseguidos[0] >= deSteam.conseguidos[1] : Boolean(apuntado.todosLogros), // manda Steam; si no lo sabe, la casilla de la ficha
      duracion: apuntado.duracion || null,
      completista: apuntado.completista || null,
      aproximada: Boolean(apuntado.duracion && apuntado.aproximada),
      anio: apuntado.anio || null,
      terminado: apuntado.terminado || null,
      salida: apuntado.salida || null,
      tienda: (!deSteam && apuntado.tienda) || null, // si llega a tu Steam, manda Steam
      portada: apuntado.portada || null, // null: la de Steam
      enSteam: Boolean(deSteam),
      porDefecto: Boolean(deSteam?.porDefecto && !mandaLaApp), // nadie ha dicho todavía cómo lo lleva
    };
  }).filter(juego => ESTADOS.includes(juego.estado) || juego.estado === SIN_CLASIFICAR); // fuera quedan los que has quitado
}

// Un completado sin año ni fecha de final se colocaba por la última vez que jugaste: al volver a abrirlo, cambiaba de
// año (29/12). Ese año se apunta la primera vez que se ve completado, y ya no se mueve. Dice si ha apuntado alguno.
function fijarAnios(juegos, mio) {
  const sinAnio = juegos.filter(j => j.estado === 'completado' && !j.anio && !j.terminado && j.ultima);
  sinAnio.forEach(j => { mio.juegos[j.id] = { ...mio.juegos[j.id], anio: Number(j.ultima.slice(0, 4)) }; });
  if (sinAnio.length) guardarMio(mio);
  return sinAnio.length > 0;
}

async function leer() {
  const { juegos: steam, nombres, colecciones = {}, aviso } = await sincronizar();
  const mio = leerMio();
  let juegos = juntar(steam, nombres, mio);
  if (fijarAnios(juegos, mio)) juegos = juntar(steam, nombres, mio);
  // En la cola van pendientes y juegos a medias. Un pendiente que empiezas sale de ella (ya lo estás jugando)
  const aMedias = new Set(mio.aMedias);
  const enCola = new Set(juegos.filter(j => j.estado === 'pendiente' || (j.estado === 'jugando' && aMedias.has(j.id))).map(j => j.id));
  const suyas = misColecciones();
  return {
    juegos,
    proximos: mio.proximos.filter(id => enCola.has(id)),
    maxProximos: MAX_PROXIMOS,
    conLogros: suyas.some(([, , deLogros]) => deLogros), // si no, esa pestaña no sale
    aparte: suyas.filter(([, estado]) => estado === 'aparte').map(([clave, , , nombre]) => ({ nombre, ids: colecciones[clave] || [] })),
    aviso,
  };
}

// ---------- Cambios (todos devuelven la lista entera, ya cambiada) ----------

function numero(valor, minimo, maximo, que) {
  if (valor === null || valor === '') return null;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < minimo || n > maximo) throw new ErrorVideojuegos(`${que}: tiene que estar entre ${minimo} y ${maximo}`);
  return Math.round(n * 10) / 10;
}

async function exigirJuego(id) {
  const juego = esId(id) && (await leer()).juegos.find(j => j.id === id);
  if (!juego) throw new ErrorVideojuegos('Ese juego no está en la lista');
  return juego;
}

function dia(valor) {
  if (valor === null || valor === '') return null;
  if (!/^20\d\d-\d\d-\d\d$/.test(valor) || Number.isNaN(Date.parse(valor))) throw new ErrorVideojuegos('La fecha de salida no es válida');
  return valor;
}

function enlace(valor) {
  if (valor === null || valor === '') return null;
  if (typeof valor !== 'string' || !/^https:\/\/\S+$/.test(valor) || valor.length > 1000) throw new ErrorVideojuegos('El enlace de la portada tiene que empezar por https://');
  return valor;
}

function tiendaValida(valor) {
  if (valor === null || valor === '') return null;
  if (!TIENDAS.includes(valor)) throw new ErrorVideojuegos('Esa tienda no está en la lista');
  return valor;
}

// Cambia el estado, las duraciones, el año, la fecha de salida, la tienda, la carátula o si tiene todos los logros: solo lo que venga
async function cambiar(id, { estado, duracion, completista, anio, salida, tienda, portada, todosLogros } = {}) {
  const antes = await exigirJuego(id);
  if (estado !== undefined && !ESTADOS.includes(estado)) throw new ErrorVideojuegos('Ese estado no existe');
  const cambios = {};
  if (duracion !== undefined) cambios.duracion = numero(duracion, 0.5, 2000, 'La duración en horas');
  if (completista !== undefined) cambios.completista = numero(completista, 0.5, 5000, 'Las horas de completista');
  if (anio !== undefined) cambios.anio = numero(anio, 1980, new Date().getFullYear(), 'El año');
  if (salida !== undefined) cambios.salida = dia(salida);
  if (tienda !== undefined) cambios.tienda = tiendaValida(tienda);
  if (portada !== undefined) cambios.portada = enlace(portada);
  if (todosLogros !== undefined) cambios.todosLogros = todosLogros === true || null;
  const mio = leerMio();
  const apuntado = { ...mio.juegos[id], ...cambios };
  if (cambios.duracion !== undefined && cambios.duracion !== antes.duracion) delete apuntado.aproximada;
  if (estado !== undefined && estado !== antes.estado) {
    ponerEstado(apuntado, id, estado);
    // Al terminarlo desde aquí, el año es este (si no se dice otro)
    if (estado === 'completado' && !apuntado.anio) apuntado.anio = new Date().getFullYear();
    if (estado !== 'pendiente') mio.proximos = mio.proximos.filter(otro => otro !== id);
  }
  Object.keys(apuntado).forEach(clave => { if (apuntado[clave] === null && clave !== 'steamDecia') delete apuntado[clave]; });
  mio.juegos[id] = apuntado;
  guardarMio(mio);
  return leer();
}

function ponerEstado(apuntado, id, estado) {
  apuntado.estado = estado;
  const deSteam = leerCopiaSteam().juegos[id];
  apuntado.steamDecia = (!deSteam?.porDefecto && deSteam?.estado) || null;
}

// La cola entera, en su orden nuevo
async function ordenarProximos(ids) {
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length) throw new ErrorVideojuegos('La lista de próximos no es válida');
  if (ids.length > MAX_PROXIMOS) throw new ErrorVideojuegos(`En «Próximos» caben ${MAX_PROXIMOS}: quita uno antes`);
  const estados = new Map((await leer()).juegos.map(j => [j.id, j.estado]));
  if (ids.some(id => !['pendiente', 'jugando'].includes(estados.get(id)))) throw new ErrorVideojuegos('En «Próximos» solo pueden ir juegos pendientes o a medias');
  guardarMio({ ...leerMio(), proximos: ids, aMedias: ids.filter(id => estados.get(id) === 'jugando') });
  return leer();
}

// Busca en la tienda de Steam para añadir un juego con su portada → [{ id, nombre }]
async function buscar(texto) {
  if (!texto) return [];
  try {
    const datos = await (await pedir(`${TIENDA}/storesearch/?${new URLSearchParams({ term: texto, l: 'spanish', cc: 'ES' })}`)).json();
    return (datos.items || []).filter(j => j.type === 'app').slice(0, 6).map(j => ({ id: String(j.id), nombre: limpio(j.name) }));
  } catch {
    throw new ErrorVideojuegos('No se ha podido buscar en Steam. Puedes añadirlo solo con el nombre');
  }
}

// Con id, es un juego de la tienda de Steam (lo tengas ya o no); sin id, solo el nombre.
// Con «proximo», entra como pendiente al final de la cola
async function anadir({ id, nombre, estado, proximo, tienda = null } = {}) {
  const titulo = typeof nombre === 'string' ? limpio(nombre).slice(0, 150) : '';
  if (!titulo) throw new ErrorVideojuegos('Falta el nombre del juego');
  if (!ESTADOS.includes(estado)) throw new ErrorVideojuegos('Falta el estado');
  const suTienda = tiendaValida(tienda);
  if (id !== undefined && !/^\d{1,10}$/.test(id)) throw new ErrorVideojuegos('Ese juego no es válido');
  const { juegos, proximos } = await leer();
  if (proximo && proximos.length >= MAX_PROXIMOS) throw new ErrorVideojuegos(`En «Próximos» caben ${MAX_PROXIMOS}: quita uno antes o añádelo como pendiente`);
  const repetido = juegos.find(j => j.id === id || j.nombre.toLowerCase() === titulo.toLowerCase());
  if (repetido) throw new ErrorVideojuegos(`Ya tienes «${repetido.nombre}» en ${{ jugando: 'Jugando', pendiente: 'Pendientes', completado: 'Completados', [SIN_CLASIFICAR]: 'Sin clasificar' }[repetido.estado]}`);
  const salida = id && estado === 'pendiente' ? await salidaDe(id) : null;
  const portada = id ? null : await portadaDe(titulo);
  const mio = leerMio();
  const suyo = id || `m${Date.now()}`;
  const apuntado = { ...mio.juegos[suyo], nombre: titulo };
  ponerEstado(apuntado, suyo, estado);
  if (estado === 'completado') apuntado.anio = new Date().getFullYear();
  if (salida) apuntado.salida = salida;
  if (portada) apuntado.portada = portada;
  if (suTienda) apuntado.tienda = suTienda;
  if (proximo && estado === 'pendiente') mio.proximos = [...proximos, suyo];
  mio.juegos[suyo] = apuntado;
  guardarMio(mio);
  return leer();
}

// Deja de salir aquí. Si es de una colección de Steam se apunta como «fuera»; en Steam no cambia nada
async function quitar(id) {
  await exigirJuego(id);
  const mio = leerMio();
  mio.proximos = mio.proximos.filter(otro => otro !== id);
  if (leerCopiaSteam().juegos[id]?.estado) {
    const apuntado = { ...mio.juegos[id] };
    ponerEstado(apuntado, id, 'fuera');
    mio.juegos[id] = apuntado;
  } else delete mio.juegos[id];
  guardarMio(mio);
  return leer();
}

// ---------- Portadas ----------

const NOMBRES = {
  portada: { tuya: id => new RegExp(`^${id}p\\.(png|jpe?g|webp)$`), deSteam: /^library_(600x900|capsule)[^/\\]*\.jpg$/, web: 'library_600x900.jpg', enFicha: 'library_capsule' },
  fondo: { tuya: id => new RegExp(`^${id}_hero\\.(png|jpe?g|webp)$`), deSteam: /^library_hero\.jpg$/, web: 'library_hero.jpg', enFicha: 'library_hero' },
};
const sinImagen = new Set(); // las que no existen, para no pedirlas otra vez hasta reiniciar

// Primero la que hayas puesto tú en Steam; luego la de Steam en este PC; luego, la de internet (que se guarda).
// Devuelve la ruta del archivo o null
async function imagen(id, tipo) {
  if (!/^\d{1,10}$/.test(id) || !NOMBRES[tipo]) return null;
  const { tuya, deSteam, web, enFicha } = NOMBRES[tipo];
  try {
    if (!cuentaSteam) cuentaSteam = leerCuenta().carpeta;
    const grid = path.join(cuentaSteam, 'grid');
    const mia = fs.existsSync(grid) && fs.readdirSync(grid).find(nombre => tuya(id).test(nombre));
    if (mia) return path.join(grid, mia);
    const cache = path.join(STEAM, 'appcache', 'librarycache', id);
    const suya = fs.existsSync(cache) && fs.readdirSync(cache, { recursive: true }).find(nombre => deSteam.test(path.basename(nombre)));
    if (suya) return path.join(cache, suya);
  } catch { /* sin Steam: a por la guardada o la de internet */ }
  const guardada = path.join(PORTADAS, `${id}-${tipo}.jpg`);
  if (fs.existsSync(guardada)) return guardada;
  if (sinImagen.has(guardada)) return null;
  // Los juegos nuevos (y algunos antiguos) no la tienen en la dirección de siempre: está en su ficha de la tienda
  const deFicha = async () => {
    const { assets } = await fichaDeTienda(id);
    if (!assets?.[enFicha]) throw new Error('sin imagen');
    return imagenDeFicha(assets, assets[enFicha]);
  };
  for (const direccion of [() => `${CDN}/${id}/${web}`, deFicha]) {
    try {
      const contenido = Buffer.from(await (await pedir(await direccion())).arrayBuffer());
      fs.mkdirSync(PORTADAS, { recursive: true });
      fs.writeFileSync(guardada, contenido);
      return guardada;
    } catch { /* ahí no está: se prueba en el otro sitio */ }
  }
  sinImagen.add(guardada);
  return null;
}

module.exports = { ErrorVideojuegos, ESTADOS, ARCHIVO_COLECCIONES, COLECCIONES, leerCuenta, leerColecciones, leer, logrosDe, cambiar, ordenarProximos, buscar, portadasParaElegir, anadir, quitar, imagen };
