// La pantalla y la lectura de Steam de esta web son las de la sección Videojuegos de App_MiSemana: allí se hacen los cambios y aquí se copian.
//   node herramientas/traer-de-la-app.js              → copia lo que haya cambiado
//   node herramientas/traer-de-la-app.js --comprobar  → solo dice si falta algo por copiar
// Se copian enteros videojuegos.js, partidas.js y datos.js (servidor), videojuegos.js y elegir-imagen.js (pantalla); y a trozos, los
// estilos de Videojuegos y, de index.html, su sección y sus tres ventanas. Lo demás es propio de esta web.
// Si la app está en otra carpeta, se indica con la variable APP_MISEMANA.

const fs = require('fs');
const os = require('os');
const path = require('path');

const APP = process.env.APP_MISEMANA || path.join(os.homedir(), 'Documents', 'Claude', 'App_MiSemana');
const WEB = path.join(__dirname, '..', 'web');
const leer = (...sitio) => fs.readFileSync(path.join(...sitio), 'utf8').replace(/\r\n/g, '\n');
const pagina = leer(APP, 'public', 'index.html');

function trozo(texto, patron, que) {
  const [encontrado] = texto.match(patron) || [];
  if (!encontrado) throw new Error(`No encuentro ${que} en la app`);
  return encontrado.trimEnd();
}

const seccion = trozo(pagina, /[ ]*<section class="vista" id="vista-videojuegos"[\s\S]*?<\/section>/, 'la sección Videojuegos')
  .replace('id="vista-videojuegos" hidden', 'id="vista-videojuegos"').replace(/^ {4}/gm, ''); // en la app empieza oculta y va más adentro
const ventanas = ['dialogo-videojuego', 'dialogo-videojuego-nuevo', 'dialogo-imagen']
  .map(id => trozo(pagina, new RegExp(`<dialog id="${id}"[\\s\\S]*?</dialog>`), `la ventana ${id}`));
// Desde el título de Videojuegos hasta el de la sección siguiente (o el final)
const estilos = trozo(leer(APP, 'public', 'css', 'estilos.css'), /\/\* -+ Videojuegos \([\s\S]*?(?=\n\/\* ----------|$(?![\s\S]))/, 'los estilos de Videojuegos');

const nuevos = {
  'videojuegos.js': leer(APP, 'videojuegos.js'),
  'partidas.js': leer(APP, 'partidas.js'),
  'datos.js': leer(APP, 'datos.js'),
  'publico/videojuegos.js': leer(APP, 'public', 'js', 'videojuegos.js'),
  'publico/elegir-imagen.js': leer(APP, 'public', 'js', 'elegir-imagen.js'),
  'publico/videojuegos.css': estilos + '\n',
  'publico/index.html': leer(WEB, 'publico', 'index.html')
    .replace(/(<!-- De la app: no se cambia aquí -->\n)[\s\S]*?(\n<!-- Fin de lo de la app -->)/, (_, inicio, fin) => inicio + [seccion, ...ventanas].join('\n') + fin),
};
const cambiados = Object.keys(nuevos).filter(nombre => !fs.existsSync(path.join(WEB, nombre)) || leer(WEB, nombre) !== nuevos[nombre]);

if (!cambiados.length) console.log('La web ya está igual que la app.');
else if (process.argv.includes('--comprobar')) {
  console.error(`La app ha cambiado (${cambiados.join(', ')}). Ejecuta «node herramientas/traer-de-la-app.js» y prueba la web antes de publicar.`);
  process.exitCode = 1;
} else {
  cambiados.forEach(nombre => fs.writeFileSync(path.join(WEB, nombre), nuevos[nombre]));
  console.log(`Copiado de la app: ${cambiados.join(', ')}. Falta probar la web.`);
}
