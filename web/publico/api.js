// Las peticiones a servidor.js. Las usan videojuegos.js y elegir-imagen.js, que vienen de la app: allí hay otro api.js con estas mismas funciones.

async function peticion(ruta, metodo = 'GET', cuerpo) {
  const opciones = metodo === 'GET' ? {} : { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) };
  const respuesta = await fetch(ruta, opciones)
    .catch(() => { throw new Error('la web está cerrada. Ábrela otra vez con el icono «Videojuegos»'); });
  const datos = await respuesta.json();
  if (!respuesta.ok) throw new Error(datos.error);
  return datos;
}

// Todos los cambios devuelven la lista entera
export const obtenerVideojuegos = () => peticion('/api/videojuegos');
export const obtenerLogros = id => peticion(`/api/videojuegos/${id}/logros`);
export const cambiarVideojuego = (id, cambios) => peticion(`/api/videojuegos/${id}`, 'PUT', cambios);
export const ordenarProximos = ids => peticion('/api/videojuegos/proximos', 'PUT', { ids });
export const buscarVideojuego = texto => peticion(`/api/videojuegos/buscar?${new URLSearchParams({ texto })}`);
export const anadirVideojuego = juego => peticion('/api/videojuegos', 'POST', juego);
export const quitarVideojuego = id => peticion(`/api/videojuegos/${id}`, 'DELETE');

// Tus colecciones de Steam y qué es cada una
export const obtenerColecciones = () => peticion('/api/colecciones');
export const guardarColecciones = elegidas => peticion('/api/colecciones', 'PUT', { elegidas });

// Tu lista de HowLongToBeat: primero se compara y luego, si quieres, se guarda
export const compararLista = texto => peticion('/api/hltb', 'POST', { texto });
export const importarLista = decisiones => peticion('/api/hltb', 'PUT', { decisiones });

// Aquí las portadas no se buscan (SteamGridDB pide una clave a cada persona): se pega un enlace
export const buscarImagenes = async () => ({ opciones: [], aviso: 'Busca en internet la imagen que te guste, copia su dirección y pégala aquí debajo.' });
