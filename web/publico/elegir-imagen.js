// Ventana «Cambiar imagen» (24/11), la misma para Funkos (la imagen de una colección), Música (la portada de un álbum) y Videojuegos (la portada).
// Busca sola al abrirse con lo que se le pasa, enseña varias opciones para elegir y también deja pegar un enlace.
//
//   const url = await elegirImagen({ titulo, busqueda, tipo: 'coleccion' | 'album' | 'juego', color, nota, actual, juego });
//   → la url elegida, '' si pulsas «Quitar imagen», o null si cancelas.
// 'coleccion' enseña carátulas verticales (series de TVmaze y juegos de Steam); 'juego', diseños de SteamGridDB («juego» es su id);
// 'album', portadas cuadradas de iTunes.

import { buscarImagenes } from './api.js';

const dialogo = document.getElementById('dialogo-imagen');
const formulario = document.getElementById('form-imagen');
const titulo = document.getElementById('imagen-titulo');
const opciones = document.getElementById('imagen-opciones');
const aviso = document.getElementById('imagen-aviso');
const nota = document.getElementById('imagen-nota');
const botonQuitar = document.getElementById('imagen-quitar');

let tipoActual = 'coleccion';
let elegida = '';
let deJuego = { id: '', nombre: '' }; // el id solo vale mientras no se busque otro nombre
let terminar = null; // resuelve la promesa de elegirImagen

function el(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export function elegirImagen({ titulo: textoTitulo, busqueda, tipo, color, nota: textoNota = '', actual = null, juego = '' }) {
  tipoActual = tipo;
  elegida = '';
  deJuego = { id: juego, nombre: busqueda };
  titulo.textContent = textoTitulo;
  nota.textContent = textoNota;
  formulario.q.value = busqueda;
  formulario.enlace.value = '';
  botonQuitar.hidden = !actual;
  dialogo.style.setProperty('--acento', color);
  dialogo.classList.toggle('cuadradas', tipo === 'album');
  dialogo.classList.toggle('im-muchas', tipo === 'juego');
  dialogo.showModal();
  buscar();
  return new Promise(resolver => { terminar = resolver; });
}

async function buscar() {
  const texto = formulario.q.value.trim();
  if (!texto) return;
  opciones.replaceChildren();
  elegida = '';
  aviso.textContent = 'Buscando…';
  try {
    const { opciones: lista, aviso: textoAviso } = await buscarImagenes(tipoActual, texto, texto === deJuego.nombre ? deJuego.id : '');
    aviso.textContent = textoAviso || (lista.length ? '' : 'No ha salido nada. Prueba con otras palabras o pega un enlace.');
    opciones.replaceChildren(...lista.map(opcion));
  } catch (error) {
    aviso.textContent = 'No se pudo buscar: ' + error.message;
  }
}

// Una opción: la imagen, su nombre y de dónde sale. Al pulsarla queda elegida (con el borde de color).
function opcion(o) {
  const boton = el('button', 'im-opcion');
  boton.type = 'button';
  const imagen = el('img');
  imagen.src = o.miniatura || o.url;
  imagen.alt = '';
  imagen.loading = 'lazy';
  boton.append(imagen, el('span', null, o.titulo), el('small', null, o.de));
  boton.addEventListener('click', () => {
    elegida = o.url;
    formulario.enlace.value = '';
    opciones.querySelectorAll('.im-opcion').forEach(b => b.classList.toggle('elegida', b === boton));
  });
  boton.addEventListener('dblclick', () => formulario.requestSubmit());
  return boton;
}

function cerrar(valor) {
  dialogo.close();
  if (terminar) terminar(valor);
  terminar = null;
}

document.getElementById('imagen-buscar').addEventListener('click', buscar);
formulario.q.addEventListener('keydown', evento => {
  if (evento.key === 'Enter') { evento.preventDefault(); buscar(); }
});
// Si escribes un enlace, manda el enlace
formulario.enlace.addEventListener('input', () => opciones.querySelectorAll('.im-opcion').forEach(b => b.classList.remove('elegida')));
formulario.addEventListener('submit', evento => {
  evento.preventDefault();
  const enlace = formulario.enlace.value.trim();
  if (enlace && !/^https:\/\//.test(enlace)) { aviso.textContent = 'El enlace tiene que empezar por https://'; return; }
  const valor = enlace || elegida;
  if (!valor) { aviso.textContent = 'Elige una imagen o pega un enlace.'; return; }
  cerrar(valor);
});
document.getElementById('imagen-cancelar').addEventListener('click', () => cerrar(null));
botonQuitar.addEventListener('click', () => cerrar(''));
dialogo.addEventListener('cancel', () => { if (terminar) terminar(null); terminar = null; }); // tecla Esc
