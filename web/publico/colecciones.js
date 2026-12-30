// «¿Qué guardas aquí?» (30/12, diseño 3): la primera vez se pregunta, de una en una, qué es cada colección de tu Steam.
// Después se puede cambiar con «Cambiar mis colecciones», abajo del todo. Se guarda al terminar; en Steam no cambia nada.
//   iniciar(alTerminar) → si ya están elegidas (o al elegirlas), llama a alTerminar para que se vean los juegos.

import { obtenerColecciones, guardarColecciones } from './api.js';

const DESTINOS = [
  ['jugando', 'Jugando', 'Lo que tienes a medias'],
  ['pendiente', 'Pendientes', 'Lo que quieres jugar'],
  ['completado', 'Completados', 'Lo que ya has terminado'],
  ['logros', 'Me faltan logros', 'Terminados, sin el 100 %'],
  [null, 'No mostrar', 'No saldrán en la web'],
];
const $ = id => document.getElementById(id);
const pantalla = $('colecciones');
const juegos = $('vista-videojuegos');

let lista = []; // [{ nombre, juegos, portadas, destino }]; destino sin definir = aún no has dicho qué es
let paso = 0;
let primeraVez = true;
let terminar = () => {};

function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
function boton(clase, texto, alPulsar) {
  const b = crear('button', clase, texto);
  b.type = 'button';
  b.addEventListener('click', alPulsar);
  return b;
}

function mostrar(abierta) {
  pantalla.hidden = !abierta;
  juegos.hidden = abierta;
  document.querySelector('footer').hidden = abierta;
  document.body.classList.remove('cargando');
}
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
    else mensaje('Todavía no tienes colecciones en Steam', 'En Steam, abre tu biblioteca, pulsa un juego con el botón derecho y añádelo a una colección. Haz, por ejemplo, una para lo que juegas, otra para lo pendiente y otra para lo terminado. Las colecciones dinámicas, las que Steam rellena sola, no se pueden leer.');
  } catch (error) {
    mensaje('No se han podido leer tus colecciones', error.message);
  }
  mostrar(true);
}

// Sin colecciones o sin Steam: se explica, y se puede volver a mirar o seguir y añadir juegos a mano
function mensaje(titulo, texto) {
  pantalla.style.setProperty('--fondo', 'none');
  const centro = crear('div', 'cl-mensaje');
  const botones = crear('div', 'cl-pie');
  botones.append(boton('cl-atras', 'Seguir sin ellas', cerrar), boton('cl-seguir', 'Volver a mirar', () => abrir(true)));
  centro.append(crear('h1', '', titulo), crear('p', '', texto), botones);
  pantalla.replaceChildren(centro);
}

function pintar() {
  const coleccion = lista[paso];
  const ultima = paso === lista.length - 1;
  pantalla.style.setProperty('--fondo', `url("/videojuegos-imagen/fondo/${coleccion.portadas[0]}")`);

  const pasos = crear('div', 'cl-pasos');
  const barras = crear('div', 'cl-barras');
  barras.append(...lista.map((_, i) => crear('i', i <= paso ? 'hecho' : '')));
  pasos.append(barras, crear('span', '', `Colección ${paso + 1} de ${lista.length}`));

  const portadas = crear('div', 'cl-portadas');
  portadas.append(...coleccion.portadas.map(id => {
    const imagen = crear('img');
    imagen.src = `/videojuegos-imagen/portada/${id}`;
    imagen.alt = '';
    imagen.addEventListener('error', () => imagen.remove());
    return imagen;
  }));

  const seguir = boton('cl-seguir', ultima ? 'Ver mis juegos' : 'Siguiente', () => (ultima ? guardar(seguir) : ir(1)));
  seguir.disabled = coleccion.destino === undefined;
  const opciones = crear('div', 'cl-opciones');
  opciones.append(...DESTINOS.map(([destino, nombre, detalle]) => {
    const b = boton('cl-opcion', undefined, () => {
      coleccion.destino = destino;
      opciones.querySelectorAll('button').forEach(otro => otro.setAttribute('aria-pressed', otro === b));
      seguir.disabled = false;
    });
    b.setAttribute('aria-pressed', coleccion.destino === destino);
    b.append(crear('b', '', nombre), crear('span', '', detalle));
    return b;
  }));
  const pregunta = crear('div', 'cl-pregunta');
  const titulo = crear('h1', '', `«${coleccion.nombre}»`);
  titulo.tabIndex = -1; // al cambiar de paso, el teclado y los lectores de pantalla empiezan aquí
  pregunta.append(crear('small', '', 'Tu colección de Steam'), titulo,
    crear('p', '', `${coleccion.juegos === 1 ? '1 juego' : `${coleccion.juegos} juegos`}. ¿Qué guardas aquí?`), opciones);

  const centro = crear('div', 'cl-centro');
  centro.append(portadas, pregunta);
  const pie = crear('div', 'cl-pie');
  const nota = crear('span', '', 'En Steam no cambia nada. Podrás cambiarlo cuando quieras.');
  nota.id = 'cl-nota';
  nota.setAttribute('role', 'status');
  pie.append(nota);
  if (paso > 0) pie.append(boton('cl-atras', 'Atrás', () => ir(-1)));
  else if (!primeraVez) pie.append(boton('cl-atras', 'Cancelar', cerrar));
  pie.append(seguir);
  pantalla.replaceChildren(pasos, centro, pie);
}

function ir(cuanto) {
  paso += cuanto;
  pintar();
  pantalla.scrollTo(0, 0);
  pantalla.querySelector('h1').focus({ preventScroll: true });
}

async function guardar(seguir) {
  seguir.disabled = true;
  $('cl-nota').textContent = 'Preparando tus juegos…';
  try {
    await guardarColecciones(Object.fromEntries(lista.map(c => [c.nombre, c.destino])));
    cerrar();
  } catch (error) {
    $('cl-nota').textContent = `No se ha podido guardar: ${error.message}`;
    seguir.disabled = false;
  }
}

$('cambiar-colecciones').addEventListener('click', () => abrir(true));
