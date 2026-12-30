// «¿Qué guardas aquí?» (30/12, diseño 3): la primera vez se pregunta, de una en una, qué es cada colección de tu Steam.
// Después se puede cambiar con «Cambiar mis colecciones», abajo del todo. Se guarda al terminar; en Steam no cambia nada.
// La primera vez sigue con «¿Usas HowLongToBeat?» (historial.js).
//   iniciar(alTerminar) → si ya están elegidas (o al elegirlas), llama a alTerminar para que se vean los juegos.

import { obtenerColecciones, guardarColecciones } from './api.js';
import { crear, boton, mostrar, pasos, portadas, titulo as titular, opciones, pie, avisar, poner } from './pantalla.js';
import { importar } from './historial.js';

const DESTINOS = [
  ['jugando', 'Jugando', 'Lo que tienes a medias'],
  ['pendiente', 'Pendientes', 'Lo que quieres jugar'],
  ['completado', 'Completados', 'Lo que ya has terminado'],
  ['logros', 'Me faltan logros', 'Terminados, sin el 100 %'],
  ['aparte', 'En su pestaña', 'Se verá a la derecha, con su nombre'],
  [null, 'No usarla', 'La web no la tendrá en cuenta'],
];

let lista = []; // [{ nombre, juegos, portadas, destino }]; destino sin definir = aún no has dicho qué es
let paso = 0;
let primeraVez = true;
let terminar = () => {};

function cerrar() {
  mostrar(false);
  terminar();
}

export async function iniciar(alTerminar) {
  terminar = alTerminar;
  await abrir(false);
}

// Con «cambiar», se enseña aunque ya estén elegidas
async function abrir(cambiar) {
  try {
    const { elegidas, colecciones } = await obtenerColecciones();
    if (elegidas && !cambiar) return cerrar();
    primeraVez = !elegidas;
    paso = 0;
    // La primera vez, las que no se entienden por su nombre van sin marcar
    lista = colecciones.map(c => ({ ...c, destino: primeraVez && c.destino === null ? undefined : c.destino }));
    if (lista.length) pintar();
    else mensaje('No tienes colecciones en Steam', 'No pasa nada: verás todos tus juegos. Los que nunca has abierto saldrán en «Pendientes» y los que ya has jugado, en «Sin clasificar», para que digas cuáles has terminado. Si prefieres ordenarlos en Steam, crea allí tus colecciones y vuelve a mirar (las dinámicas, las que Steam rellena sola, no se pueden leer).', 'Ver mis juegos', cambiar ? cerrar : empezarSinColecciones);
  } catch (error) {
    mensaje('No se han podido leer tus colecciones', error.message, 'Seguir sin ellas', cerrar);
  }
  mostrar(true);
}

// Sin colecciones o sin Steam: se explica, y se puede seguir o volver a mirar
function mensaje(titulo, texto, seguir, alSeguir) {
  const centro = crear('div', 'cl-mensaje');
  const botones = crear('div', 'cl-pie');
  botones.append(boton('cl-atras', 'Volver a mirar', () => abrir(!primeraVez)), boton('cl-seguir', seguir, alSeguir));
  const nota = crear('span');
  nota.id = 'cl-nota';
  nota.setAttribute('role', 'status');
  botones.prepend(nota);
  centro.append(titular(titulo), crear('p', '', texto), botones);
  poner(null, centro);
}
async function empezarSinColecciones() {
  avisar('Preparando tus juegos…');
  try {
    await guardarColecciones({});
    await importar({ atras: () => abrir(true), alTerminar: terminar });
  } catch (error) { avisar(`No se ha podido guardar: ${error.message}`); }
}

// En la última: si ninguna es de pendientes, se avisa de lo que va a salir
const nota = () => (paso === lista.length - 1 && !lista.some(c => c.destino === 'pendiente')
  ? 'Ninguna es de pendientes: saldrán también tus demás juegos de Steam.' : 'En Steam no cambia nada. Podrás cambiarlo cuando quieras.');

function pintar() {
  const coleccion = lista[paso];
  const ultima = paso === lista.length - 1;

  const seguir = boton('cl-seguir', !ultima || primeraVez ? 'Siguiente' : 'Ver mis juegos', () => (ultima ? guardar(seguir) : ir(1)));
  seguir.disabled = coleccion.destino === undefined;
  const pregunta = crear('div', 'cl-pregunta');
  pregunta.append(crear('small', '', 'Tu colección de Steam'), titular(`«${coleccion.nombre}»`),
    crear('p', '', `${coleccion.juegos === 1 ? '1 juego' : `${coleccion.juegos} juegos`}. ¿Qué guardas aquí?`),
    opciones(DESTINOS, coleccion.destino, destino => { coleccion.destino = destino; seguir.disabled = false; avisar(nota()); }));

  const centro = crear('div', 'cl-centro');
  centro.append(portadas(coleccion.portadas), pregunta);
  const volver = paso > 0 ? boton('cl-atras', 'Atrás', () => ir(-1)) : !primeraVez && boton('cl-atras', 'Cancelar', cerrar);
  // La primera vez faltan, además, los dos pasos del historial
  poner(coleccion.portadas[0], pasos(paso + 1, lista.length + (primeraVez ? 2 : 0), `Colección ${paso + 1} de ${lista.length}`), centro,
    pie(nota(), ...(volver ? [volver] : []), seguir));
}

function ir(cuanto) {
  paso += cuanto;
  pintar();
}

async function guardar(seguir) {
  seguir.disabled = true;
  avisar('Preparando tus juegos…');
  try {
    await guardarColecciones(Object.fromEntries(lista.map(c => [c.nombre, c.destino])));
    if (primeraVez) await importar({ antes: lista.length, atras: pintar, alTerminar: terminar });
    else cerrar();
  } catch (error) {
    avisar(`No se ha podido guardar: ${error.message}`);
    seguir.disabled = false;
  }
}

document.getElementById('cambiar-colecciones').addEventListener('click', () => abrir(true));
document.getElementById('importar-hltb').addEventListener('click', () => importar({ alTerminar: terminar }));
