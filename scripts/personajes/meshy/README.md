# Personajes con Meshy

Cómo se hacen los modelos de `public/models/personajes/v2/`: diseño con
ChatGPT, modelo, esqueleto y animaciones con Meshy (plan Pro), y
`importar.py` para dejarlos listos para el juego. Por ahora solo Ryuji, de
prueba (issue #127).

## 1. La hoja de diseño (ChatGPT)

Una hoja de frente, perfil y espalda del personaje, de pie, en pose A (los
brazos un poco abiertos), con el estilo del juego: low-poly, colores planos,
algo de PS1. Sirve tomar de base el retrato actual
(`public/img/personajes/<id>.png`) para que siga siendo el mismo.

## 2. El modelo (Meshy, en la web)

**Image to 3D** con **Smart Topology**, que acepta **una sola imagen** (la
vista de frente). Subir las tres vistas de una solo se puede en High Detail,
que da mallas mucho más pesadas. Para Ryuji: low-poly, unas 3500 caras, con
textura.

Exportar en **FBX** (la web no ofrece glb para este modo) con la textura en
PNG. Ese FBX trae la malla y la textura, pero no el esqueleto.

## 3. El esqueleto y las animaciones (API de Meshy)

La clave de la API está guardada como secreto de red del entorno de Claude
para `api.meshy.ai` (el proxy la agrega sola; nunca va en el repositorio ni
en el chat). Los archivos que devuelve Meshy se bajan de `assets.meshy.ai`,
que también tiene que estar permitido. Los enlaces vencen a los 3 días.

1. **FBX → glb.** `npx fbx2gltf` con la textura al lado; la textura se pasa a
   JPEG de 2048 px (calidad 90) para que el pedido no sea enorme.
2. **Esqueleto** (5 créditos):
   `POST https://api.meshy.ai/openapi/v1/rigging` con
   `{"model_url": "data:application/octet-stream;base64,…", "height_meters": 1.85}`
   (la altura del personaje), y después `GET /openapi/v1/rigging/<id>` hasta
   que diga `SUCCEEDED`. Da un esqueleto de 24 huesos, tipo Mixamo.
3. **Animaciones** (unos 3 créditos cada una, hasta 10 por pedido):
   `POST /openapi/v1/animations` con
   `{"rig_task_id": "<id del esqueleto>", "action_ids": [...]}`, y después
   `GET /openapi/v1/animations/<id>`. El resultado (`animation_glb_url`) es un
   solo `.glb` con la malla, el esqueleto y una animación por acción. La
   lista de acciones (805) está en `GET /openapi/v1/animations/library`.
4. Guardar ese `.glb` como `scripts/personajes/meshy/crudos/<id>.glb`.

`crudos/` no se sube al repositorio (`.gitignore`): pesa varios MB y Meshy
lo puede volver a dar. Conviene guardar una copia aparte (por ejemplo en
Drive), porque los enlaces de Meshy vencen.

Las de Ryuji (23 créditos en total, con el esqueleto). Además, con el
esqueleto Meshy da gratis caminar y correr (`basic_animations` del
resultado): la de correr se guarda como `crudos/ryuji_correr.glb` y el script
la suma (`extra` en `CHARACTERS`).

| Acción de Meshy | Número | En el juego |
| --- | --- | --- |
| Chair Sit Idle Male | 33 | `sentado` |
| Confident Strut | 107 | `caminar` |
| Seated Fist Pump | 304 | `ganar` |
| Sit Finger Wag No | 355 | `burla` |
| Sit Hands on Head Lean Back | 356 | `perder` |
| Scheming Hand Rub | 318 | `frotarse` |
| (correr, con el esqueleto) | | `correr` |

Para la mesa sirven las que están hechas **sentado** (`Sit…`, `Seated…`):
el juego las pone de la cintura para arriba, y una de pie, sentado, deja las
manos bajo la mesa (por eso `frotarse` solo se ve en el panel).
## 4. Al juego: `importar.py`

```
python3 scripts/personajes/importar.py ryuji
```

Necesita numpy y Pillow (con WebP). Lee `crudos/ryuji.glb` y escribe
`public/models/personajes/v2/ryuji.glb`:

- **Esqueleto** con nuestros nombres (`hips`, `spine`, `head`, `armL`,
  `foreL`, `handL`…, más `spine1`, `chest`, `neck`, `shoulderL/R` y
  `toeL/R`; `spine` es el hueso bajo de la espalda, donde se doblan los de la
  mesa), en metros, cada hueso sin girar en reposo, como los modelos de
  `build.py`; las animaciones se pasan a ese esqueleto (el mismo movimiento,
  hueso por hueso). Los huesos que nadie mueve se funden en su padre.
- **Puntas** `headTop`, `handLTip`, `handRTip`, `footLTip`, `footRTip`.
- **Textura** arreglada (manchas que repintar y marcas que dibujar, como la
  cicatriz de Ryuji: `CHARACTERS` en el script), a 1024 px, en WebP.
- **Animaciones** renombradas, con menos claves y guardadas en enteros.
- Falla si el archivo pasa de 600 kB. `npm test` (`test/models.test.js`)
  revisa lo mismo y que estén todos los huesos, las puntas y las animaciones.

Para agregar otro personaje: su entrada en `CHARACTERS` (altura, qué
animación es cuál, arreglos de textura) y en `V2` de `public/js/gallery.js`
para verlo en `/personajes.html`.

## En el juego

Con **Personajes nuevos, de prueba** (Configuración; en el laboratorio,
**Personajes nuevos (Meshy)**) los que tienen modelo nuevo lo usan en la
mesa y en la ciudad: ver
[public/models/personajes/README.md](../../../public/models/personajes/README.md).
Para sumar otro personaje al juego, además de lo de arriba: su id en
`NEW_MODELS` (`public/js/shared/characters.js`).
