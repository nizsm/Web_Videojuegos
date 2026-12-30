# Web de videojuegos

Una web sencilla para ver tu biblioteca de Steam en tu ordenador: qué estás jugando, qué viene después, lo que tienes pendiente y lo que has terminado. Funciona en Windows, solo para quien la usa: lo que apuntas se queda en tu ordenador y en Steam no se cambia nada.

**Aquí solo está el código.** Los juegos salen del Steam de cada persona, según cómo los tenga ordenados en sus colecciones. Los nombres y algunas portadas se piden a la tienda de Steam.

## Instalarla

1. Abre [Instalar_Videojuegos.cmd](instalador/Instalar_Videojuegos.cmd) y pulsa el botón de descargar («Download raw file»).
2. Abre el archivo descargado. Si Windows avisa de que no conoce al autor, es porque no está firmado: «Más información» y «Ejecutar de todas formas».
3. Desde entonces, ábrela con el icono «Videojuegos» del escritorio. Las versiones nuevas te las ofrece ella.

Hace falta tener Steam.

## Qué hay aquí

- `web/`: lo que se instala. `servidor.js` da los datos; `publico/` es la pantalla.
- `instalador/`: el archivo que la instala.
- `herramientas/`: para preparar versiones nuevas.
