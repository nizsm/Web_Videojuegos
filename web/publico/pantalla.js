// Lo común de las pantallas paso a paso: «¿Qué guardas aquí?» (colecciones.js) y «¿Usas HowLongToBeat?» (historial.js)

const $ = id => document.getElementById(id);
export const pantalla = $('colecciones');

export function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
export function boton(clase, texto, alPulsar) {
  const b = crear('button', clase, texto);
  b.type = 'button';
  b.addEventListener('click', alPulsar);
  return b;
}

// Abierta: la pantalla paso a paso; cerrada: los juegos
export function mostrar(abierta) {
  pantalla.hidden = !abierta;
  $('vista-videojuegos').hidden = abierta;
  document.querySelector('footer').hidden = abierta;
  document.body.classList.remove('cargando');
}

// Las barritas de arriba: cuántas van de cuántas
export function pasos(hechos, total, texto) {
  const caja = crear('div', 'cl-pasos');
  const barras = crear('div', 'cl-barras');
  barras.append(...Array.from({ length: total }, (_, i) => crear('i', i < hechos ? 'hecho' : '')));
  caja.append(barras, crear('span', '', texto));
  return caja;
}

export function portadas(ids) {
  const caja = crear('div', 'cl-portadas');
  caja.append(...ids.map(id => {
    const imagen = crear('img');
    imagen.src = `/videojuegos-imagen/portada/${id}`;
    imagen.alt = '';
    imagen.addEventListener('error', () => imagen.remove());
    return imagen;
  }));
  return caja;
}

export function titulo(texto) {
  const h1 = crear('h1', '', texto);
  h1.tabIndex = -1; // al cambiar de paso, el teclado y los lectores de pantalla empiezan aquí
  return h1;
}

// Las opciones de una pregunta: [[valor, nombre, detalle]]. «elegida» es la que sale marcada
export function opciones(lista, elegida, alElegir) {
  const caja = crear('div', 'cl-opciones');
  caja.append(...lista.map(([valor, nombre, detalle]) => {
    const b = boton('cl-opcion', undefined, () => {
      caja.querySelectorAll('button').forEach(otro => otro.setAttribute('aria-pressed', otro === b));
      alElegir(valor);
    });
    b.setAttribute('aria-pressed', elegida === valor);
    b.append(crear('b', '', nombre), crear('span', '', detalle));
    return b;
  }));
  return caja;
}

export function pie(texto, ...botones) {
  const caja = crear('div', 'cl-pie');
  const nota = crear('span', '', texto);
  nota.id = 'cl-nota';
  nota.setAttribute('role', 'status');
  caja.append(nota, ...botones);
  return caja;
}
export const avisar = texto => { $('cl-nota').textContent = texto; };

// Pone un paso en la pantalla. fondo: número del juego que se ve detrás, o nada
export function poner(fondo, ...partes) {
  pantalla.style.setProperty('--fondo', fondo ? `url("/videojuegos-imagen/fondo/${fondo}")` : 'none');
  pantalla.replaceChildren(...partes);
  pantalla.scrollTo(0, 0);
  pantalla.querySelector('h1').focus({ preventScroll: true });
}
