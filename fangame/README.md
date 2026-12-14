# Fangame "Rinshan" — base del video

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
