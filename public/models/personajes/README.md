# Personajes

Los siete personajes que se sientan a la mesa (`public/js/shared/characters.js`
tiene la lista; el jugador elige el suyo en el lobby).

| Archivo | Quién es | De dónde sale |
| --- | --- | --- |
| `genzo.glb` | El viejo de camisa gris, con cigarro | Modelo fuente `viejo_retro.glb`, tal cual |
| `ryuji.glb` | Terno blanco y corbata a rayas | Modelo fuente `terno_blanco_retro.glb`, tal cual |
| `shiro.glb` | Pelo blanco, camisa celeste abierta | Modelo fuente `pelo_blanco_retro.glb`, con brazos nuevos (el original tiene las manos en los bolsillos) |
| `kaito.glb` | Camisa verde abierta, polera negra, jeans | Shiro recoloreado, pelo negro con mechones más largos atrás |
| `tatsuo.glb` | Señor de traje negro, camisa roja, detalles dorados | El traje de Ryuji recoloreado y la cabeza de Genzo, sin cigarro y con pelo cano peinado hacia atrás |
| `momo.glb` | Estudiante de uniforme marinero, pelo rosado | Cabeza, cuello y piernas de Shiro; torso, falda, pelo y texturas del uniforme hechos por el script |
| `michihime.glb` | Chica gato vestida de miko festiva | Cabeza, cuello y piernas de Shiro y brazos de Genzo; kimono, obi, lazo, hakama, okobo, pelo, orejas y cascabeles hechos por el script. Va sobre plataformas de 5 cm (las okobo) |

## Cómo se arman

Los tres modelos fuente (`scripts/personajes/fuentes/`) son del proyecto:
figuras low-poly de pie, de unas 900 a 1150 caras, hechas de **piezas sueltas**
(cabeza, torso, cada tramo de brazo y pierna, mechones de pelo…) con un atlas
de 256×256 en baldosas de 64 px. No traen esqueleto ni animaciones.

`python3 scripts/personajes/build.py` (necesita numpy y Pillow) los lee y
escribe los `.glb` de esta carpeta:

- **Esqueleto.** Cada pieza se cuelga entera de una articulación (cadera,
  columna, cabeza y, por lado, brazo, antebrazo, mano, muslo, pierna y pie):
  piel rígida, como en una PS1. El script decide a qué articulación va cada
  pieza por dónde está (los cortes de cada modelo están en `CUTS`) y lee de
  las mismas piezas dónde queda cada articulación.
- **Variantes.** Los personajes nuevos se arman pieza por pieza: se quitan o
  se toman piezas de otro modelo, se agregan formas simples (tubos y cajas
  para el pelo, el torso o la falda) y se repintan las baldosas del atlas
  conservando su sombreado. Los que mezclan dos modelos llevan un atlas de
  512×256 (dos páginas).
- `--huesos` escribe además `*_huesos.glb`, con un color por articulación,
  para revisar el reparto de piezas (no se suben al repositorio).

Para verlos todos juntos, en 3D y desde cualquier ángulo: `/personajes.html`
(ver "Panel de personajes" en el README principal).

Los modelos quedan de pie, en reposo. Sentarlos y moverlos es trabajo del
juego (`public/js/three3d/characters.js`), que calcula todo por código.

`node scripts/personajes/retratos.mjs` (Playwright) dibuja los retratos del
selector del lobby en `public/img/personajes/`.

## Los nuevos, hechos con Meshy (`v2/`)

`v2/` tiene las versiones nuevas de los personajes, hechas con ChatGPT (la
hoja de diseño) y Meshy (el modelo, el esqueleto y las animaciones). Por
ahora solo Ryuji, de prueba (issue #127). Se ven en `/personajes.html`, al
lado del actual, y en el juego con **Personajes nuevos, de prueba** (en
Configuración): `public/js/models.js` decide qué archivo carga cada uno, y la
lista de los que tienen modelo nuevo es `NEW_MODELS` en
`public/js/shared/characters.js`.

La mesa (`characters.js`) y la ciudad (`city/actors.js`) los mueven con el
mismo código que a los demás: los huesos de más (`spine1`, `chest`, `neck`,
los hombros, la punta de los pies) siguen a su padre sin girar, y la pose A
del reposo no importa en la mesa (cada hueso se apunta hacia donde va) y en
la ciudad se corrige antes de cada pose (brazos y piernas bajados). Sus
animaciones se usan así: en la mesa, `ganar`, `perder` y `burla` como
reacciones, solo de la cintura para arriba; en la ciudad, `correr` al
caminar (o `caminar`, si no hay), a la velocidad del jugador.

| | Los de la mesa | Los de `v2/` |
| --- | --- | --- |
| Caras | 900 a 1150 | unas 3500 |
| Piel | rígida, 15 articulaciones | suave (hasta 4 huesos por vértice), 22 huesos |
| Textura | 256 px, baldosas | 1024 px, WebP |
| Animaciones | las calcula el juego | las calcula el juego, y además vienen en el archivo (sentado, caminar, ganar, burla, perder, frotarse, correr) |
| Peso | 100 a 170 kB | unos 500 kB (tope 600) |

Los escribe `scripts/personajes/importar.py`; el proceso entero está en
[scripts/personajes/meshy/README.md](../../../../scripts/personajes/meshy/README.md).
