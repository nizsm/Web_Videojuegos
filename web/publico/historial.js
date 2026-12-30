// «¿Usas HowLongToBeat?» (30/12): importa los juegos terminados de su lista. Sale la primera vez, después de las colecciones,
// y siempre que se quiera con «Importar de HowLongToBeat», abajo del todo. Hasta el último botón no se guarda nada.
//   importar({ antes, atras, alTerminar }) → antes: cuántos pasos van ya (las colecciones); atras: volver a ellas

import { compararLista, importarLista, obtenerVideojuegos } from './api.js';
import { pantalla, crear, boton, mostrar, pasos, portadas, titulo, opciones, pie, avisar, poner } from './pantalla.js';

const OPCIONES = [
  ['mismo', 'Sí, es el mismo', 'Se le apunta la fecha y las horas'],
  ['otro', 'No, es otro', 'Se añade aparte, como terminado'],
  ['no', 'No importarlo', 'Se queda fuera'],
];
const EN = { pendiente: 'Pendientes', jugando: 'Jugando' };

let antes = 0;
let atras = null;
let terminar = () => {};
let fondos = []; // juegos con portada, para adornar
let lista = []; // lo que ha comparado el servidor
let extras = 0;
let dudosos = []; // sus números en la lista
let decisiones = {};
let leyendo = false;

const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const fecha = dia => new Date(`${dia}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const conPortada = juegos => juegos.map(j => (j.que !== 'otro' && j.suyo?.id) || j.id).filter(id => /^\d+$/.test(id));

export async function importar(opcionesDe) {
  ({ antes = 0, atras = null, alTerminar: terminar } = opcionesDe);
  try {
    const { juegos } = await obtenerVideojuegos();
    fondos = conPortada([...juegos].sort((a, b) => (b.estado === 'completado') - (a.estado === 'completado') || b.horas - a.horas)).slice(0, 6);
  } catch { fondos = []; }
  elegir();
  mostrar(true);
}
function cerrar() {
  mostrar(false);
  terminar();
}

// ---------- 1: elegir el archivo ----------

function elegir() {
  const archivo = crear('input');
  Object.assign(archivo, { type: 'file', accept: '.csv,text/csv', hidden: true });
  archivo.addEventListener('change', () => { comparar(archivo.files[0]); archivo.value = ''; });
  const abrir = crear('a', 'hl-boton', 'Abrir HowLongToBeat ↗');
  Object.assign(abrir, { href: 'https://howlongtobeat.com/', target: '_blank', rel: 'noopener' });

  const instrucciones = crear('ol', 'hl-pasos');
  instrucciones.append(...[
    ['Descarga tu lista', 'Con tu cuenta abierta, entra en «Options». En «Manage Game Lists», busca «Export Games List» y pulsa «All Playthrough Data». Se descarga un archivo .csv', abrir],
    ['Elige aquí el archivo', 'O arrástralo a esta pantalla. Se lee en tu PC: tu lista no se envía a ningún sitio', boton('hl-boton hl-lleno', 'Elegir archivo', () => archivo.click())],
  ].map(([nombre, detalle, accion], i) => {
    const li = crear('li');
    const textos = crear('div');
    textos.append(crear('b', '', nombre), crear('span', '', detalle));
    li.append(crear('i', '', i + 1), textos, accion);
    return li;
  }));
  const pregunta = crear('div', 'cl-pregunta');
  pregunta.append(crear('small', '', 'Opcional'), titulo('¿Usas HowLongToBeat?'),
    crear('p', '', 'Steam no sabe cuándo terminaste cada juego. Tu lista de HowLongToBeat sí, también de los que jugaste en consola.'), instrucciones, archivo);
  const centro = crear('div', 'cl-centro');
  centro.append(...(fondos.length ? [portadas(fondos)] : []), pregunta);
  poner(fondos[0], pasos(antes + 1, antes + 2, `Paso ${antes + 1} de ${antes + 2} · Tu historial`), centro,
    pie(antes ? 'Podrás hacerlo más tarde, con «Importar de HowLongToBeat».' : 'Solo se importan los juegos terminados.',
      ...(atras ? [boton('cl-atras', 'Atrás', atras)] : []), boton('cl-seguir', antes ? 'Saltar' : 'Cancelar', cerrar)));
}

// Soltar el archivo encima vale igual que elegirlo
const eligiendo = () => !pantalla.hidden && pantalla.querySelector('.hl-pasos');
pantalla.addEventListener('dragover', evento => { if (eligiendo()) evento.preventDefault(); });
pantalla.addEventListener('drop', evento => {
  if (!eligiendo()) return;
  evento.preventDefault();
  comparar(evento.dataTransfer.files[0]);
});

async function comparar(archivo) {
  if (!archivo || leyendo) return;
  if (archivo.size > 5e6) return avisar('Ese archivo es demasiado grande para ser la lista de HowLongToBeat');
  leyendo = true;
  avisar('Comparando con tus juegos…');
  try {
    const comparada = await compararLista(await archivo.text());
    if (!eligiendo()) return; // mientras tanto, lo has saltado
    ({ juegos: lista, extras } = comparada);
    dudosos = lista.flatMap((j, i) => (j.tipo === 'dudoso' ? [i] : []));
    decisiones = {};
    dudosos.length ? preguntar(0) : resumir();
  } catch (error) {
    if (eligiendo()) avisar(error.message);
  } finally { leyendo = false; }
}

// ---------- 2: los que se llaman parecido ----------

function preguntar(n) {
  const i = dudosos[n];
  const juego = lista[i];
  const seguir = boton('cl-seguir', 'Siguiente', () => (n + 1 < dudosos.length ? preguntar(n + 1) : resumir()));
  seguir.disabled = !decisiones[i];
  const pregunta = crear('div', 'cl-pregunta');
  pregunta.append(crear('small', '', ['En tu lista de HowLongToBeat', juego.terminado && `terminado el ${fecha(juego.terminado)}`, juego.horas && `${juego.horas.toLocaleString('es-ES')} h`].filter(Boolean).join(' · ')),
    titulo(`«${juego.titulo}»`), crear('p', '', `Entre tus juegos hay uno que se llama parecido: «${juego.suyo.nombre}». ¿Es el mismo?`),
    opciones(OPCIONES, decisiones[i], valor => { decisiones[i] = valor; seguir.disabled = false; }));
  const centro = crear('div', 'cl-centro');
  const suya = conPortada([juego]);
  if (suya.length) { const caja = portadas(suya); caja.classList.add('hl-una'); centro.append(caja); }
  centro.append(pregunta);
  poner(suya[0], pasos(n + 1, dudosos.length, `Juego dudoso ${n + 1} de ${dudosos.length}`), centro,
    pie('Los que se llaman igual ya están emparejados.', boton('cl-atras', 'Atrás', () => (n ? preguntar(n - 1) : elegir())), seguir));
}

// ---------- 3: el resumen, antes de guardar ----------

function resumir() {
  const entran = lista.map((j, i) => ({ ...j, que: j.tipo === 'dudoso' ? decisiones[i] : j.tipo === 'esta' ? 'mismo' : 'otro' })).filter(j => j.que !== 'no');
  const estaban = entran.filter(j => j.que === 'mismo');
  const sinTerminar = estaban.filter(j => EN[j.suyo.estado] && !j.suyo.porDefecto).length;
  const sinFecha = entran.filter(j => !j.terminado).length;
  const importa = boton('cl-seguir', `Importar ${cuantos(entran.length, 'juego', 'juegos')}`, () => guardar(importa));
  importa.disabled = !entran.length;

  const cifras = crear('div', 'hl-cifras');
  cifras.append(...[[estaban.length, 'ya los tenías aquí: ganan fecha y horas'], [entran.length - estaban.length, 'son nuevos: de consola o de otras tiendas'], [sinFecha, 'sin fecha: podrás ponerles el año en su ficha']].map(([n, texto]) => {
    const caja = crear('div');
    caja.append(crear('b', '', n), crear('span', '', texto));
    return caja;
  }));

  const porAnio = {};
  entran.forEach(j => { if (j.terminado) porAnio[j.terminado.slice(0, 4)] = (porAnio[j.terminado.slice(0, 4)] || 0) + 1; });
  const maximo = Math.max(...Object.values(porAnio));
  const grafico = crear('div', 'hl-anios');
  grafico.append(...Object.entries(porAnio).map(([anio, n]) => {
    const columna = crear('div');
    const barra = crear('i');
    barra.style.height = `${(n / maximo) * 100}%`;
    const hueco = crear('span');
    hueco.append(crear('b', '', n), barra);
    columna.append(hueco, crear('small', '', anio));
    return columna;
  }));

  const pregunta = crear('div', 'cl-pregunta');
  pregunta.append(crear('small', '', 'Todavía no se ha guardado nada'), titulo(cuantos(entran.length, 'juego terminado', 'juegos terminados')),
    crear('p', '', ['Esto es lo que se va a apuntar. Lo pendiente y lo que estás jugando sigue saliendo de Steam.',
      sinTerminar && `${cuantos(sinTerminar, 'juego se queda', 'juegos se quedan')} en Pendientes o Jugando, porque ahí los tienes en Steam.`,
      extras && `${cuantos(extras, 'extra (DLC) suma', 'extras (DLC) suman')} sus horas a las de su juego.`].filter(Boolean).join(' ')), cifras, grafico);
  const centro = crear('div', 'cl-centro');
  const ids = [...new Set(conPortada([...entran].sort((a, b) => b.terminado.localeCompare(a.terminado))))].slice(0, 6);
  centro.append(...(ids.length ? [portadas(ids)] : []), pregunta);
  poner(ids[0], pasos(antes + 2, antes + 2, `Paso ${antes + 2} de ${antes + 2} · Tu historial`), centro,
    pie('Antes de guardar se hace una copia de tus datos.', boton('cl-atras', 'Atrás', () => (dudosos.length ? preguntar(dudosos.length - 1) : elegir())), boton('cl-atras', 'No importar', cerrar), importa));
}

async function guardar(importa) {
  importa.disabled = true;
  avisar('Guardando…');
  try {
    await importarLista(decisiones);
    cerrar();
  } catch (error) {
    avisar(`No se ha podido guardar: ${error.message}`);
    importa.disabled = false;
  }
}
