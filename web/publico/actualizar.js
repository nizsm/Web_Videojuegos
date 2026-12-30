// La versión de la web: abajo del todo, el número; arriba, un aviso si hay una nueva o si se acaba de actualizar.
// Las versiones nuevas las busca servidor.js en GitHub.

(async () => {
  const CLAVE_VISTA = 'videojuegos-version-vista';
  const caja = document.getElementById('actualizar');

  // El aviso: título, lista de novedades y un botón
  function avisar(titulo, novedades, textoBoton, alPulsar) {
    const textos = document.createElement('div');
    const negrita = document.createElement('b');
    negrita.textContent = titulo;
    const lista = document.createElement('ul');
    lista.append(...novedades.map(texto => Object.assign(document.createElement('li'), { textContent: texto })));
    const boton = Object.assign(document.createElement('button'), { type: 'button', textContent: textoBoton });
    boton.addEventListener('click', () => alPulsar(boton, negrita));
    textos.append(negrita, lista);
    caja.replaceChildren(textos, boton);
    caja.hidden = false;
  }

  const leer = () => fetch('/api/version').then(r => r.json());

  async function actualizar(boton, titulo) {
    boton.disabled = true;
    boton.textContent = 'Actualizando…';
    try {
      const respuesta = await fetch('/api/actualizar', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error);
      // La web se está reiniciando: se espera a que vuelva y se recarga
      for (let intento = 0; intento < 20; intento++) {
        await new Promise(seguir => setTimeout(seguir, 1000));
        const ahora = await leer().catch(() => null);
        if (ahora?.version === datos.version) return location.reload();
        if (ahora && intento > 3) throw new Error('la versión nueva no funciona y se ha recuperado la anterior');
      }
      throw new Error('no ha vuelto a abrirse. Ciérrala y ábrela con el icono «Videojuegos»');
    } catch (error) {
      titulo.textContent = `No se pudo actualizar: ${error.message}`;
      boton.disabled = false;
      boton.textContent = 'Probar otra vez';
    }
  }

  try {
    const { version, novedades, nueva } = await leer();
    document.getElementById('version').textContent = `Versión ${version}`;
    const vista = localStorage.getItem(CLAVE_VISTA);
    if (nueva) avisar(`Hay una versión nueva: ${nueva.version}`, nueva.novedades, 'Actualizar', actualizar);
    else if (vista && vista !== version) {
      avisar(`Actualizada a la versión ${version}`, novedades, 'Entendido', () => {
        localStorage.setItem(CLAVE_VISTA, version);
        caja.hidden = true;
      });
    }
    if (!vista) localStorage.setItem(CLAVE_VISTA, version);
  } catch { /* sin versión no pasa nada: la web funciona igual */ }
})();
