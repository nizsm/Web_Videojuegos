// Videojuegos (29/12, mezcla de los diseños 1, 3 y 4): tu biblioteca de Steam para ver lo que juegas y elegir lo siguiente.
// Arriba, el panel: jugando ahora, los demás que juegas y los próximos. Debajo, las pestañas: pendientes repartidos por lo que
// duran, completados por años y logros pendientes; en la web de las amigas puede haber más (sin clasificar y otras colecciones). Al pulsar un juego se abre su ficha, donde se cambia todo.
// Los datos y las reglas están en el servidor (videojuegos.js); cada cambio devuelve la lista entera y se vuelve a dibujar.

import { obtenerVideojuegos, obtenerLogros, cambiarVideojuego, ordenarProximos, buscarVideojuego, anadirVideojuego, quitarVideojuego } from './api.js';
import { elegirImagen } from './elegir-imagen.js';

// Los grupos de pendientes, por horas de historia
const TRAMOS = [
  { id: 'corto', nombre: 'Para un fin de semana', detalle: 'hasta 10 h', hasta: 10 },
  { id: 'medio', nombre: 'Para un par de semanas', detalle: 'de 10 a 20 h', hasta: 20 },
  { id: 'largo', nombre: 'Para un mes largo', detalle: 'más de 20 h', hasta: Infinity },
  { id: 'sin', nombre: 'Sin duración', detalle: 'apunta sus horas', accion: 'Apuntar duraciones', extra: casillaHoras },
];
// Los de «Sin clasificar», por horas jugadas: los que más, seguramente están terminados
const JUGADOS = [
  { id: 'mucho', nombre: 'Muy jugados', detalle: 'más de 15 h', desde: 15 },
  { id: 'algo', nombre: 'Jugados un tiempo', detalle: 'de 3 a 15 h', desde: 3 },
  { id: 'poco', nombre: 'Casi sin jugar', detalle: 'menos de 3 h', desde: 0 },
].map(grupo => ({ ...grupo, accion: 'Clasificar', extra: casillaEstado }));
const ESTADOS = { jugando: 'Jugando', pendiente: 'Pendiente', completado: 'Completado', sin: 'Sin clasificar' };
const VARIOS = { jugando: 'Jugando', pendiente: 'Pendientes', completado: 'Completados', sin: 'Sin clasificar' };
const ORDENES = {
  cortos: (a, b) => (a.duracion || 9999) - (b.duracion || 9999) || porNombre(a, b),
  largos: (a, b) => (b.duracion || 0) - (a.duracion || 0) || porNombre(a, b),
  nombre: (a, b) => porNombre(a, b),
};
const $ = id => document.getElementById(id);

let datos = null;       // lo que manda el servidor
let pestana = 'pendientes'; // o completados, logros, sin, o «aparte:» y el nombre de la colección
let tramoAbierto = null; // id del grupo que se ve entero; null = los grupos en columnas
let logrosAbierto = null; // id del juego que se ve en «Logros pendientes»; al entrar, el que está más cerca
let logrosLeidos = {};    // { id: sus logros }; se vacía al volver a leer Steam
let anioAbierto;        // el año que se ve en «Completados»; al entrar, el último
let fichaDe = null;     // el juego de la ficha abierta
let arrastrado = null;  // id del juego que se está arrastrando

// ---------- Cálculos ----------

const con = estado => datos.juegos.filter(j => j.estado === estado);
const juegoDe = id => datos.juegos.find(j => j.id === id);
const proximos = () => datos.proximos.map(juegoDe).filter(Boolean);
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true });
const porUltima = (a, b) => (b.ultima || '').localeCompare(a.ultima || '') || porNombre(a, b);
const sinTildes = texto => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const tramoDe = j => (j.duracion ? TRAMOS.find(t => j.duracion <= t.hasta) : TRAMOS[3]);
// Cuándo se terminó: el día de tu lista de HowLongToBeat o, si no está, la última vez que lo jugaste. El año de la ficha manda
const finDe = j => j.terminado || j.ultima || '';
const anioDe = j => j.anio || Number(finDe(j).slice(0, 4)) || null;
const porFin = (a, b) => finDe(b).localeCompare(finDe(a)) || porNombre(a, b);
const busqueda = () => sinTildes($('vj-buscar').value.trim());
const redondo = n => n.toLocaleString('es-ES', { maximumFractionDigits: n < 10 ? 1 : 0, useGrouping: 'always' });
const suma = (juegos, dato) => redondo(juegos.reduce((total, j) => total + (j[dato] || 0), 0));
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const fechaCorta = dia => new Date(`${dia}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
// Un pendiente que aún no está en tu Steam (comprado por adelantado, por ejemplo). Al llegar, deja de cumplirse solo
const fueraDeSteam = j => j.estado === 'pendiente' && !j.enSteam;
const porLlegar = j => fueraDeSteam(j) && !j.tienda; // si tiene tienda, ya lo tienes en otro sitio
const hoy = () => new Date().toLocaleDateString('sv'); // AAAA-MM-DD
const textoSalida = j => (fueraDeSteam(j) && j.salida ? `${j.salida > hoy() ? 'Sale' : 'Salió'} el ${fechaCorta(j.salida)}` : null);
const enHLTB = j => `https://howlongtobeat.com/?q=${encodeURIComponent(j.nombre)}`;

// ---------- Piezas ----------

function crear(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
}
function boton(clase, texto, alPulsar) {
  const nodo = crear('button', clase, texto);
  nodo.type = 'button';
  nodo.addEventListener('click', alPulsar);
  return nodo;
}
function enlace(clase, texto, direccion, fuera) {
  const nodo = crear('a', clase, texto);
  nodo.href = direccion;
  if (fuera) { nodo.target = '_blank'; nodo.rel = 'noopener'; }
  return nodo;
}
let quitarAviso;
function avisar(texto, segundos = 6) {
  $('vj-aviso').textContent = texto;
  clearTimeout(quitarAviso);
  quitarAviso = setTimeout(() => { $('vj-aviso').textContent = ''; }, segundos * 1000);
}

// La portada; si no hay (o no carga), una tarjeta con el título
function portada(juego) {
  const caja = crear('span', 'vj-portada');
  const sinPortada = () => { caja.querySelector('img')?.remove(); caja.prepend(crear('span', 'co-sin-portada', juego.nombre)); };
  if (!juego.portada && !/^\d+$/.test(juego.id)) { sinPortada(); return caja; }
  const img = crear('img');
  img.alt = '';
  img.draggable = false; // se arrastra la tarjeta, no la imagen
  img.addEventListener('error', sinPortada);
  img.src = juego.portada || `/videojuegos-imagen/portada/${juego.id}`;
  caja.appendChild(img);
  return caja;
}

// Lo que dura, bajo la portada. Solo se ve en pantallas táctiles (CSS): con ratón ya sale en la ficha rápida
function duraciones(juego) {
  const caja = crear('span', 'vj-dura');
  const linea = (nombre, horas) => {
    const fila = crear('span', '', nombre);
    fila.appendChild(crear('b', '', horas || '—'));
    return fila;
  };
  caja.append(linea('Historia', etiquetaDuracion(juego)), linea('100 %', juego.completista && `${redondo(juego.completista)} h`));
  return caja;
}

// Ficha rápida (efecto 4, 30/12): al pasar el ratón, la portada se oscurece y enseña sus datos. Se ve con CSS (.vj-rapida)
function fichaRapida(juego, conNombre) {
  const caja = crear('span', 'vj-rapida');
  const dato = (nombre, valor) => {
    const fila = crear('span', '', nombre);
    fila.appendChild(crear('b', '', valor || '—'));
    caja.appendChild(fila);
  };
  if (conNombre) caja.appendChild(crear('strong', '', juego.nombre));
  // En los completados, solo el día y las horas, sin rótulos: así caben los nombres largos
  if (juego.estado === 'completado') {
    if (finDe(juego)) caja.appendChild(crear('span', '', fechaCorta(finDe(juego))));
    if (juego.horas) caja.appendChild(crear('b', '', `${redondo(juego.horas)} h`));
    return caja;
  }
  if (porLlegar(juego)) dato('Sale', juego.salida && fechaCorta(juego.salida));
  else dato('Jugadas', (juego.horas || juego.enSteam) && `${redondo(juego.horas)} h`);
  dato('Historia', etiquetaDuracion(juego));
  dato('100 %', juego.completista && `${redondo(juego.completista)} h`);
  return caja;
}

// Un juego con su portada: al pulsarlo se abre la ficha. «etiqueta» va sobre la portada; «dura» pone debajo sus horas
function tarjeta(juego, { titulo = true, etiqueta, dura } = {}) {
  const b = boton('vj-juego', undefined, () => abrirFicha(juego));
  b.dataset.id = juego.id;
  b.setAttribute('aria-label', [juego.nombre, etiqueta, dura && `historia ${etiquetaDuracion(juego)}`, dura && juego.completista && `al 100 % ${redondo(juego.completista)} h`, porLlegar(juego) && 'aún no está en Steam', juego.tienda, textoSalida(juego), juego.todosLogros && 'todos los logros conseguidos'].filter(Boolean).join(', '));
  const caja = portada(juego);
  if (porLlegar(juego)) { b.classList.add('por-llegar'); caja.appendChild(crear('span', 'vj-franja', 'Aún no en Steam')); }
  else if (juego.tienda && juego.estado === 'pendiente') caja.appendChild(crear('span', 'vj-franja vj-tienda', juego.tienda));
  if (etiqueta) caja.appendChild(crear('span', 'vj-horas', etiqueta));
  if (juego.todosLogros) caja.appendChild(crear('span', 'vj-cien'));
  caja.appendChild(fichaRapida(juego, !titulo));
  b.appendChild(caja);
  if (dura) b.appendChild(duraciones(juego));
  if (titulo) b.appendChild(crear('span', 'vj-titulo', juego.nombre));
  arrastrable(b, juego);
  return b;
}
// Los pendientes y los que tienes a medias se pueden arrastrar a «Próximos»
function arrastrable(nodo, juego) {
  if (!['pendiente', 'jugando'].includes(juego.estado)) return;
  nodo.draggable = true;
  nodo.addEventListener('dragstart', evento => {
    arrastrado = juego.id;
    evento.dataTransfer.setData('text/plain', juego.nombre);
    evento.dataTransfer.effectAllowed = 'move';
    $('vista-videojuegos').classList.add('vj-arrastrando');
  });
  nodo.addEventListener('dragend', () => { arrastrado = null; $('vista-videojuegos').classList.remove('vj-arrastrando'); });
}
const etiquetaDuracion = j => (j.duracion ? `${j.aproximada ? '≈ ' : ''}${redondo(j.duracion)} h` : undefined);

// ---------- Dibujo ----------

function pintar() {
  const jugando = con('jugando').sort(porUltima);
  const pendientes = con('pendiente');
  const completados = con('completado');
  const logros = datos.juegos.filter(j => j.logros);
  const buscando = Boolean(busqueda());
  $('videojuegos-resumen').textContent = `${jugando.length} jugando · ${cuantos(pendientes.length, 'pendiente', 'pendientes')}`;
  if ($('vista-videojuegos').hidden) return; // en otra sección solo hace falta el resumen del menú (al entrar aquí se vuelve a cargar)

  if (pestana === 'logros' && !datos.conLogros) pestana = 'pendientes';
  document.querySelector('[data-vj-pestana="logros"]').hidden = !datos.conLogros;
  pintarOtras(buscando);

  $('vista-videojuegos').classList.toggle('vj-compacto', buscando || pestana !== 'pendientes' || Boolean(tramoAbierto));
  pintarPanel(jugando);

  const totales = { pendientes: pendientes.length, completados: completados.length, logros: logros.length };
  Object.keys(totales).forEach(nombre => {
    const b = document.querySelector(`[data-vj-pestana="${nombre}"]`);
    b.setAttribute('aria-pressed', !buscando && b.dataset.vjPestana === pestana);
    b.querySelector('span').textContent = totales[b.dataset.vjPestana];
  });
  $('vj-orden').hidden = buscando || pestana !== 'pendientes';
  if (buscando) pintarBusqueda();
  else if (pestana === 'pendientes') pintarPendientes(pendientes);
  else if (pestana === 'completados') pintarCompletados(completados);
  else if (pestana === 'logros') pintarLogros(logros);
  else if (pestana === 'sin') pintarSinClasificar(con('sin'));
  else pintarAparte(datos.aparte.find(c => c.nombre === pestana.slice(7)));
}

// Las pestañas que no tiene todo el mundo. «Sin clasificar» solo sale si queda alguno suelto que no esté en una colección aparte
function pintarOtras(buscando) {
  const enAparte = new Set(datos.aparte.flatMap(c => c.ids));
  const sueltos = con('sin').filter(j => !enAparte.has(j.id)).length;
  const otras = [...(sueltos ? [['sin', 'Sin clasificar', con('sin').length]] : []),
    ...datos.aparte.map(c => [`aparte:${c.nombre}`, c.nombre, c.ids.filter(juegoDe).length])];
  if (!['pendientes', 'completados', 'logros', ...otras.map(([id]) => id)].includes(pestana)) pestana = 'pendientes';
  $('vj-otras').hidden = !otras.length;
  $('vj-otras').replaceChildren(...otras.map(([id, nombre, total]) => {
    const b = boton('vj-pestana', `${nombre} `, () => abrirPestana(id));
    b.setAttribute('aria-pressed', !buscando && id === pestana);
    b.appendChild(crear('span', '', total));
    return b;
  }));
}

function pintarPanel(jugando) {
  const caja = $('vj-panel');
  const cola = proximos();
  const actual = jugando[0];
  const otros = jugando.slice(1).filter(j => !cola.includes(j)); // los que has puesto en la cola se ven allí
  caja.style.setProperty('--fondo', actual?.enSteam ? `url("/videojuegos-imagen/fondo/${actual.id}")` : 'none');

  const ahora = crear('div', 'vj-ahora');
  const textos = crear('div', 'vj-ahora-textos');
  textos.appendChild(crear('span', 'vj-etiqueta', 'Jugando ahora'));
  if (actual) {
    textos.append(crear('h2', '', actual.nombre), crear('p', '', [
      actual.horas ? `${redondo(actual.horas)} h jugadas` : 'Sin horas en Steam',
      actual.duracion && `dura unas ${redondo(actual.duracion)} h`,
      actual.ultima && `última vez ${fechaCorta(actual.ultima)}`].filter(Boolean).join(' · ')));
    const botones = crear('div', 'vj-botones');
    if (actual.enSteam) botones.appendChild(enlace('btn co-leer', '▶ Jugar', `steam://rungameid/${actual.id}`));
    botones.appendChild(boton('btn co-marcar', '✓ Lo he terminado', () => terminar(actual)));
    if (actual.dias) textos.appendChild(tiraDias(actual));
    textos.appendChild(botones);
    ahora.append(tarjeta(actual, { titulo: false }), textos);
  } else {
    textos.append(crear('h2', '', 'Nada empezado'), crear('p', '', 'Abre la ficha de un juego y ponlo en «Jugando».'));
    ahora.appendChild(textos);
  }

  const partes = [ahora];
  if (otros.length) {
    const medias = crear('div', 'vj-medias');
    const lista = crear('div', 'vj-medias-lista');
    lista.append(...otros.map(j => {
      const b = boton('vj-media', undefined, () => abrirFicha(j));
      const datosJuego = crear('span');
      datosJuego.append(crear('b', '', j.nombre), crear('small', '', [j.horas ? `${redondo(j.horas)} h` : null, j.ultima && fechaCorta(j.ultima)].filter(Boolean).join(' · ')));
      b.append(portada(j), datosJuego);
      arrastrable(b, j);
      return b;
    }));
    medias.append(crear('h3', 'vj-etiqueta', 'También jugando'), lista);
    partes.push(medias);
  }

  const siguientes = crear('div', 'vj-proximos');
  const cabecera = crear('div', 'vj-proximos-cabecera');
  const horas = cola.reduce((total, j) => total + (j.duracion || 0), 0);
  const sinHoras = cola.filter(j => !j.duracion).length; // se dice cuántos no están en la suma, para que no engañe
  cabecera.append(crear('h3', 'vj-etiqueta', 'Próximos a jugar'), crear('small', '', [horas && `${horas.toLocaleString('es-ES')} h${sinHoras ? '' : ' en total'}`, horas && sinHoras && `${sinHoras === 1 ? 'falta' : 'faltan'} las horas de ${sinHoras}`, 'arrastra para ordenar'].filter(Boolean).join(' · ')));
  // Siempre se ven al menos 6 puestos, que en pantallas grandes llenan el ancho. Con más juegos, las portadas se encogen (--puestos) y al final queda un «＋» para otro
  const PUESTOS = 6;
  const conMas = cola.length >= PUESTOS && cola.length < datos.maxProximos;
  const puestos = Math.max(PUESTOS, cola.length);
  const lista = crear('ol', [conMas && 'con-mas', puestos > 7 && 'muchos'].filter(Boolean).join(' '));
  lista.style.setProperty('--puestos', puestos);
  for (let i = 0; i < puestos + conMas; i++) {
    const li = crear('li');
    const juego = cola[i];
    if (juego) {
      const empezado = juego.estado === 'jugando';
      const suya = tarjeta(juego);
      if (empezado) suya.querySelector('.vj-portada').appendChild(crear('span', 'vj-franja vj-empezado', 'A medias'));
      if (porLlegar(juego) && juego.salida) suya.querySelector('.vj-franja').textContent = textoSalida(juego); // las horas salen al pasar el ratón
      li.append(suya, crear('span', 'vj-puesto', i + 1));
    } else {
      const hueco = crear('span', 'vj-hueco', conMas ? '＋' : i === cola.length ? 'Arrastra aquí un juego' : '');
      if (conMas) { li.className = 'vj-otro'; hueco.title = 'Arrastra aquí otro juego'; }
      li.appendChild(hueco);
    }
    li.addEventListener('dragover', evento => { if (arrastrado) { evento.preventDefault(); li.classList.add('encima'); } });
    li.addEventListener('dragleave', () => li.classList.remove('encima'));
    li.addEventListener('drop', evento => {
      evento.preventDefault();
      li.classList.remove('encima');
      if (arrastrado) colocar(arrastrado, i);
    });
    lista.appendChild(li);
  }
  siguientes.append(cabecera, lista);
  partes.push(siguientes);
  caja.replaceChildren(...partes);
}

function pintarPendientes(pendientes) {
  const enCola = new Set(datos.proximos.filter(id => juegoDe(id).estado === 'pendiente'));
  const resto = pendientes.filter(j => !enCola.has(j.id)).sort(ORDENES[$('vj-orden').value]);
  const grupos = TRAMOS.map(t => ({ ...t, juegos: resto.filter(j => tramoDe(j) === t) })).filter(g => g.juegos.length);
  const conDuracion = pendientes.filter(j => j.duracion);
  $('vj-datos').textContent = [enCola.size && `${cuantos(enCola.size, 'pendiente', 'pendientes')} en «Próximos» y ${resto.length} aquí`,
    conDuracion.length && `unas ${suma(conDuracion, 'duracion')} h${conDuracion.length < pendientes.length ? ' entre los que tienen duración' : ' en total'}`].filter(Boolean).join(' · ');

  pintarGrupos(grupos, 'No tienes más juegos pendientes.');
}
// Los juegos repartidos en grupos, uno por columna, y cada uno se puede abrir entero.
// grupos: [{ id, nombre, detalle, juegos, accion, extra }]; extra(juego) → lo que lleva cada juego debajo al abrirlo
function pintarGrupos(grupos, vacio) {
  const abierto = grupos.find(g => g.id === tramoAbierto);
  if (abierto) return pintarTramo(abierto);
  if (tramoAbierto) { tramoAbierto = null; return pintar(); } // ese grupo se ha quedado vacío
  const caja = crear('div', 'vj-grupos');
  caja.append(...grupos.map(g => {
    const seccion = crear('section', 'vj-grupo');
    const juegos = crear('div', 'vj-dos-filas');
    juegos.append(...g.juegos.map(j => tarjeta(j, { dura: !g.extra })));
    seccion.append(cabeceraDe(g, boton('co-mini', g.accion || (g.juegos.length === 1 ? 'Ver' : `Ver los ${g.juegos.length}`), () => { tramoAbierto = g.id; pintar(); })), juegos);
    return seccion;
  }));
  $('vj-contenido').replaceChildren(grupos.length ? caja : crear('p', 'co-vacio', vacio));
}
function pintarSinClasificar(juegos) {
  $('vj-datos').textContent = 'Steam no dice si los terminaste: dilo tú y pasarán a su sitio';
  juegos.sort((a, b) => b.horas - a.horas || porNombre(a, b));
  pintarGrupos(JUGADOS.map((g, i) => ({ ...g, juegos: juegos.filter(j => j.horas >= g.desde && (!i || j.horas < JUGADOS[i - 1].desde)) })).filter(g => g.juegos.length), 'No queda ninguno por clasificar.');
}
// Otra colección de Steam: sus juegos, según cómo los lleves
function pintarAparte({ nombre, ids }) {
  $('vj-datos').textContent = `Tu colección «${nombre}» de Steam`;
  const juegos = ids.map(juegoDe).filter(Boolean).sort(porNombre);
  pintarGrupos(Object.entries(VARIOS).map(([estado, titulo]) => ({ id: estado, nombre: titulo, juegos: juegos.filter(j => j.estado === estado) })).filter(g => g.juegos.length), 'No tienes juegos en esa colección de Steam.');
}
function cabeceraDe(grupo, accion) {
  const cabecera = crear('div', 'vj-grupo-cabecera');
  cabecera.append(crear('h2', '', grupo.nombre), crear('span', '', [grupo.detalle, cuantos(grupo.juegos.length, 'juego', 'juegos')].filter(Boolean).join(' · ')), accion);
  return cabecera;
}

// Un grupo entero. En algunos, cada juego lleva debajo su casilla, para ir uno tras otro
function pintarTramo(grupo) {
  const seccion = crear('section', 'vj-grupo');
  const juegos = crear('div', 'vj-rejilla');
  juegos.append(...grupo.juegos.map(j => {
    if (!grupo.extra) return tarjeta(j, { dura: true });
    const caja = crear('div', 'vj-apuntar');
    caja.append(tarjeta(j), ...grupo.extra(j, caja));
    return caja;
  }));
  seccion.append(cabeceraDe(grupo, boton('co-mini', '‹ Volver a los grupos', () => { tramoAbierto = null; pintar(); })), juegos);
  $('vj-contenido').replaceChildren(seccion);
}
function casillaHoras(j, caja) {
  const horas = crear('input');
  Object.assign(horas, { type: 'number', min: 0.5, max: 2000, step: 0.5, placeholder: 'Horas' });
  horas.setAttribute('aria-label', `Horas que dura ${j.nombre}`);
  // Se guarda sin volver a dibujar, para poder ir de una casilla a otra con el tabulador
  horas.addEventListener('change', async () => {
    const guardado = await guardar(() => cambiarVideojuego(j.id, { duracion: horas.value || null }), `${j.nombre}: ${horas.value ? `${horas.value} h` : 'sin duración'}`, false);
    caja.classList.toggle('hecho', guardado && Boolean(horas.value));
  });
  const buscar = enlace('', 'Ver en HLTB ↗', enHLTB(j), true);
  buscar.setAttribute('aria-label', `Buscar ${j.nombre} en HowLongToBeat`);
  return [buscar, horas];
}
function casillaEstado(j, caja) {
  const estado = crear('select');
  estado.append(new Option('Elegir…', ''), ...['completado', 'jugando', 'pendiente'].map(e => new Option(ESTADOS[e], e)));
  estado.options[0].disabled = true;
  estado.setAttribute('aria-label', `Cómo llevas ${j.nombre}`);
  estado.addEventListener('change', async () => {
    // Al terminarlo, el año sería el de hoy: aquí es el de la última vez que se jugó
    const anio = estado.value === 'completado' && j.ultima ? { anio: Number(j.ultima.slice(0, 4)) } : {};
    const guardado = await guardar(() => cambiarVideojuego(j.id, { estado: estado.value, ...anio }), `${j.nombre}: ${ESTADOS[estado.value]}`, false);
    caja.classList.toggle('hecho', guardado);
  });
  return [estado];
}

// Completados (partidas guardadas, estilo 3 de 4, 30/12): el año abierto a la izquierda y todos los años a la derecha
const resumenAnio = juegos => [cuantos(juegos.length, 'juego', 'juegos'), juegos.some(j => j.horas) && `${suma(juegos, 'horas')} h`].filter(Boolean);
function pintarCompletados(completados) {
  $('vj-datos').textContent = `${suma(completados, 'horas')} horas jugadas`;
  if (!completados.length) return $('vj-contenido').replaceChildren(crear('p', 'co-vacio', 'Aún no has terminado ningún juego.'));
  const porAnio = Map.groupBy(completados.sort(porFin), anioDe);
  const anios = [...porAnio.keys()].sort((a, b) => (b || 0) - (a || 0)); // los que no tienen fecha, al final
  if (!porAnio.has(anioAbierto)) anioAbierto = anios[0];

  const juegos = porAnio.get(anioAbierto);
  const abierto = crear('section', 'vj-abierto');
  const cabecera = crear('div', 'vj-abierto-cabecera');
  cabecera.append(crear('h2', '', anioAbierto || 'Sin fecha'), crear('span', '', resumenAnio(juegos).join(' · ')));
  // Cuantos menos juegos tiene el año, más grandes salen sus portadas
  const columnas = juegos.length <= 6 ? 3 : juegos.length <= 12 ? 4 : juegos.length <= 20 ? 5 : juegos.length <= 30 ? 6 : 7;
  const lista = crear('div', 'vj-abierto-juegos');
  lista.style.setProperty('--columnas', columnas);
  lista.style.setProperty('--filas', Math.ceil(juegos.length / columnas));
  lista.append(...juegos.map(j => tarjeta(j, { titulo: false })));
  abierto.append(cabecera, lista);

  const ranuras = crear('div', 'vj-ranuras');
  ranuras.append(...anios.map(anio => ranura(anio, porAnio.get(anio))));
  const caja = crear('div', 'vj-partidas');
  caja.append(abierto, ranuras);
  $('vj-contenido').replaceChildren(caja);
}
// Un año, como una partida guardada: de fondo, el paisaje de su juego más jugado, y las portadas de los tres primeros
function ranura(anio, juegos) {
  const masJugados = [...juegos].sort((a, b) => b.horas - a.horas);
  const b = boton('vj-ranura', undefined, () => {
    anioAbierto = anio;
    pintar();
    $('vj-contenido').querySelector('.vj-ranura[aria-pressed="true"]').focus({ preventScroll: true }); // se ha dibujado de nuevo
    const abierto = $('vj-contenido').querySelector('.vj-abierto');
    if (abierto.getBoundingClientRect().top < 0) abierto.scrollIntoView(); // en estrecho, el año abierto queda arriba
  });
  b.setAttribute('aria-pressed', anio === anioAbierto);
  // Los que tienen número de Steam (aunque no estén en el tuyo). Si uno no tiene paisaje, se ve el del siguiente
  const paisajes = masJugados.filter(j => /^\d+$/.test(j.id)).slice(0, 3).map(j => `url("/videojuegos-imagen/fondo/${j.id}")`);
  b.style.setProperty('--paisaje', paisajes.join(', ') || 'none');
  const textos = crear('span', 'vj-ranura-textos');
  textos.append(crear('b', '', anio || 'Sin fecha'), ...resumenAnio(juegos).map(t => crear('small', '', t)));
  const portadas = crear('span', 'vj-ranura-portadas');
  portadas.append(...masJugados.slice(0, 3).map(portada));
  b.append(textos, portadas);
  return b;
}

function pintarRejilla(juegos, etiqueta, vacio) {
  const rejilla = crear('div', 'vj-rejilla');
  rejilla.append(...juegos.map(j => tarjeta(j, { etiqueta: etiqueta(j) })));
  $('vj-contenido').replaceChildren(juegos.length ? rejilla : crear('p', 'co-vacio', vacio));
}

// Logros pendientes (diseño 1 de 3, 31/12): a la izquierda, lo que falta del juego abierto; a la derecha, todos, del que está más cerca al que menos
const porCiento = ({ conseguidos }) => (conseguidos ? Math.floor((100 * conseguidos[0]) / conseguidos[1]) : null);
function barraLogros(juego) {
  const barra = crear('span', 'vj-progreso');
  const hecho = crear('i');
  hecho.style.width = `${porCiento(juego) || 0}%`;
  barra.appendChild(hecho);
  return barra;
}
function pintarLogros(logros) {
  const faltan = logros.reduce((total, { conseguidos: c }) => total + (c ? c[1] - c[0] : 0), 0);
  $('vj-datos').textContent = `${cuantos(faltan, 'logro', 'logros')} por conseguir`;
  if (!logros.length) return $('vj-contenido').replaceChildren(crear('p', 'co-vacio', 'No tienes juegos en esa colección de Steam.'));
  logros.sort((a, b) => (porCiento(b) ?? -1) - (porCiento(a) ?? -1) || porNombre(a, b));
  const abierto = logros.find(j => j.id === logrosAbierto) || logros[0];
  logrosAbierto = abierto.id;

  const columnas = [[6, 3], [12, 4], [15, 5], [18, 6], [21, 7], [32, 8]].find(([hasta]) => logros.length <= hasta)?.[1] || 10;
  const todos = crear('div', 'vj-logros-juegos');
  todos.style.setProperty('--columnas', columnas);
  todos.style.setProperty('--filas', Math.ceil(logros.length / columnas));
  todos.append(...logros.map(j => {
    const b = boton('vj-juego', undefined, () => {
      logrosAbierto = j.id;
      pintar();
      $('vj-contenido').querySelector('.vj-logros-juegos [aria-pressed="true"]').focus({ preventScroll: true }); // se ha dibujado de nuevo
      const panel = $('vj-contenido').querySelector('.vj-logros-abierto');
      if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView(); // en estrecho, el juego abierto queda arriba
    });
    b.setAttribute('aria-pressed', j === abierto);
    b.setAttribute('aria-label', [j.nombre, j.conseguidos && `${j.conseguidos[0]} de ${j.conseguidos[1]} logros`].filter(Boolean).join(', '));
    const caja = portada(j);
    caja.appendChild(fichaRapida(j, true));
    const cifras = crear('span', 'vj-cifras');
    cifras.append(crear('b', '', j.conseguidos ? `${porCiento(j)} %` : '—'), crear('span', '', j.conseguidos ? `${j.conseguidos[0]} de ${j.conseguidos[1]}` : 'sin datos'));
    b.append(caja, cifras, barraLogros(j));
    return b;
  }));
  const caja = crear('div', 'vj-logros');
  caja.append(logrosDeUno(abierto), todos);
  $('vj-contenido').replaceChildren(caja);
}
function logrosDeUno(juego) {
  const seccion = crear('section', 'vj-logros-abierto');
  const cabecera = crear('div', 'vj-logros-cabecera');
  cabecera.style.setProperty('--fondo', /^\d+$/.test(juego.id) ? `url("/videojuegos-imagen/fondo/${juego.id}")` : 'none');
  const textos = crear('div');
  textos.append(crear('h2', '', juego.nombre), crear('p', '', [juego.conseguidos && `${juego.conseguidos[0]} de ${juego.conseguidos[1]} logros`, juego.horas && `${redondo(juego.horas)} h jugadas`].filter(Boolean).join(' · ')), barraLogros(juego));
  cabecera.append(tarjeta(juego, { titulo: false }), textos);
  if (juego.conseguidos) cabecera.appendChild(crear('b', '', `${porCiento(juego)} %`));
  const lista = crear('div', 'vj-logros-lista');
  seccion.append(cabecera, lista);

  const leidos = logrosLeidos[juego.id];
  if (leidos !== undefined) lista.append(...listaLogros(leidos));
  else {
    lista.appendChild(crear('p', 'nota', 'Leyendo sus logros…'));
    obtenerLogros(juego.id).then(suyos => {
      logrosLeidos[juego.id] = suyos;
      lista.replaceChildren(...listaLogros(suyos));
    }).catch(error => lista.replaceChildren(crear('p', 'nota', `No se han podido leer: ${error.message}`)));
  }
  return seccion;
}
// Lo que falta y, si queda sitio, los últimos conseguidos
function listaLogros(logros) {
  if (!logros) return [crear('p', 'nota', 'Steam no tiene en este PC los logros de este juego. Ábrelo una vez y vuelve a actualizar.')];
  const faltan = logros.filter(l => !l.conseguido).sort((a, b) => a.oculto - b.oculto);
  const ultimos = logros.filter(l => l.fecha).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8);
  const grupo = (titulo, suyos) => {
    const ul = crear('ul');
    ul.append(...suyos.map(unLogro));
    return [crear('h3', '', titulo), ul];
  };
  return [...(faltan.length ? grupo(faltan.length === 1 ? 'Te falta 1' : `Te faltan ${faltan.length}`, faltan) : [crear('h3', '', '¡Los tienes todos!')]),
    ...(faltan.length <= 8 && ultimos.length ? grupo('Los últimos que conseguiste', ultimos) : [])];
}
function unLogro({ nombre, pide, oculto, conseguido, fecha, icono }) {
  const li = crear('li');
  const img = crear('img');
  img.alt = '';
  img.loading = 'lazy';
  img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
  if (icono) img.src = icono;
  const textos = crear('div');
  textos.appendChild(crear('b', '', nombre));
  // Lo que pide un logro oculto puede contar algo de la historia: solo se ve si se pulsa
  if (!conseguido && oculto) {
    const ver = boton('vj-oculto', 'Oculto: ver qué pide', () => ver.replaceWith(crear('span', '', pide || 'Steam no dice qué pide')));
    textos.appendChild(ver);
  } else textos.appendChild(crear('span', '', conseguido ? fechaCorta(fecha) : pide));
  li.append(img, textos);
  return li;
}

function pintarBusqueda() {
  const encontrados = datos.juegos.filter(j => sinTildes(j.nombre).includes(busqueda())).sort(porNombre);
  $('vj-datos').textContent = cuantos(encontrados.length, 'juego encontrado', 'juegos encontrados');
  pintarRejilla(encontrados, j => ESTADOS[j.estado], 'No lo tienes aquí. Puedes añadirlo con «＋ Añadir juego».');
}

// ---------- Cambios ----------

// Hace un cambio en el servidor, que devuelve la lista entera. Devuelve si ha ido bien
async function guardar(accion, hecho, dibujar = true) {
  try {
    datos = await accion();
    if (dibujar) pintar();
    if (hecho) avisar(hecho);
    return true;
  } catch (error) {
    avisar(`No se pudo guardar: ${error.message}`);
    return false;
  }
}
const terminar = juego => guardar(() => cambiarVideojuego(juego.id, { estado: 'completado' }), `¡Terminado! ${juego.nombre} pasa a «Completados»`);

// Pone un juego en un puesto de la cola (desde pendientes o desde otro puesto)
function colocar(id, puesto) {
  const sin = datos.proximos.filter(otro => otro !== id);
  sin.splice(Math.min(puesto, sin.length), 0, id);
  return guardar(() => ordenarProximos(sin), `${juegoDe(id).nombre}: puesto ${sin.indexOf(id) + 1} de «Próximos»`);
}

// Soltar un juego de la cola fuera de ella (en «a medias» o en los pendientes) lo saca
$('vista-videojuegos').addEventListener('dragover', evento => { if (datos?.proximos.includes(arrastrado) && !evento.target.closest('.vj-proximos')) evento.preventDefault(); });
$('vista-videojuegos').addEventListener('drop', evento => {
  if (!datos?.proximos.includes(arrastrado) || evento.target.closest('.vj-proximos')) return;
  evento.preventDefault();
  const id = arrastrado;
  guardar(() => ordenarProximos(datos.proximos.filter(otro => otro !== id)), `${juegoDe(id).nombre} sale de «Próximos»`);
});

// ---------- Ficha de un juego ----------

const ficha = $('dialogo-videojuego');
const formFicha = $('form-videojuego');

// ---------- Días jugados (j.dias = { día: minutos }; los guarda partidas.js) ----------

const diaMas = (dia, n) => { const d = new Date(`${dia}T12:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 86400000) + 1; // contando los dos
const diaCorto = dia => new Date(`${dia}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const enHoras = minutos => `${redondo(Math.max(0.1, minutos / 60))}\u00A0h`; // con espacio fijo: el número y la h no se separan

// «9 días en los 36 que llevas con él · 2,8 h por día»
function resumenDias(j) {
  const dias = Object.keys(j.dias).sort();
  const conHoras = Object.values(j.dias).filter(Boolean); // 0: ese día jugaste, pero no se sabe cuánto
  const minutos = conHoras.reduce((a, b) => a + b, 0);
  const antes = (j.horas || 0) - minutos / 60; // lo de antes de tener los días apuntados
  const yaEmpezado = antes > 0.5;
  const llevas = diasEntre(dias[0], hoy());
  let cuando = dias.length === 1 ? `el ${diaCorto(dias[0])}` : `entre el ${diaCorto(dias[0])} y el ${diaCorto(dias.at(-1))}`;
  if (j.estado === 'jugando' && llevas > 1) cuando = yaEmpezado ? `en los últimos ${llevas}` : `en los ${llevas} que llevas con él`;
  const linea = crear('p', 'vj-dias-resumen');
  linea.append(crear('b', '', cuantos(dias.length, 'día', 'días')), ` ${cuando}${conHoras.length ? ` · ${enHoras(minutos / conHoras.length)}${dias.length > 1 ? ' por día' : ''}` : ''}`);
  return { linea, dias, antes: yaEmpezado ? `Y ${redondo(antes)} h de antes, sin saber los días` : null };
}

// En «Jugando ahora»: una barra por día, desde que lo empezaste hasta hoy (como mucho, los últimos 90 días)
function tiraDias(j) {
  const { linea, dias } = resumenDias(j);
  const total = Math.min(90, diasEntre(dias[0], hoy()));
  const primero = diaMas(hoy(), 1 - total);
  const maximo = Math.max(...Object.values(j.dias), 1);
  const barras = crear('div', 'vj-dias-barras');
  for (let i = 0; i < total; i++) {
    const dia = diaMas(primero, i);
    const barra = crear('i');
    if (j.dias[dia] !== undefined) {
      barra.style.height = `${Math.max(8, j.dias[dia] / maximo * 100)}%`;
      barra.title = `${diaCorto(dia)}${j.dias[dia] ? `: ${enHoras(j.dias[dia])}` : ''}`;
    }
    barras.appendChild(barra);
  }
  const pie = crear('div', 'vj-dias-pie');
  pie.append(crear('span', '', diaCorto(primero)), crear('span', '', 'hoy'));
  const caja = crear('div', 'vj-dias');
  caja.append(linea, barras, pie);
  return caja;
}

// En la ficha: un calendario con la portada en los días jugados. Se ven dos meses y, si hay más, se pasa con las flechas
const MESES_A_LA_VEZ = 2;
function pintarCalendario(j) {
  const caja = $('vj-ficha-dias');
  caja.hidden = !j.dias;
  if (!j.dias) return;
  const { linea, dias, antes } = resumenDias(j);
  const meses = [];
  for (let mes = dias[0].slice(0, 7); mes <= dias.at(-1).slice(0, 7); mes = diaMas(`${mes}-28`, 5).slice(0, 7)) meses.push(mes);
  ficha.style.setProperty('--meses', Math.min(meses.length, MESES_A_LA_VEZ));

  caja.style.setProperty('--portada', `url("${j.portada || `/videojuegos-imagen/portada/${j.id}`}")`);

  const hojas = crear('div', 'vj-meses');
  const flechas = crear('div', 'vj-meses-flechas');
  let desde = Math.max(0, meses.length - MESES_A_LA_VEZ);
  const pasar = pasos => {
    desde += pasos;
    hojas.replaceChildren(...meses.slice(desde, desde + MESES_A_LA_VEZ).map(mes => unMes(j, mes)));
    flechas.children[0].disabled = desde === 0;
    flechas.children[1].disabled = desde + MESES_A_LA_VEZ >= meses.length;
  };
  flechas.append(boton('co-mini', '‹ Antes', () => pasar(-1)), boton('co-mini', 'Después ›', () => pasar(1)));
  flechas.hidden = meses.length <= MESES_A_LA_VEZ;
  pasar(0);
  caja.replaceChildren(linea, hojas, flechas);
  if (antes) caja.insertBefore(crear('p', 'nota', antes), hojas);
}

function unMes(j, mes) {
  const [anio, numero] = mes.split('-').map(Number);
  const jugados = Object.keys(j.dias).filter(dia => dia.startsWith(mes));
  const nombre = new Date(anio, numero - 1, 1).toLocaleDateString('es-ES', { month: 'long' });
  const cabecera = crear('h3', '', `${nombre[0].toUpperCase()}${nombre.slice(1)} ${anio}`);
  const minutosMes = jugados.reduce((total, dia) => total + j.dias[dia], 0);
  cabecera.appendChild(crear('span', '', jugados.length ? [cuantos(jugados.length, 'día', 'días'), minutosMes && enHoras(minutosMes)].filter(Boolean).join(' · ') : 'Sin jugar'));

  const hoja = crear('div', 'vj-mes-dias');
  hoja.append(...'LMXJVSD'.split('').map(letra => crear('small', '', letra)));
  for (let dia = `${mes}-01`; dia.startsWith(mes); dia = diaMas(dia, 1)) {
    const minutos = j.dias[dia];
    const casilla = crear('div', minutos === undefined ? '' : 'jugado', Number(dia.slice(8)));
    if (minutos) casilla.appendChild(crear('b', '', enHoras(minutos)));
    if (dia === hoy()) casilla.classList.add('hoy');
    hoja.appendChild(casilla);
  }
  hoja.children[7].style.gridColumnStart = (new Date(anio, numero - 1, 1).getDay() + 6) % 7 + 1; // la semana empieza en lunes
  hoja.appendChild(crear('div', 'vj-mes-hueco')); // reserva la sexta semana: así la ventana no cambia de alto al pasar de mes
  const caja = crear('div', 'vj-mes');
  caja.append(cabecera, hoja);
  return caja;
}

function abrirFicha(juego) {
  fichaDe = juego = juegoDe(juego.id); // el último dato, por si ha cambiado sin volver a dibujar
  formFicha.reset();
  $('vj-ficha-portada').replaceChildren(portada(juego));
  $('vj-ficha-nombre').textContent = juego.nombre;
  $('vj-ficha-datos').textContent = [juego.horas ? `${redondo(juego.horas)} h jugadas` : juego.enSteam ? 'Sin empezar' : porLlegar(juego) ? 'Aún no está en tu Steam' : juego.tienda ? 'Sin horas apuntadas' : 'Fuera de tu Steam', juego.tienda, textoSalida(juego), juego.ultima && `última vez ${fechaCorta(juego.ultima)}`, juego.conseguidos && `${juego.conseguidos[0]} de ${juego.conseguidos[1]} logros`].filter(Boolean).join(' · ');
  $('vj-ficha-jugar').hidden = !juego.enSteam;
  $('vj-ficha-jugar').href = `steam://rungameid/${juego.id}`;
  $('vj-ficha-hltb').href = enHLTB(juego);
  formFicha.estado.querySelector('[value="sin"]').hidden = juego.estado !== 'sin';
  formFicha.estado.value = juego.estado;
  formFicha.duracion.value = juego.duracion || '';
  formFicha.completista.value = juego.completista || '';
  formFicha.anio.value = juego.anio || '';
  formFicha.salida.value = juego.salida || '';
  formFicha.tienda.value = juego.tienda || '';
  formFicha.todosLogros.checked = juego.todosLogros;
  $('vj-ficha-tienda').hidden = juego.enSteam;
  formFicha.anio.placeholder = finDe(juego).slice(0, 4);
  formFicha.anio.max = new Date().getFullYear();
  const enCola = datos.proximos.includes(juego.id);
  const puestos = enCola ? datos.proximos.length : Math.min(datos.proximos.length + 1, datos.maxProximos);
  const llena = !enCola && datos.proximos.length >= datos.maxProximos;
  formFicha.puesto.replaceChildren(new Option(llena ? 'No (la cola está llena)' : 'No', ''), ...(llena ? [] : Array.from({ length: puestos }, (_, i) => new Option(`Puesto ${i + 1}`, i + 1))));
  formFicha.puesto.value = enCola ? datos.proximos.indexOf(juego.id) + 1 : '';
  $('vj-ficha-error').textContent = '';
  ajustarFicha();
  pintarCalendario(juego);
  ficha.showModal();
}
// El puesto no tiene sentido en los terminados; la salida, si además no está en Steam; y el año, en los terminados.
// La casilla de los logros, solo si Steam no los sabe y el juego está empezado
function ajustarFicha() {
  $('vj-ficha-puesto').hidden = ['completado', 'sin'].includes(formFicha.estado.value);
  $('vj-ficha-anio').hidden = formFicha.estado.value !== 'completado';
  $('vj-ficha-salida').hidden = fichaDe.enSteam || formFicha.estado.value !== 'pendiente';
  $('vj-ficha-logros').hidden = Boolean(fichaDe.conseguidos) || formFicha.estado.value === 'pendiente';
}
formFicha.estado.addEventListener('change', () => {
  if (formFicha.estado.value === 'jugando') formFicha.puesto.value = ''; // al empezarlo sale de la cola, salvo que le pongas un puesto
  ajustarFicha();
});

formFicha.addEventListener('submit', async evento => {
  evento.preventDefault();
  const { id, nombre } = fichaDe;
  const estado = formFicha.estado.value;
  const puesto = $('vj-ficha-puesto').hidden ? 0 : Number(formFicha.puesto.value);
  const cambios = { ...(estado !== 'sin' && { estado }), duracion: formFicha.duracion.value || null, completista: formFicha.completista.value || null };
  // El año solo se manda si se ha tocado; así, al terminarlo, el servidor pone el de ahora
  if (estado === 'completado' && formFicha.anio.value !== String(fichaDe.anio || '')) cambios.anio = formFicha.anio.value || null;
  if (!fichaDe.enSteam) cambios.tienda = formFicha.tienda.value;
  if (!$('vj-ficha-logros').hidden) cambios.todosLogros = formFicha.todosLogros.checked;
  if (!$('vj-ficha-salida').hidden) cambios.salida = formFicha.salida.value || null;
  try {
    let nuevos = await cambiarVideojuego(id, cambios);
    const antes = nuevos.proximos.indexOf(id) + 1;
    if (puesto !== antes) {
      const cola = nuevos.proximos.filter(otro => otro !== id);
      if (puesto) cola.splice(puesto - 1, 0, id);
      nuevos = await ordenarProximos(cola);
    }
    datos = nuevos;
    ficha.close();
    pintar();
    avisar(`Guardado: ${nombre}`);
  } catch (error) {
    $('vj-ficha-error').textContent = error.message;
  }
});
// Otra portada: de SteamGridDB o pegando un enlace. Se guarda al elegirla; «Quitar imagen» vuelve a la de Steam
$('vj-ficha-caratula').addEventListener('click', async () => {
  const { id, nombre, portada: actual } = fichaDe;
  const valor = await elegirImagen({ titulo: `Portada de «${nombre}»`, busqueda: nombre, tipo: 'juego', color: 'var(--videojuegos)', nota: 'En Steam no cambia nada.', actual, juego: id });
  if (valor === null || !await guardar(() => cambiarVideojuego(id, { portada: valor }), `Portada cambiada: ${nombre}`)) return;
  fichaDe = juegoDe(id);
  $('vj-ficha-portada').replaceChildren(portada(fichaDe));
});
$('vj-ficha-cancelar').addEventListener('click', () => ficha.close());
$('vj-ficha-quitar').addEventListener('click', async () => {
  if (!confirm(`¿Quitar «${fichaDe.nombre}» de Videojuegos? En Steam no cambia nada.`)) return;
  ficha.close();
  await guardar(() => quitarVideojuego(fichaDe.id), `${fichaDe.nombre} ya no sale aquí`);
});

// ---------- Añadir un juego ----------

const nuevo = $('dialogo-videojuego-nuevo');
const formNuevo = $('form-videojuego-nuevo');

$('vj-anadir').addEventListener('click', () => {
  if (!datos) return;
  formNuevo.reset();
  formNuevo.nombre.value = $('vj-buscar').value.trim();
  $('vj-nuevo-resultados').replaceChildren();
  $('vj-nuevo-error').textContent = '';
  nuevo.showModal();
});
$('vj-nuevo-cancelar').addEventListener('click', () => nuevo.close());

async function anadir(juego) {
  const proximo = formNuevo.estado.value === 'proximo';
  try {
    datos = await anadirVideojuego({ ...juego, estado: proximo ? 'pendiente' : formNuevo.estado.value, proximo, tienda: formNuevo.tienda.value });
    nuevo.close();
    $('vj-buscar').value = '';
    pintar();
    avisar(`Añadido${proximo ? ' a «Próximos»' : ''}: ${juego.nombre}`);
  } catch (error) {
    $('vj-nuevo-error').textContent = error.message;
  }
}
// Al buscar salen los de la tienda de Steam (con portada) y, al final, añadirlo solo con el nombre
formNuevo.addEventListener('submit', async evento => {
  evento.preventDefault();
  const nombre = formNuevo.nombre.value.trim();
  if (!nombre) return;
  $('vj-nuevo-error').textContent = 'Buscando…';
  let encontrados = [];
  try {
    encontrados = await buscarVideojuego(nombre);
    $('vj-nuevo-error').textContent = encontrados.length ? 'Pulsa el tuyo, aunque no lo tengas en tu Steam: así sale con su portada y su fecha.' : 'No está en la tienda de Steam, pero puedes añadirlo igual.';
  } catch (error) {
    $('vj-nuevo-error').textContent = error.message;
  }
  $('vj-nuevo-resultados').replaceChildren(...encontrados.map(j => {
    const b = boton('vj-media', undefined, () => anadir(j));
    const textos = crear('span');
    textos.append(crear('b', '', j.nombre), crear('small', '', 'En la tienda de Steam'));
    b.append(portada(j), textos);
    return b;
  }), boton('co-mini', encontrados.length ? `No es ninguno: añadir solo el nombre «${nombre}»` : `Añadir solo el nombre «${nombre}»`, () => anadir({ nombre })));
});

// ---------- Arranque ----------

$('vj-buscar').addEventListener('input', () => { if (datos) pintar(); });
$('vj-orden').addEventListener('change', () => { if (datos) pintar(); });
$('vj-actualizar').addEventListener('click', async () => {
  avisar('Leyendo Steam…');
  if (await cargarVideojuegos() && !datos.aviso) avisar('Actualizado con lo que dice Steam');
});
document.querySelectorAll('[data-vj-pestana]').forEach(b => b.addEventListener('click', () => abrirPestana(b.dataset.vjPestana)));
function abrirPestana(cual) {
  if (!datos) return;
  pestana = cual;
  portadaGeneral();
}
function portadaGeneral() {
  tramoAbierto = null;
  $('vj-buscar').value = '';
  pintar();
}
// Pulsar «Videojuegos» en el menú vuelve a los pendientes
document.addEventListener('vista-general', evento => {
  if (evento.detail !== 'videojuegos' || !datos) return;
  pestana = 'pendientes';
  portadaGeneral();
});

export async function cargarVideojuegos() {
  try {
    datos = await obtenerVideojuegos();
    logrosLeidos = {};
    pintar();
    if (datos.aviso) avisar(datos.aviso, 20);
    return true;
  } catch (error) {
    avisar(`No se pudieron leer los videojuegos: ${error.message}`);
    return false;
  }
}
