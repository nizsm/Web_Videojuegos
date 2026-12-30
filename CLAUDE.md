# Web de videojuegos para las amigas de Isi

Versión independiente de la sección Videojuegos de App_MiSemana, solo para Windows (decisión de Isi, 30/12/2026). **El original es la sección de la app**: los cambios de la pantalla y de la lectura de Steam se hacen allí y se traen con `node herramientas/traer-de-la-app.js`. Responder en español, explicando para alguien que estudia DAW. Código sencillo, sin dependencias.

- **Muestra la clasificación que cada persona haya hecho en su Steam** (Isi, 30/12): sus colecciones, se llamen como se llamen. Solo hay que decir una vez qué es cada una (jugando, pendiente, completado o logros que faltan); se guarda en `web/data/videojuegos-colecciones.json`. No se clasifica juego por juego. Pantalla «paso a paso» (diseño 3, elegido por Isi).
- No se tocan aquí (vienen de la app): `web/videojuegos.js`, `web/datos.js`, `web/publico/videojuegos.js`, `videojuegos.css`, `elegir-imagen.js` y el trozo marcado de `index.html`. Propio de esta web: `servidor.js`, `api.js`, `estilos.css`, `actualizar.js`.
- El repositorio será **público**: ni los juegos de Isi, ni sus horas o duraciones, ni su clave de SteamGridDB. Sin clave no se buscan portadas: se pega un enlace.
- De Steam solo se lee. `web/data/` es de cada usuaria: no se toca nunca ni va a Git.
- Pruebas: en una copia y con un Steam inventado, `STEAM_CARPETA=… PUERTO=… node servidor.js --web --sin-navegador`. No pulsar «▶ Jugar» (abre Steam).
- Sin publicar todavía. No crear el repositorio ni publicar sin el sí de Isi. Falta `publicar.js` (el de Web_Comics sirve de modelo).
- Instalador: `web/Instalar.cmd` abre `instalar.ps1`. Copia la web en `%USERPROFILE%\Web_Videojuegos` (o donde ya estuviera, según el icono del escritorio) y no toca `data/`. Si se añade un archivo a `web/`, apuntarlo en su lista. Los `.cmd` van en CRLF y ASCII; el `.ps1`, en UTF-8 con BOM. Para probarlo sin tocar el escritorio de Isi: `-Carpeta`, `-Escritorio`, `-Steam` y `-SinAbrir`.
