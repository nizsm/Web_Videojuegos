// Importar los juegos terminados de la lista de HowLongToBeat (un .csv que cada persona exporta de su cuenta).
//   preparar(texto)     → lee la lista y la compara con tus juegos. No guarda nada
//   guardar(decisiones) → apunta la última lista preparada. Antes hace una copia de tus datos
// Solo se importan los terminados: su fecha y sus horas. Lo pendiente y lo que estás jugando sigue saliendo de Steam.
// Se puede repetir con una lista más nueva: apunta lo que falte.

const fs = require('fs');
const path = require('path');
const { leerDatos, guardarDatos } = require('./datos');
const videojuegos = require('./videojuegos');

const ARCHIVO = path.join(__dirname, 'data', 'videojuegos.json');
const COLUMNAS = ['Title', 'Completed', 'Completion Date'];
const BUSQUEDAS = 6; // a la vez, en la tienda de Steam

// Algo que se le explica a quien usa la web
class ErrorLista extends Error {}

// ---------- La lista ----------

// CSV con comillas ("" dentro de un campo es una comilla) → [{ columna: valor }]
function leerCsv(texto) {
  const filas = [[]];
  for (const [, conComillas, simple, fin] of texto.replace(/^\uFEFF/, '').matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    filas.at(-1).push(conComillas !== undefined ? conComillas.replace(/""/g, '"') : simple);
    if (fin !== ',') filas.push([]);
  }
  const [cabecera = [], ...resto] = filas.filter(fila => fila.length > 1);
  if (!COLUMNAS.every(columna => cabecera.includes(columna))) throw new ErrorLista('Ese archivo no parece la lista de HowLongToBeat. Tiene que ser el .csv que se descarga al exportar tus juegos');
  return resto.map(fila => Object.fromEntries(cabecera.map((columna, i) => [columna, fila[i] || ''])));
}

// Para comparar títulos: sin tildes, signos, año ni «Edition», «Complete»…, y con los números romanos en cifras → ['the', 'witcher', '3']
const ROMANOS = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
const palabras = nombre => (nombre.normalize('NFD').replace(/[\u0300-\u036f™®©'’]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/\((19|20)\d\d\)/g, ' ')
  .replace(/\b(definitive|complete|ultimate|deluxe|game of the year|goty|remastered|edition)\b/g, ' ').match(/[\p{L}\p{N}]+/gu) || [nombre.toLowerCase()]).map(palabra => ROMANOS[palabra] || palabra);
const clave = nombre => palabras(nombre).join('');

// ¿Se llaman parecido? Uno empieza como el otro («Final Fantasy VII Remake» y «… Remake Intergrade»), sin contar las segundas partes
function parecidos(a, b) {
  const [corto, largo] = [palabras(a), palabras(b)].sort((x, y) => x.length - y.length);
  const resto = largo.slice(corto.length);
  return resto.length > 0 && corto.join('').length > 4 && corto.every((palabra, i) => palabra === largo[i]) && !/^\d+$/.test(resto[0]);
}

// «19:08:00» → 19.1. Se usa el tiempo más largo de los que apuntaste (historia, con extras o completo)
const horasDe = fila => Math.max(0, ...['Progress', 'Main Story', 'Main + Sides', 'Completionist'].map(columna => {
  const [h, m] = (fila[columna] || '').split(':').map(Number);
  return h + m / 60 || 0;
}));

// Un juego por título, con la última vez que lo terminaste. Los extras («Juego - Extra» o «Juego… DLC») no van aparte:
// sus horas se suman a las del juego
function leerTerminados(texto) {
  const filas = leerCsv(texto).filter(fila => fila.Title && fila.Completed);
  if (!filas.length) throw new ErrorLista('En esa lista no hay ningún juego terminado');
  const titulos = [...new Set(filas.map(fila => fila.Title))];
  const juegoDelExtra = titulo => titulos.filter(otro => clave(otro) !== clave(titulo) && (titulo.startsWith(`${otro} - `) || (titulo.startsWith(otro) && /\bDLC$/.test(titulo)))).sort((a, b) => a.length - b.length)[0];
  const terminados = new Map();
  const extras = new Set();
  for (const fila of filas) {
    const principal = juegoDelExtra(fila.Title);
    const titulo = (principal || fila.Title).slice(0, 150);
    const juego = terminados.get(clave(titulo)) || { titulo, terminado: '', horas: 0, deExtras: 0 };
    if (principal) { extras.add(fila.Title); juego.deExtras += horasDe(fila); }
    else {
      juego.horas = Math.max(juego.horas, horasDe(fila));
      const dia = /^(19|20)\d\d-\d\d-\d\d$/.test(fila['Completion Date']) ? fila['Completion Date'] : '';
      if (dia > juego.terminado) juego.terminado = dia;
    }
    terminados.set(clave(titulo), juego);
  }
  const juegos = [...terminados.values()].map(({ deExtras, ...juego }) => ({ ...juego, horas: Math.round((juego.horas + deExtras) * 10) / 10 }));
  return { juegos, extras: extras.size };
}

// ---------- Emparejar con tus juegos ----------

let preparada = null; // la última lista comparada: [{ titulo, terminado, horas, tipo, id, suyo }]

// tipo: «esta» (ya lo tienes), «nuevo» o «dudoso» (hay que preguntar si es «suyo»)
async function preparar(texto) {
  preparada = null;
  const { juegos: lista, extras } = leerTerminados(String(texto || ''));
  const { juegos } = await videojuegos.leer();
  const apuntados = leerDatos(ARCHIVO, {}).juegos || {};
  const porId = new Map(juegos.map(j => [j.id, j]));
  const porNombre = new Map(juegos.map(j => [clave(j.nombre), j]));
  // Los que ya dijiste otra vez que eran el mismo
  Object.entries(apuntados).forEach(([id, { hltb }]) => { if (hltb && porId.has(id)) porNombre.set(clave(hltb), porId.get(id)); });

  const emparejados = new Set();
  const porMirar = [];
  for (const juego of lista) {
    const suyo = porNombre.get(clave(juego.titulo));
    if (!suyo) { porMirar.push(juego); continue; }
    Object.assign(juego, { tipo: 'esta', id: suyo.id, suyo });
    emparejados.add(suyo.id);
  }

  // Los demás se buscan en la tienda de Steam: para que tengan portada y porque allí pueden llamarse de otra forma
  // («The Last of Us Part I» y «Parte I» son el mismo). Sin internet se quedan sin portada
  const mirar = async () => {
    for (let juego; (juego = porMirar.shift());) {
      const enTienda = await videojuegos.buscar(juego.titulo).catch(() => []);
      const mismo = enTienda.find(j => clave(j.nombre) === clave(juego.titulo));
      const primero = enTienda[0] && palabras(enTienda[0].nombre)[0] === palabras(juego.titulo)[0] && porId.get(enTienda[0].id);
      const suyo = (mismo && porId.get(mismo.id)) || primero;
      const libre = suyo && !emparejados.has(suyo.id) ? suyo : juegos.filter(j => !emparejados.has(j.id) && parecidos(j.nombre, juego.titulo)).sort((a, b) => a.nombre.length - b.nombre.length)[0];
      Object.assign(juego, { tipo: libre ? 'dudoso' : 'nuevo', id: mismo && !porId.has(mismo.id) ? mismo.id : null, suyo: libre });
    }
  };
  await Promise.all(Array.from({ length: BUSQUEDAS }, mirar));

  // Los que quitaste tú de la web no vuelven
  preparada = lista.filter(j => apuntados[j.id]?.estado !== 'fuera');
  return {
    extras,
    juegos: preparada.map(({ titulo, terminado, horas, tipo, id, suyo }) => ({ titulo, terminado, horas, tipo, id, suyo: suyo && { id: suyo.id, nombre: suyo.nombre, estado: suyo.estado, porDefecto: suyo.porDefecto } })),
  };
}

// decisiones: { número en la lista preparada: «mismo», «otro» o «no» } de los dudosos
async function guardar(decisiones = {}) {
  if (!preparada) throw new ErrorLista('Vuelve a elegir el archivo');
  const mio = { proximos: [], juegos: {}, ...leerDatos(ARCHIVO, {}) };
  const { juegos } = await videojuegos.leer();
  const porDefecto = new Set(juegos.filter(j => j.porDefecto).map(j => j.id));
  const ultima = new Map(juegos.map(j => [j.id, j.ultima]));
  preparada.forEach((juego, i) => {
    const decision = juego.tipo === 'dudoso' ? decisiones[i] : juego.tipo === 'esta' ? 'mismo' : 'otro';
    if (!['mismo', 'otro', 'no'].includes(decision)) throw new ErrorLista(`Falta decir qué es «${juego.titulo}»`);
    if (decision === 'no') return;
    const id = decision === 'mismo' ? juego.suyo.id : juego.id || `m${Date.now() + i}`;
    const apuntado = { ...mio.juegos[id] };
    if (decision === 'otro') Object.assign(apuntado, { nombre: juego.titulo, estado: 'completado', steamDecia: null });
    else if (juego.tipo === 'dudoso') apuntado.hltb = juego.titulo; // la próxima vez no se pregunta
    // Si nadie ha dicho cómo lo lleva (ni tú ni tus colecciones), esta lista dice que está terminado
    if (decision === 'mismo' && porDefecto.has(id)) Object.assign(apuntado, { estado: 'completado', steamDecia: null });
    if (juego.terminado > (apuntado.terminado || '')) apuntado.terminado = juego.terminado;
    // El año de la última partida se apunta solo (fijarAnios): con la fecha buena, sobra. El que corrigieras tú se queda
    if (apuntado.terminado && apuntado.anio === Number((ultima.get(id) || '').slice(0, 4))) delete apuntado.anio;
    if (juego.horas) apuntado.horas = juego.horas;
    mio.juegos[id] = apuntado;
  });
  if (fs.existsSync(ARCHIVO)) fs.copyFileSync(ARCHIVO, `${ARCHIVO}.copia-${Date.now()}`);
  guardarDatos(ARCHIVO, mio);
  preparada = null;
  return videojuegos.leer();
}

module.exports = { ErrorLista, preparar, guardar };
