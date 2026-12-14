# Fangame "Rinshan" — versión chibi del video

> **Versión chibi.** Esta carpeta es una copia de `fangame/` con el mismo
> video (misma coreografía, tiempos y diálogos), pero con Kaika y Shizuka en
> proporciones SD de unas 2,5 a 3 cabezas, para no tener que animar manos
> detalladas. Lo propio de esta versión está en "Versión chibi", al final.

Proyecto paralelo a riichi-mahjong-aero: un juego de mahjong con poderes y
personajes **originales** que hacen guiño a Saki (no copias: ni nombres, ni
peinados, ni colores, ni uniforme de la serie). Esta carpeta es la base del
primer encargo: un video de 60 s, sin voces, con subtítulos.

**Escena:** aula vieja al atardecer, partida 1 contra 1 con dos asientos vacíos.
Kaika canta tres kan seguidos y gana por rinshan kaihou. Al anotar, Shizuka
descubre que Kaika volvió a quedar en 0 sumando las partidas del día.

- **Kaika Minegishi** (guiño a Saki): pelo negro hasta los hombros con una
  trenza baja, horquilla de flor blanca, ojos ámbar y cárdigan crema.
- **Shizuka Takahara** (guiño a Nodoka): pelo largo plateado, cintillo negro,
  lentes, ojos celestes, blazer azul marino y cree en las probabilidades.

## Archivos

| Archivo | Qué hace |
|---|---|
| `escena/index.html`, `escena/scene.js` | La escena completa en three.js r170 (módulos ES y mapa de importación; `escena/lib` tiene three). Expone `window.cine.frame(t)`, que dibuja el instante `t` de forma determinista. |
| `escena/modelos/` | Modelos GLB de Meshy (con esqueleto y clips), gestos extra y texturas con los ojos cerrados o en sonrisa. |
| `capturar.mjs` | Servidor local + Playwright (Chromium con swiftshader). Comandos: `node capturar.mjs fotos 13 20.5` → `salida/fotos/`; `node capturar.mjs eventos` → `salida/eventos.json`; `node capturar.mjs video 24 0 60` → `salida/cuadros/`. Con `Q="?param=..."` agrega parámetros de URL. |
| `audio.py` | Sonido sintetizado con numpy (ambiente, fichas, kan, piano) desde `salida/eventos.json` → `salida/audio.wav`. |
| `gen_image.py` | Imágenes con la API de OpenAI (gpt-image-2): `python3 gen_image.py out.png 1024x1536 high prompt.txt`. |
| `meshy.py` | Ayudante de la API de Meshy: `post <endpoint> <archivo.json>`, `get <endpoint/id>`, `wait <endpoint> <id>`, `dl <url> <out>`, `balance`. |
| `caritas.mjs`, `gestos.mjs`, `uvprobe.mjs`, `dbg.mjs` | Herramientas de revisión: caras de frente, hojas de contacto de un gesto, sonda de UV (pixel de pantalla → texel) y evaluar JS en la página. |
| `ojos.py` | Pinta los ojos cerrados y en sonrisa sobre la textura, usando la sonda de UV. |
| `arte/` | Prompts y láminas de diseño de los personajes (OpenAI). |
| `meshy/` | IDs de las tareas de Meshy y `library.json` (biblioteca de animaciones). |

**Video:** `node capturar.mjs video 24 0 60`, después `python3 audio.py`, después:

```bash
ffmpeg -framerate 24 -i salida/cuadros/%05d.jpg -i salida/audio.wav -c:v libx264 -crf 19 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest salida/video.mp4
```

Son unos 13 minutos de render en este contenedor.

## Lo aprendido (para no repetir errores)

**Meshy** (por el proxy, con `Bearer proxy-injected`):
- image-to-3d con smart-topology, 20 000 polígonos y pose en A: 15 créditos.
- Esqueleto (`rigging`): 5 créditos. Admite `include_fingers`.
- Animaciones (`animations` con `action_ids`): 3 créditos por acción. Con `motion_task_id` aplica un movimiento creado desde texto.
- text-to-motion: prime 10 créditos, swift 3.
- El esqueleto tiene 24 huesos sin dedos: Hips, Spine02/01/Spine, neck, Head, headfront, Shoulder/Arm/ForeArm/Hand y piernas.

**Sentado:**
- El clip `Chair_Sit_Idle_F` se inclina hacia adelante entre los 5 y 10 s. Solo se usa el tramo de 0 a 4,4 s, ida y vuelta.
- Las caderas se colocan sobre el asiento midiéndolas con el clip puesto.

**Brazos:**
- IK analítica de dos huesos con vector polar (codo abajo, afuera y atrás), más giro de la mano para que la palma quede hacia abajo.
- Las manos de Meshy sin dedos son el punto más débil del video.

**Gestos:**
- Se mezclan sobre el idle por peso, solo los huesos del torso para arriba. La IK de los brazos se reduce por (1 − peso).
- A algunos clips creados desde texto hay que quitarles columna y cuello (por ejemplo, "rascarse la cabeza" traía una reverencia).

**Sombreado de personajes** (referencias: Persona 5 y Persona 3 Reload en CGWORLD, Guilty Gear Xrd):
- Los personajes no reciben la luz ni las sombras de la sala.
- Usan un matcap redibujado en cada cuadro desde la dirección del sol vista por la cámara: un tono iluminado, un tono de sombra lavanda con borde duro y una luz de borde cálida.

**Contorno:**
- Casco invertido propio con grosor por vértice.
- En la piel del frente de la cara se apaga, porque si no los pliegues de boca y nariz se dibujan como líneas.

**Mentón:** Meshy hace mandíbulas en V largas. `softenJaw()` las ensancha y acorta al cargar.

**Ojos:** parpadeo cambiando la textura (abierta / cerrada / sonrisa) en momentos fijos del tiempo.

**Cámara:** los planos están en `SHOTS`. Hay que revisar cuadros sueltos antes de renderizar todo.

## Versión chibi

**Diseño** (`arte/*_chibi*`): con `edit_image.py`, que usa la lámina original
como referencia (endpoint de edición de gpt-image-2), para que el chibi sea el
mismo personaje. En las láminas, Kaika tiene las manos tapadas por las mangas
(moe-sode) y Shizuka tiene mitones.

**Ojo: Meshy les hizo manos con cinco dedos igual** (el pose en A del modelo
3D las "completa"). Por eso `mittenHands()` en `scene.js` las convierte en
mitones al cargar:
- Los vértices de la mano que quedan más allá de la muñeca se proyectan sobre
  un elipsoide ajustado a la mano, con los dedos fundidos.
- En el shader se pintan de un solo color plano (`aMitten`, `aMittenCol`):
  - **Kaika:** el color de la lana del antebrazo, con la mano achicada hacia
    la manga. Se lee como el puño del cárdigan.
  - **Shizuka:** piel, como un mitón liso.
- El contorno se mete hacia adentro en esa zona, porque los triángulos de los
  dedos aplastados dejaban manchas.
- `?mitten=off` lo apaga. `node manos.mjs <t> x` y
  `python3 manos_hoja.py out.jpg` sacan primeros planos de las cuatro manos.

**Pelo pegado a los brazos.** El esqueleto automático de Meshy le dio a los
huesos del brazo mucho pelo que cuelga junto a los brazos en la pose en A.
Al levantarlos, el pelo se estiraba sobre las mangas. `fixArmWeights()` pasa
esa influencia a la columna (`Spine`) según dos criterios:
- Vértices a más de 7,5 cm del brazo: siempre.
- Entre 3,5 y 4 cm y los 7,5 cm (`ARM_R`): solo si la textura es pelo.

No se puede separar más cerca del brazo: pelo y manga son una sola malla
soldada, y aparecen triángulos estirados entre el hombro y el brazo. Quedan
algunos hilos finos al subir los brazos. `?armfix=off` lo apaga.

Revisarlo siempre en primer plano: en los cuadros a 1280 px los dedos se ven
poco y es fácil pasarlos por alto.

**Meshy** (`meshy/chibi/`):
- image-to-3d con `ai_model: latest`, remallado a 20 000 triángulos y pose en
  A: **30 créditos** cada uno, no 15.
- Esqueleto con `height_meters: 1.05`: la cabeza grande no confundió al
  esqueleto automático, y Head y Hips quedaron en su lugar.
- Animaciones: `Chair_Sit_Idle_F`, `Sitting_Answering_Questions`,
  `Sitting_Clap`, `Sit_on_Chair_Arms_Crossed` y
  `Sit_Hands_on_Head_Lean_Back` (3 créditos cada una). "Rascarse" y "lentes"
  vienen de los mismos text-to-motion de la versión normal, aplicados con
  `motion_task_id` (3 créditos cada uno).
- Total: 2 × 30 + 2 × 5 + 9 acciones × 3 = 97 créditos.
- Los `.glb` crudos y los viejos quedan fuera del repo (`meshy/*.glb`,
  `meshy/viejos/`).

**Escena** (`escena/scene.js`, constantes arriba del todo, con parámetros de
URL para probar):
- `CHIBI_SCALE` (`?cs=`, 1,35): el modelo mide 1,05 m y se dibuja a ~1,42 m.
- `SEAT_UP` (`?seat=`, 0,5): las dos sillas usadas son más altas y tienen un
  cojín (`CUSHION`), para que el torso corto quede sobre la mesa.
- `SEAT_Z` (`?sz=`, 0,6): las sillas van más cerca de la mesa, porque los
  brazos son cortos.
- **Planos:** casi todos los cerrados se movieron. La cabeza mide ~0,45 m y
  la cámara quedaba dentro de alguna cabeza.
- **Gestos:** el aplauso y las manos a la cabeza ahora son clips del mismo
  modelo (sin archivos aparte). Subirse los lentes es IK de la mano derecha al
  puente de los lentes, porque el clip no llega a la cara con brazos tan
  cortos (`?gy=`, `?gf=`, `?groll=`, `?gflex=`).
- **Libreta:** la mano-mitón tapaba el "0", así que escribe desde más lejos
  (`WRITE_OFF`) con un lápiz más largo.
- **Mentón:** `softenJaw()` queda apagado (`?jaw=on` lo prende): las caras
  chibi no lo necesitan.

**Ojos:**
- `FY=0.15 DIST=0.85 FOV=22 node uvprobe.mjs`, después `python3 ojos.py`
  (necesita scipy).
- A Shizuka se le hace además una limpieza en el espacio de la textura,
  alrededor de cada iris (`texclean`), porque el marco de los lentes tapa
  parte del ojo en la sonda.

**Herramientas nuevas:**
- `ver.mjs <glb> <out.png> [clip] [t] [bones]`: vistas de frente, 3/4 y
  perfil de un modelo, con el esqueleto si se pide.
- `hoja.py out.jpg t1 t2 …`: hoja de contacto de `salida/fotos/`.

## Fichas: aura, llamadas y tsumo

Reglas de esta versión (`choreograph()` en `escena/scene.js`):

- **Muro → aura, sin manos.** Robar, robar la ficha de reposición y dar
  vuelta el indicador de dora se hacen solos: la ficha sube, se queda un
  instante en el aire mientras gira, planea y se asienta (`glide()`). Va
  envuelta en el aura del personaje (`aura()`): **azul para Kaika, rosada para
  Shizuka**, con brillo, estela y un destello en el muro. Shizuka roba al
  principio (9,0 s) para que se vea la rosada.
- **Llamadas y ordenar → manos.**
  - **Kan cerrado (`ankan()`):** las tres fichas de la mano salen y se
    muestran boca arriba delante de la mano. La cuarta se junta con ellas.
    Tras una pausa, la mano empuja la fila a la derecha y al borde de la
    mesa, y las dos de las puntas se dan vuelta.
  - **Kakan:** la 5p roja se muestra delante del pon y la mano la desliza a
    su lugar.
  - Los descartes y el ordenar la mano también se hacen con la mano.
- **Tsumo (`SLAM_T` = 29,8 s):**
  - La mano levanta la ficha, la sube un poco más y la golpea boca arriba.
    La caída acelera (claves con `ease: 'in'`).
  - La ficha rebota dos veces y las fichas vecinas saltan.
  - Sobre el paño salen tres anillos (uno azul) y una ráfaga de viento con
    un destello (`updateFX()`), la cámara tiembla y suena un golpe con viento
    (`slam` en `audio.py`).
- **Pendiente para el ron** (no está en este video): la cámara sobre la mano
  y las fichas cayendo de a una, en fila, para presentar la mano ganadora.
  Con `key()` y `glide()` se arma igual que el tsumo.
