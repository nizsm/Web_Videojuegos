// Qué días juegas a cada juego y cuántas horas (2/1/2027). Steam solo se lee.
//
// Steam apunta en logs/gameprocess_log.txt cada vez que se abre y se cierra un juego en este PC, pero puede borrar ese
// registro cuando quiera: por eso se guarda aquí, al arrancar y cada hora.
// Cuenta el tiempo con el juego abierto, aunque esté en pausa. Una partida es del día en que empieza.
//
// data/videojuegos-partidas.json:
//   partidas: [{ id, inicio, fin, aproximada }], con la hora de aquí: «2026-12-27 13:40:42»
//             «aproximada»: el juego o Steam se cerró de golpe y el final es cuando Steam volvió a abrirse
//             fin null: no se sabe cuándo acabó
//   lecturas: { id: [[último día jugado, minutos en total], …] }, lo que dice Steam en su cuenta. Lo que suba de más
//             sobre las partidas se jugó fuera de este PC (en otro ordenador, una consola portátil…)

const fs = require('fs');
const path = require('path');
const { CARPETA, leerDatos, guardarDatos } = require('./datos');
const { leerCuenta } = require('./videojuegos');

const ARCHIVO = path.join(CARPETA, 'videojuegos-partidas.json');
const REGISTROS = path.join(process.env.STEAM_CARPETA || path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam'), 'logs');
const MAXIMO_APROXIMADA = 6 * 3600 * 1000; // si Steam tardó más en volver a abrirse, el final no se puede saber

const hora = texto => new Date(texto.replace(' ', 'T')).getTime();

// Las partidas ya cerradas que hay en el registro. La que esté en marcha se apuntará al acabar
function partidasDelRegistro(texto) {
  const abiertas = {}; // id: cuándo se abrió
  const partidas = [];
  for (const linea of texto.split(/\r?\n/)) {
    const [, cuando, resto] = linea.match(/^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\] (.*)/) || [];
    if (!cuando) continue;
    const abre = resto.match(/^AppID (\d+) adding PID/);
    const cierra = resto.match(/^Remove (\d+) from running list/);
    if (abre) abiertas[abre[1]] ??= cuando; // un juego puede abrir varios programas
    else if (cierra && abiertas[cierra[1]]) {
      partidas.push({ id: cierra[1], inicio: abiertas[cierra[1]], fin: cuando });
      delete abiertas[cierra[1]];
    } else if (resto.startsWith('Client version')) { // Steam se acaba de abrir: lo que siguiera abierto se cortó
      for (const [id, inicio] of Object.entries(abiertas)) {
        const seSabe = hora(cuando) - hora(inicio) <= MAXIMO_APROXIMADA;
        partidas.push({ id, inicio, fin: seSabe ? cuando : null, aproximada: true });
        delete abiertas[id];
      }
    }
  }
  return partidas;
}

const leer = () => leerDatos(ARCHIVO, { partidas: [], lecturas: {} });

// Añade lo nuevo a lo que ya estaba guardado; nunca quita nada
function apuntar() {
  const datos = leer();
  const antes = JSON.stringify(datos);

  // Cuando el registro crece mucho, Steam empieza otro y deja el anterior al lado
  const texto = ['gameprocess_log.previous.txt', 'gameprocess_log.txt'].map(nombre => path.join(REGISTROS, nombre))
    .filter(archivo => fs.existsSync(archivo)).map(archivo => fs.readFileSync(archivo, 'utf8')).join('\n');
  const clave = partida => `${partida.inicio} ${partida.id}`;
  const todas = new Map(datos.partidas.map(partida => [clave(partida), partida]));
  partidasDelRegistro(texto).forEach(partida => { if (!todas.has(clave(partida))) todas.set(clave(partida), partida); });
  datos.partidas = [...todas.values()].sort((a, b) => clave(a).localeCompare(clave(b)));

  for (const [id, { playtime, lastplayed }] of Object.entries(leerCuenta().apps)) {
    const minutos = Number(playtime) || 0;
    if (!minutos || Number(lastplayed) <= 86400) continue;
    const d = new Date(Number(lastplayed) * 1000);
    const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const suyas = datos.lecturas[id] ??= [];
    const ultima = suyas.at(-1);
    if (ultima?.[0] === dia) ultima[1] = Math.max(ultima[1], minutos);
    else if (!ultima || minutos > ultima[1]) suyas.push([dia, minutos]);
  }
  if (JSON.stringify(datos) !== antes) guardarDatos(ARCHIVO, datos);
}

// Añade a cada juego sus días: { '2026-12-27': minutos }, o null si no consta ninguno
function conDias(datos) {
  let guardado;
  try { guardado = leer(); } catch (error) { // sin los días, lo demás se sigue viendo
    console.error(error.message);
    return datos;
  }
  const { partidas, lecturas } = guardado;
  const dias = {};
  const sumar = (id, dia, minutos) => { const suyos = dias[id] ??= {}; suyos[dia] = (suyos[dia] || 0) + minutos; };
  const minutosDe = ({ inicio, fin }) => (fin ? Math.max(1, Math.round((hora(fin) - hora(inicio)) / 60000)) : 0);
  partidas.forEach(partida => sumar(partida.id, partida.inicio.slice(0, 10), minutosDe(partida)));
  // Lo jugado fuera de este PC: lo que ha subido el total de Steam desde la primera lectura, menos lo que ya se sabe
  for (const [id, [[primerDia, primero], ...resto]] of Object.entries(lecturas)) {
    let apuntado = 0;
    for (const [dia, minutos] of resto) {
      const aqui = partidas.filter(p => p.id === id && p.fin && p.fin.slice(0, 10) > primerDia && p.fin.slice(0, 10) <= dia)
        .reduce((total, p) => total + minutosDe(p), 0);
      const fuera = minutos - primero - aqui - apuntado;
      if (fuera < 10) continue; // unos minutos de diferencia son redondeos
      sumar(id, dia, fuera);
      apuntado += fuera;
    }
  }
  return { ...datos, juegos: datos.juegos.map(juego => ({ ...juego, dias: dias[juego.id] || null })) };
}

function intentar() {
  try { apuntar(); } catch (error) { console.error('No se pudieron apuntar las partidas de Steam:', error.message); }
}

// Al arrancar y cada hora: la app puede pasar días encendida. Si falla, se vuelve a intentar a la hora siguiente
function empezar() {
  intentar();
  setInterval(intentar, 60 * 60 * 1000).unref();
}

module.exports = { empezar, intentar, apuntar, leer, conDias };
