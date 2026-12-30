// Leer y guardar los archivos de data/ sin riesgo de perder nada (29/12). Lo usan todas las secciones.
//
// - Guardar: primero se escribe todo en un archivo temporal y, cuando ya está entero en el disco, se le cambia el
//   nombre por el bueno. Si se va la luz a mitad, el bueno sigue como estaba (nunca queda a medias).
// - Leer: solo se empieza de cero si el archivo NO EXISTE. Si existe pero está dañado, da error. Así no se toma por
//   vacío, y lo siguiente que marques no borra lo que tenías.
//
// Las copias diarias en otro disco las hace copias.js.

const fs = require('fs');
const path = require('path');

const CARPETA = path.join(__dirname, 'data');

// El archivo existe, pero no se puede leer: server.js lo explica en la página
class ErrorArchivoDanado extends Error {}

// Devuelve lo que hay en el archivo. Si no existe, "siNoExiste" (o un error, si no se indica)
function leerDatos(archivo, siNoExiste) {
  let texto;
  try {
    texto = fs.readFileSync(archivo, 'utf8');
  } catch (error) {
    // ENOENT = «no existe». Cualquier otro fallo (sin permiso, disco…) no significa que esté vacío
    if (error.code === 'ENOENT' && siNoExiste !== undefined) return siNoExiste;
    throw error;
  }
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErrorArchivoDanado(`El archivo ${path.basename(archivo)} está dañado. No se ha guardado nada encima.`);
  }
}

const esperar = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Guarda lo que has apuntado. Si lo que hay está dañado, no lo toca
function guardarDatos(archivo, datos) {
  leerDatos(archivo, null); // da error si está dañado
  escribir(archivo, JSON.stringify(datos, null, 2) + '\n');
}

// Guarda algo que se puede volver a sacar de internet o de Notion (portadas, catálogo…). Va todo seguido, sin
// espacios, y si lo que hay está dañado, se sustituye sin más
function guardarCache(archivo, datos) {
  escribir(archivo, JSON.stringify(datos) + '\n');
}

function escribir(archivo, texto) {
  const temporal = archivo + '.tmp';
  const fd = fs.openSync(temporal, 'w');
  try {
    fs.writeFileSync(fd, texto);
    fs.fsyncSync(fd); // que esté en el disco de verdad, no solo en la memoria de Windows
  } finally {
    fs.closeSync(fd);
  }
  // En Windows, el antivirus puede tener el archivo cogido un instante: se intenta unas cuantas veces
  for (let intento = 1; ; intento++) {
    try {
      fs.renameSync(temporal, archivo);
      return;
    } catch (error) {
      if (intento === 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      esperar(20);
    }
  }
}

// ¿Se puede leer este archivo .json?
function estaBien(archivo) {
  try {
    JSON.parse(fs.readFileSync(archivo, 'utf8'));
    return true;
  } catch {
    return false;
  }
}

module.exports = { CARPETA, leerDatos, guardarDatos, guardarCache, estaBien, ErrorArchivoDanado };
