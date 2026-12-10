# Riichi Mahjong

Riichi mahjong para 4 jugadores en el navegador, con reglas tipo **partida
ranked de Tenhou**, jugado en 3D en un salón de mahjong clásico al estilo de
los juegos *Tetsuya*. Las reglas, la pared y el reparto de puntos los maneja el
servidor. Es una prueba de concepto comunitaria y sin fines de lucro.

- Sin build: HTML, CSS y JS (módulos ES) servidos estáticos. El servidor
  tiene dos dependencias, para las IA de los bots:
  [majiang-ai](https://github.com/kobalab/majiang-ai) (MIT) y
  [onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) (MIT).
- Licencia **AGPL-3.0** (ver [Licencia](#licencia)).
- El servidor son **funciones de Vercel** (`api/game.js` para las salas)
  que guardan el estado de cada sala y las partidas jugadas en
  **Upstash Redis**.
- Funciona en cualquier navegador moderno (escritorio y móvil).

## Reglas implementadas

| | |
| --- | --- |
| Duración | Tonpuusen (東風戦). Si nadie llega a 30.000 al final de 東4, se juega 南 a muerte súbita (termina apenas alguien tenga ≥30.000; como máximo hasta 南4). |
| Puntos | 25.000 iniciales, 30.000 de retorno, uma +20/+10/−10/−20 (con [duelo de sangre](#modo-duelo-de-sangre), +30/+10/−10/−30), oka +20 al 1º (con [cartas Saki](#cartas-saki), 30.000 iniciales y sin oka). Los depósitos de riichi que queden en mesa van al 1º. Empates por orden de asiento inicial. |
| Fin anticipado | Bancarrota (<0). Agari-yame / tenpai-yame automático del oya en el último kyoku si va 1º y tiene ≥30.000. |
| Yaku | Todos los estándar más yakuman (kokushi, suuankou, daisangen, shou/daisuushii, tsuuiisou, chinroutou, ryuuiisou, chuuren, suukantsu, tenhou, chiihou). Kuitan permitido. Kazoe yakuman con 13 han. Sin doble yakuman (sí se suman yakuman distintos). Sin kiriage mangan. |
| Dora | Dora, kan-dora (ankan al momento; minkan/kakan tras el descarte), ura-dora con riichi, **3 akadora** (un 5 rojo por palo). |
| Llamadas | Chi, pon, minkan, ankan, kakan; prioridad ron > pon/kan > chi. Kuikae prohibido. Chankan (y kokushi puede robar un ankan). Riichi solo permite ankan si no cambia las esperas. |
| Furiten | Permanente por descarte propio, temporal al dejar pasar la ficha ganadora, y de riichi. Se muestra en pantalla. |
| Empates | Ryuukyoku con pago por tenpai (3.000), nagashi mangan, kyuushu kyuuhai, suufon renda, suucha riichi, suukaikan y sanchahou (triple ron). Un empate abortivo nunca termina la partida, ni en la última mano ni en la extensión: se repite la mano con un honba más. Doble ron permitido. |
| Pao | Daisangen y daisuushii. |
| Tiempo | Configurable por sala: lo elige quien la abre y el anfitrión puede cambiarlo en la sala de espera. **Normal** (por defecto): 5 s por acción + 10 s de reserva por mano; **Rápido**: 3 + 5; **Lento**: 10 + 20; **Sin límite**: sin reloj para los jugadores conectados. Al acabarse: tsumogiri / pasar. Un jugador desconectado juega en automático (1,5 s por acción). Tras riichi el tsumogiri es automático. |

## Cómo se juega

1. En el menú principal (**Elige cómo jugar**) elige el modo, escribe tu
   nombre y un código de sala (por defecto `publica`) y pulsa **Entrar a la
   sala**. Cada sala queda con el modo de quien la abrió; para entrar hay que
   elegir ese mismo modo.
   - **Tiempo por jugada** (Rápido 3 + 5, Normal 5 + 10, Lento 10 + 20 o Sin
     límite; queda guardado en el navegador): vale al abrir una sala o una
     práctica. En la sala de espera todos ven el tiempo y el anfitrión puede
     cambiarlo; por equipos, cambiarlo quita el "listo" de todos.
   - **Muro** (Normal, o **Muro fluido · siempre un yakuman**, un
     experimento: ver [Muro fluido](#muro-fluido-experimento)): se elige igual
     que el tiempo, y el anfitrión puede cambiarlo en la sala de espera.
   - **Fichas** (Normales, o **Washizu · tres de cada cuatro, de vidrio**:
     ver [Modo Washizu](#modo-washizu)): se elige igual que el muro, y el
     anfitrión puede cambiarlas en la sala de espera.
   - **Sangre** (Sin sangre, **Washizu original · 1000 puntos = 10 cc** o
     **Apuesta de Akagi · 1000 puntos = 100 cc**: ver
     [Modo duelo de sangre](#modo-duelo-de-sangre)): se elige igual que las
     fichas, y el anfitrión puede cambiarla en la sala de espera.
   - **Jugar con personajes** (opcional, en cualquier modo): los jugadores
     se sientan a la mesa en 3D y eliges **tu personaje** (ver
     [Personajes](#personajes)).
   - **Configuración** (abajo, junto a *Reglas del salón*): la misma hoja de
     ajustes que se abre desde el ☰ en partida (ver el punto 3), para dejarlo
     todo listo antes de jugar.
   - **Clásico** (ranked individual, el modo original): la partida empieza
     sola al llegar a 4 jugadores, con asientos al azar.
   - En la sala de espera, el anfitrión (el primero que entró) también puede
     pulsar **Empezar y rellenar con bots**: la partida empieza ya y bots
     ocupan los asientos libres (por equipos, quien no eligió equipo entra al
     que tenga lugar). Los bots juegan como en la práctica.
   - **Por equipos** (2 contra 2): en la sala de espera (máximo 4) eliges
     **Norte** o **Sur** (2 por equipo), marcas **Estoy listo** (cambiar de
     equipo lo quita) y el **anfitrión** (el primero que entró; si se va, el
     siguiente) pulsa **Comenzar** cuando hay 2 + 2 y los 4 están listos. Los
     compañeros se sientan uno al lado del otro (se sortea qué equipo empieza
     de Este y el orden dentro de cada equipo). Ver
     [Juego por equipos](#juego-por-equipos).
   - **Tōzai** (東西戦, Este contra Oeste, 8 jugadores por parejas): en la
     sala de espera (máximo 8) eliges una de las cuatro **parejas** (Este 1,
     Este 2, Oeste 1, Oeste 2; 2 por pareja), marcas **Estoy listo** y el
     anfitrión pulsa **Comenzar** cuando están los 8 listos. Ver
     [Modo Tōzai](#modo-tōzai-este-contra-oeste).
   - **Práctica**: contra bots, sin código de sala. **Bot 1 en práctica**:
     **Rival** (tú contra 3 bots), **De compañero** (por equipos) o **De
     pareja** (Tōzai: Bot 1 es tu relevo y otras tres parejas de bots
     completan la mesa). Ver [Práctica](#práctica-contra-bots).
     En práctica también se elige **Mañas** (Sin mañas, o **Garito**: tú y
     los bots hacen trampas y se acusan; ver
     [Modo garito](#modo-garito-trampas)).
   - **Ciudad**: un pueblito en 3D para caminar hasta el jansou y sentarse
     a jugar contra bots. Ver [Ciudad](#ciudad).
2. Para descartar, un clic levanta la ficha y otro clic sobre ella la
   descarta (un clic en otra ficha levanta esa; fuera de la mano, la baja).
   En **Configuración**, **Descartar con un solo clic** descarta al primer clic.
   **Arrastrar**: una ficha se puede tomar (clic sostenido) y llevar con el
   mouse (sin salir de la pantalla). Soltada dentro de la mano, se encaja
   donde la dejaste; soltada arriba, sobre la mesa, se descarta (si es tu
   turno). Con **Auto ordenar** (la "A" de la barra lateral, encendida por
   defecto) la ficha se acerca a la mano donde la soltaste y luego vuelve a
   su lugar en el orden; apagado, la mano queda como la acomodes (lo que
   robas entra por la derecha). Los botones (Riichi, Tsumo, Ron, Pon,
   Chi, Kan, Pasar) aparecen sobre tu mano cuando aplican.
3. **Menú** (botón ☰ arriba a la izquierda, siempre visible):
   - **Configuración**: la hoja *Configuración · 設定*, la misma que se abre
     desde el menú principal. Todo lo que se cambia ahí queda guardado en el
     navegador:
     - **Descartar con un solo clic**, **Doble clic** (fuera de las fichas de tu
       mano) y **Clic derecho**: estos dos descartan la ficha robada en tu turno
       y pasan cuando te ofrecen chi, pon o kan (no cuando hay ron: ese se
       decide con los botones). Vienen desactivados y quedan guardados en el
       navegador entre partidas.
     - **Cambiar la vista con una tecla**: el mouse deja de cambiar entre la
       vista del jugador y la mesa entera, y lo hace la tecla elegida en
       **Tecla de vista** (clic y luego la tecla; V por defecto). También queda
       guardado.
     - **Ordenar la mano sola** (lo mismo que la A de la barra lateral) y
       **Mostrar la mano del compañero** (por equipos; lo mismo que el clic en
       su aviso).
     - **Cinemática al declarar riichi** (encendida por defecto; nunca con
       "reducir movimiento" del sistema): ver
       [Cinemática de riichi](#cinemática-de-riichi). La misma opción
       enciende la [cinemática del 採血](#cinemática-del-採血-te-quitan-sangre)
       del duelo de sangre.
   - **Reglas del salón** y **Pantalla completa**.
   - **Abandonar partida**: tu asiento sigue en automático (tsumogiri) hasta
     el final y los demás lo ven como "(abandonó)". Puedes volver uniéndote
     otra vez a la misma sala. Contra bots, abandonar termina la partida; si
     todos los humanos abandonan, la sala se libera.
4. **Barra lateral** (al centro del borde izquierdo, como en Mahjong Soul):
   cerrada muestra solo letras, papelitos sobre una tabla oscura que ya
   funcionan con un clic (apagadas quedan en penumbra; activas, a la luz y
   con la letra sellada en rojo); la flecha de su borde derecho la despliega con los
   nombres.
   - **A · Auto ordenar** (arriba, encendida por defecto y recordada en el
     navegador): ver arriba.
   - **R · Auto ron**: declara ron o tsumo apenas se puede.
   - **C · Saltar llamadas**: pasa los chi, pon y kan sobre los descartes de
     los rivales. Tu propio kan, riichi o tsumo no se tocan, y el ron se sigue
     ofreciendo.
   - **D · Auto descarte**: descarta cada ficha que robas (sin R, un tsumo
     posible se deja para que decidas).
   R, C y D se apagan solos al empezar cada mano (así un D olvidado no tira
   la primera ficha de la siguiente); los tres juntos juegan como en riichi.
5. Si recargas la página o se corta la conexión, vuelves a tu asiento (la
   sesión se guarda en el navegador).
6. **Reportar un problema:** el triángulo rojo con un signo de exclamación
   (abajo a la derecha; en partida, sobre el extremo derecho de tu mano; en
   la ciudad, bajo *Salir al menú*) abre una hoja para contar qué pasó. Ver
   [Reportes](#reportes).

## Reportes

El letrero de advertencia, una chapa esmaltada roja colgada de un clavo
(`public/img/report-sign.svg`), está en todas las pantallas: menú, sala de
espera, partida, resultado y ciudad. Al tocarlo se toma un pantallazo y se
abre la hoja **Reportar un problema · 報告**:

- **¿Qué pasó?** (obligatorio, hasta 2000 caracteres).
- **Tu nick** (opcional): viene con el nombre del menú; **Enviar anónimo**
  lo quita.
- **El pantallazo**, con la casilla **Adjuntar el pantallazo** para no
  mandarlo. La partida sigue mientras escribes.

Además del texto, el reporte guarda el estado del juego:

- **Lo que ve el jugador:** la última vista que le mandó el servidor (su
  mano, la mesa, los puntos), las últimas 8 vistas (para repetirlas), las
  últimas 40 jugadas en palabras, la pantalla en que estaba y el texto del
  HUD, las opciones del menú y la configuración, los errores de la consola
  y el navegador, el tamaño de la pantalla y la hora local. Nunca la clave
  del asiento (`mj.token`).
- **Lo que tiene el servidor:** si el jugador está en una sala, el servidor
  agrega su copia completa de la sala (manos de todos, muro, relojes), con
  los tokens reemplazados (`reportante`, `oculto`; los bots quedan como
  `bot-1`…).

**El pantallazo.** Qué se puede capturar desde el navegador:

| | Qué sale | Cuándo |
| --- | --- | --- |
| **Automático** (al tocar el letrero) | La mesa 3D (o la ciudad) tal como estaba, con tu mano. El HTML de encima (placas de los rivales, papel de la ronda, botones, hojas de resultado) **no sale**: se escribe en una franja abajo (sala, mano, depósitos, fichas que quedan, fase y los puntos de cada uno). | Siempre que haya mesa o ciudad en pantalla, en cualquier navegador y en el teléfono. En el menú y la sala de espera no hay nada 3D: no hay pantallazo automático. |
| **Captura exacta de la pestaña** (botón de la hoja) | La pestaña entera, tal como se ve, HTML incluido. | En computadoras: el navegador pide permiso para compartir la pantalla y se toma una sola imagen (Chrome y Edge ofrecen esta pestaña; Firefox y Safari piden elegirla). En teléfonos no existe. |

La imagen se manda en JPEG, de hasta 1280 px de ancho y unos 1,5 MB.
Una copia exacta del HTML sin pedir permiso necesitaría una biblioteca que
redibuje la página (tipo html2canvas): pesa, falla con las fuentes y el 3D, y
no se usa.

**Dónde quedan.** En el mismo Redis de las salas: hasta los **200 más
nuevos** (al llegar otro se borra el más viejo), por **90 días**. Cada
navegador puede mandar uno cada 20 segundos.

**Leerlos:** `/reportes.html`, con la clave de la variable `REPORTS_KEY`
(ver [Desplegar en Vercel](#desplegar-en-vercel); sin esa variable nadie
puede leerlos en producción, y en local, con `npm run dev`, no se pide
clave). Lista los reportes (fecha, nick, pantalla, mano y el comienzo del
texto) y muestra cada uno con su pantallazo, las últimas jugadas, los
errores, el texto del HUD y el estado completo, con estos botones:

- **Ver en el laboratorio:** abre `/lab.html?reporte` con las últimas vistas
  que recibió el jugador como una escena más, para mirar en la mesa 3D lo
  que pasó (con la cámara libre).
- **Copiar como issue:** un texto en Markdown listo para un issue de GitHub
  (qué pasó, dónde, las últimas jugadas y los errores).
- **Descargar JSON** y **Borrar**.

## Ciudad

El modo **Ciudad** del menú principal es un barrio chico en 3D, a mediodía,
con el aspecto de un juego de PS2 o PSP y la ambientación del salón: el Japón
de posguerra, con barracas de tablas, callejones de tierra, postes llenos de
cables, yeso roto que deja ver el ladrillo y carteles pintados a mano que
mezclan kanji y español. Es el primer corte del mundo navegable de
[docs/vision-mundo-y-comunidad.md](docs/vision-mundo-y-comunidad.md).

1. Escribe tu nombre, elige **Ciudad** y pulsa **Ir a la ciudad**.
2. **Elige tu personaje** (Shiro, Momo o Kaito) y la **resolución interna**
   (272p, 360p o 540p; más baja, más liviano. Queda guardada en el
   navegador, y `?res=360` en la dirección la fuerza). **Entrar al pueblo**.
   - **Escena de entrada:** al llegar desde el menú, unos 23 segundos de
     cámara con franjas de cine recorren el callejón, bajan la vista hacia
     la tabla 麻雀荘, muestran la mesa del jansou donde falta uno y terminan
     en tu habitación: tu personaje está sentado al borde de la cama, se
     pone de pie y da unos pasos hasta donde empiezas a caminar. Se
     salta con **Saltar**, un clic o Esc, Enter, Espacio o E. Se puede
     apagar en la hoja del personaje (**Ver la escena de entrada**; queda
     guardado en el navegador). Al volver de una partida no se repite.
3. Empiezas en **tu habitación**. La puerta de la derecha da al
   **callejón**; hacia el fondo, junto a la tabla roja 麻雀荘 con la flecha
   hacia abajo, una escalera baja al **jansou**, que está en un sótano. Las
   puertas se cruzan caminando hacia ellas.
4. En el jansou, acércate al asiento libre de la mesa donde juegan tres
   personas: aparece **Presiona E para sentarte**. Al aceptar empieza una
   partida contra 3 bots en la mesa de siempre, con el tiempo por jugada, el
   muro y el nivel de los bots elegidos en el menú.
5. Al terminar, **Volver al pueblo** te deja en el jansou, donde estabas.
   Abandonar la partida (☰) también.

**El gato.** Un gato negro, casi cúbico, te espera en la habitación y te
sigue a todas partes: cruza las puertas contigo y se sienta a mirarte cuando
te detienes. Cada minuto (el primero, a los 15 segundos de llegar)
maúlla y dice algo en una burbuja: anécdotas de por qué hay que hacer kan
(su tío Kuro, que murió por no hacerlo; la vida, de sus nueve, que perdió
por no decir kan), recordatorios de hacer kan o un simple "kan… digo,
miau". No repite una frase hasta haberlas dicho todas. El miau se hace en el
momento, sin archivos de sonido, y se puede apagar en la hoja del personaje
(**Sonido del gato**; queda guardado en el navegador). Si le haces clic (o
lo tocas), maúlla, da un saltito y te dice su próxima frase, aunque estuviera
diciendo otra; la siguiente por su cuenta llega un minuto después. No hace
falta acertarle justo, porque es chico en la imagen.

En las partidas que empiezan en la ciudad, el gato puede subirse a la mesa:
al terminar el reparto de cada mano hay un 50 % de probabilidad, y aparece
**como mucho una vez por partida**. Salta desde el piso, se sienta en un
rincón del paño que se vea entero (en la vista normal, entre los descartes
y dentro de los muros), te dice que hagas kan o te cuenta otra anécdota y
se baja solo. **Si le haces clic, sale volando** de la mesa.

**Controles:** WASD o las flechas para caminar (el movimiento es relativo a
la cámara), **E** o Enter para interactuar, **Esc** para volver al menú. Con
pantalla táctil o mouse: arrastrar sobre la imagen para caminar y tocar el
aviso para sentarse.

Cómo está hecho (`public/js/city/`, datos en `public/city/map.json`):

- **Sin luces:** la escena no tiene ninguna luz ni sombra en tiempo real.
  Cada superficie muestra su textura por el color de sus vértices, y ese
  color se calcula una sola vez al cargar a partir de las "luces de
  horneado" del mapa: el sol del callejón, con las sombras que proyectan
  las casas, y las ventanas y ampolletas de los interiores, más un
  oscurecimiento en las esquinas, cerca del suelo y alrededor de los muebles.
- **Carteles:** tablas pintadas, todas en una sola textura por zona, con la
  misma luz horneada del muro donde cuelgan. No hay neón; solo las
  ampolletas del jansou llevan un halo aditivo.
- **Personajes:** los mismos modelos de la mesa, teñidos con la luz del
  lugar donde están parados (más oscuros a la sombra), con una mancha oscura
  como sombra.
- **Liviano:** cada zona son unas pocas mallas combinadas (una por textura,
  entre 11 y 19 draw calls y hasta 8.600 triángulos por zona), texturas de
  64 a 128 px dibujadas por código, niebla, e imagen a baja resolución
  estirada a la ventana.
- **Cámaras:** fija en la habitación, en tercera persona en el callejón y
  fija que acompaña un poco al jugador en el jansou.

Todo el arte es provisorio. Cómo agregar zonas o reemplazarlo por modelos
de Blender: [public/city/README.md](public/city/README.md).

## Racha

Además del honba, la mesa lleva una **racha**, que tiene un solo jugador a la
vez:

- **Suma 1** al ganar una mano, en cualquier turno, y al quedar tenpai en un
  empate siendo oya.
- **Se mantiene** al quedar tenpai en un empate sin ser oya, en los empates
  abortivos y en un doble ron (gane quien gane).
- **Se pierde** al quedar noten en un empate y cuando gana otro jugador, que
  empieza la suya en 1.

Desde una racha de 2, el garito desaparece y la mesa queda en otro lugar, con
la luz de ese clima: racha 2, sobre las nubes (**cielo**); racha 3, bajo el
agua (**mar**); racha 4 o más, sobre la lava (**fuego**). Las fichas de quien
va en racha toman el color del clima y laten con un brillo, con una luz sobre
el paño bajo su mano, y junto a su nombre aparece "Racha N". Cuando la racha
se corta, vuelve el garito. La racha no cambia ningún puntaje.

## Muro fluido (experimento)

Un modo alternativo, apagado por defecto, para probar un muro que no se
comporta de forma natural: **Muro fluido · siempre un yakuman**.

- Las manos se reparten al azar, como siempre. Después el juego elige **un
  jugador al azar** y el **yakuman más cercano a su mano** (kokushi, suuankou,
  daisangen, tsuuiisou, shousuushii, daisuushii, chinroutou, ryuuiisou o
  chuuren). Ese yakuman queda fijo toda la mano, aunque el jugador cante.
- Desde ahí, **cada ficha que ese jugador roba lo acerca a su yakuman**. El
  muro vivo cambia el orden de sus fichas en cada robo; no se crean ni se
  quitan fichas, son las mismas 136.
- **Tras un kan también:** la ficha de reposición del muro muerto se cambia
  por una que le falte.
- **Los demás** reciben una ficha que el yakuman necesita solo si sobran
  copias. Por ejemplo, con nueve puertas en camino y faltándole dos 9, de los
  tres 9 que quedan en el muro solo uno puede ir a otro jugador.
- Todos lo saben: junto al nombre de ese jugador aparece **"Muro: (yakuman) ·
  faltan N"**.
- Un bot al que el muro alimenta le sigue la corriente: guarda lo que el
  yakuman necesita, tira el resto, no canta y gana solo por tsumo.
- No es una garantía: otro jugador puede ganar antes con su propia mano.

Es el primer paso del modo flow; sirve solo para experimentar.

## Modo Washizu

Un homenaje al modo de juego con fichas de vidrio, apagado por defecto: se
elige en **Fichas** al abrir la sala o la práctica.

- **Tres de cada cuatro fichas son de vidrio.** De las cuatro copias de cada
  ficha, tres son transparentes y una es opaca. Una ficha de vidrio se ve
  desde cualquier lado: en la mano de un rival se lee su dibujo (por detrás,
  derecho) y solo la copia opaca queda oculta, de reverso como siempre.
  Cuando una ficha tiene cinco rojo, **el cinco rojo es la copia opaca**.
- **La cara sobre el paño.** Delante de cada ficha de vidrio parada en una
  mano, del lado del centro de la mesa, queda acostada sobre el paño una
  copia plana de su cara, nítida y a todo color, con el dibujo apuntando al
  centro (como la dejaría su dueño). Así se leen fácil las fichas de vidrio
  de los rivales. Las opacas no tienen copia, y la copia desaparece mientras
  la ficha se mueve o cae.
- **Tu mano** muestra a simple vista qué fichas ven los demás: las de vidrio
  son claras y frías, con un reflejo; las opacas, de marfil como siempre.
- **Las manos rivales** ponen primero sus fichas de vidrio, en orden, y
  después las opacas: el lugar de una opaca en la fila no dice nada.
- **No hay muro.** La mesa tiene un agujero en el centro: al empezar la mano
  las fichas revueltas caen en él, y el reparto, cada robo y cada reposición
  de kan salen de ahí, así que las fichas que no se robaron nunca se ven.
- **Los indicadores de dora** tienen su espacio entre el agujero y tu
  estanque: un marco de madera donde calzan justo cinco fichas acostadas. Al
  empezar la mano se saca una ficha del agujero y se pone boca arriba en el
  primer lugar; cada kan saca otra al lugar siguiente. Al ganar con riichi,
  los **ura dora también salen del agujero**. Los depósitos de riichi van del
  otro lado del agujero, y los palitos de riichi un poco más afuera que de
  costumbre, para dejar libre el marco.
- **Reglas:** las de siempre. El furiten y las esperas se informan igual.
- El servidor solo envía, de cada rival, sus fichas de vidrio (nunca las
  opacas). Los bots (majiang-ai y Mortal) no usan esa información: juegan
  como en una partida normal.

## Modo duelo de sangre

Un homenaje a la apuesta de sangre del Washizu mahjong, apagado por defecto:
se elige en **Sangre** al abrir la sala o la práctica. Va con cualquier
juego de fichas (normales o de vidrio).

- **La tasa.** **Washizu original**: 1000 puntos = 10 cc. **Apuesta de
  Akagi**: 1000 puntos = 100 cc (20.000 puntos son la dosis letal). Con
  sangre se juega con el **uma del manga**: +30/+10/−10/−30 (oka +20 al 1º,
  como siempre).
- **Quién sangra.** En **Clásico** y en la práctica individual, los cuatro:
  cada uno pierde la sangre de lo que va abajo de los 25.000 iniciales. Te
  hacen ron, pagas tu parte de un tsumo, pagas por noten o un pao: es
  sangre. El palito de riichi también son 10 o 100 cc. **Ganar la devuelve**
  (nunca más de la que te sacaron), y no hay transfusiones.
- **Por equipos**, como en el manga: cada pareja tiene un **duelista** y un
  **apoyo**. Solo los duelistas sangran, y solo por lo que se pagan **entre
  ellos dos**: un ron directo o la parte de un tsumo. Lo que pase con los
  apoyos solo cuenta para los puestos. En la sala de espera se ve quién es
  el duelista de cada equipo (**血 duelista**), y cualquiera puede pulsar
  **Ser el duelista** en su equipo, como Akagi: se lo quita a su compañero y
  los dos pierden el "listo". Si nadie lo pide, es el primero de la pareja
  que entró a la sala (una persona antes que un bot); en la práctica por
  equipos eres tú, y Bot 1 tu apoyo.
- **La moneda.** Si un pago te deja **entre 1500 y 2000 cc** perdidos (los
  dos incluidos), al cerrar la mano tiras una moneda: eliges **cara** o
  **sello**. Si aciertas sigues; si no, te desangras. Se vuelve a tirar cada
  vez que pierdes más sangre dentro de esa zona o vuelves a entrar en ella.
  La moneda la sortea el servidor; si se acaba el tiempo se elige al azar, y
  los bots eligen al azar.
- **La muerte.** Con **más de 2000 cc** perdidos te desangras al cerrar la
  mano. La partida termina ahí y quien murió queda último. El riichi no se
  puede declarar si el palito te llevaría más allá del límite.
- **El ajuste final.** Al terminar, la sangre se ajusta a los resultados con
  uma y oka: los resultados negativos se pagan en sangre (por equipos, la
  diferencia entre los resultados de los dos duelistas, más lo que se
  pagaron durante la partida). Puede llevar a una última moneda. La hoja de
  resultados tiene una columna **Sangre**.
- **Las máquinas de sangre.** Como en el manga, cada duelista tiene al lado
  una máquina de extracción: un depósito de vidrio graduado hasta 2000 cc
  (una marca cada 500, la zona de la moneda en rojo) que se llena con la
  sangre que pierde y se vacía cuando la recupera; al subir se ve el chorro
  que entra. Están en el retrato de cada rival, junto al jugador (jugando
  con personajes, al lado de su placa, hacia el centro, sin tapar su cara
  ni el papel de la ronda); la tuya, al lado del papel de la ronda. En la mesa 3D también hay una al lado de
  cada duelista, con su tubo hasta el brazo (se ven con la mesa completa).
- **Cuando te quitan sangre**, una cinemática: ver
  [Cinemática del 採血](#cinemática-del-採血-te-quitan-sangre).
- **Lo que se ve.** Junto al nombre de cada rival, su sangre desde 500 cc
  (por equipos, quién es el duelista); en el papel de la ronda, tu bolsa de
  sangre. Al bajar:
  - **desde 500 cc** la mesa pierde color y los bordes se oscurecen;
  - **desde 1000 cc** (te quedan menos de 1000) las fichas que ves
    **alucinan**, de a una: el pájaro del 1 de sou sale de la ficha, da una
    vuelta y vuelve; los círculos de los pin giran; el 1 de pin gira y
    parpadea como un ojo; las cañas de los sou se mecen; los man tiemblan;
    el chun gotea sangre; una sombra cruza el haku; los demás honores flotan
    y vuelven; y las fichas de vidrio se empañan;
  - **desde 1500 cc** la mesa late con el corazón, la vista se cierra en
    túnel y a ratos se ve doble, y las alucinaciones son más seguidas;
  - **al desangrarte**, la pantalla se va a rojo y después a negro.

  Nada de eso tapa lo que hay que decidir: la ficha robada y el último
  descarte nunca alucinan, y tu mano queda fuera de los bordes oscuros. Los
  efectos se apagan en **Configuración** (*Duelo de sangre: efectos*), y con
  *movimiento reducido* en el sistema no hay alucinaciones ni latido.

### Cinemática del 採血 (te quitan sangre)

Cuando el pago de una mano (un ron, un tsumo o el noten de un empate) te
quita sangre, al terminar de volar los palitos y antes de la hoja de
resultado la mesa pasa unos 6 segundos a cámara de cine, igual de dramática
que la del riichi: franjas negras, el cartel **採血** con tu retrato, tu
nombre y los cc que pierdes, y la pantalla latiendo con tu corazón.

1. **Tu cara de cerca**, pálida, con la cámara acercándose (tu personaje
   aparece entero solo durante esa escena).
2. **Por el tubo**: la cámara recorre el tubo desde tu brazo hasta tu
   máquina, que late en rojo.
3. **Contrapicado del depósito**: la sangre cae y el nivel sube (el
   depósito espera a esta toma para llenarse).
4. **El nivel**: un zoom rápido a donde se detiene, la imagen tiembla,
   destella en rojo y aparecen en grande los cc perdidos, con cuántos llevas
   (o *zona de la moneda*, o *Te desangraste*).
5. **Quien te la quitó**, mirándote (por equipos, el duelista rival; sin
   personajes, la mesa desde arriba).

Es solo para quien sangra: los demás ven la mano como siempre. El servidor
le da a la hoja de resultado unos 7 segundos más cuando un pago le quita
sangre a un jugador (no a un bot; `BLOOD_CINEMA_SECONDS`). Un clic en la mesa
la salta y se apaga con la misma opción que la del riichi, en
**Configuración**. La escena **Sangre: te la quitan** del laboratorio la
muestra.

## Modo garito (trampas)

Las partidas "crudas" del garito, con las trampas del mahjong de trastienda
(#66). Por ahora **solo en Práctica** (contra bots): se elige en **Mañas ·
Garito** del menú, está apagado por defecto y siempre se juega con el muro y
las fichas normales. Con varias personas haría falta un servidor de tiempo
real: con el polling actual el gesto de una trampa le llegaría tarde a unos
jugadores y a tiempo a otros, y la acusación no sería justa.

**Las mañas.** Cada jugador (los bots también) tiene usos contados por
partida. Se juegan desde la bandeja **Mañas · 手口** del borde derecho, que
muestra cuántos usos te quedan (puntos rojos):

| Maña | Usos | Qué hace | Cuándo |
| --- | --- | --- | --- |
| **Tsumikomi · 積み込み** | 2 | Armas tu tramo del muro y cargas los dados: en el reparto de la mano siguiente te llegan tres copias de un dragón, y el indicador de dora es el dragón anterior, así que el trío también es dora (ドラ爆). | En cualquier momento; vale para la mano siguiente (se ve *para la próxima mano*). |
| **La oruga · キャタピラ** | 3 | Metes una ficha de tu mano por un extremo de tu tramo del muro, la fila avanza y sacas por el otro extremo la ficha que quieres. El selector muestra tu tramo del muro como está en la mesa (lo armaste tú, sabes qué hay): eliges la ficha que sale y la de tu mano que entra. | En tu turno, con la ficha robada, sin riichi. Solo si queda muro vivo en tu tramo. |
| **Tsubame-gaeshi · 燕返し** | 1 | Cambias la mano entera por una fila preparada de tu muro: quedas en tenpai con espera abierta, y la ficha robada es la que sobra (puedes declarar riichi ahí mismo). Nunca te deja ganada. | En tu turno, con la ficha robada, mano cerrada y sin riichi. |

Una maña por turno. El servidor aplica cada maña y mueve las fichas de
verdad entre la mano y el muro.

**Toda maña deja un gesto** en la mesa 3D, que los demás pueden ver si están
atentos:

- **La oruga:** la fila del muro del tramposo avanza un poco y vuelve, como
  una ola de un extremo al otro, y la ficha que sale sube hacia su mano y
  vuelve a bajar. Con personajes, su mano va a buscarla.
- **Tsubame-gaeshi:** toda la fila del muro salta hacia la mano mientras la
  mano se echa atrás, en un parpadeo. Es el gesto más grande.
- **Tsumikomi:** al terminar el reparto, el tramposo empuja y alinea su fila
  del muro (las pilas entran y salen, alternadas) y un dado salta y se da
  vuelta en su sitio.

**"¡Te pillé!"** El botón rojo de la bandeja: eliges a quién acusas.
Cualquiera puede acusar mientras la ventana de una maña de ese jugador está
abierta: 4 descartes tras la oruga o el tsumikomi, 6 tras el tsubame-gaeshi.
Una acusación por jugador y mano.

- **Si aciertas**, es **chombo** para el tramposo: paga un mangan (siendo
  oya, 4.000 a cada uno; si no, 4.000 al oya y 2.000 a los otros dos) y la
  mano se vuelve a jugar con los mismos honba. Los depósitos de riichi se
  quedan en la mesa.
- **Si te equivocas**, pagas 2.000 al acusado y la partida sigue.

Las acusaciones se ven sobre la mesa (**¡Te pillé!**) y un aviso dice quién
acusó a quién y cómo terminó. Tus propias mañas también se avisan; las de
los demás solo se ven por su gesto.

**Los bots** hacen trampas de vez en cuando: cargan los dados entre manos,
usan la oruga cuando una ficha de su tramo los acerca a tenpai y el
tsubame-gaeshi cuando su mano está lejos. Cada bot que no hizo la trampa la
nota o no al momento (tsumikomi 18 %, oruga 20 %, tsubame-gaeshi 35 %), y si
la notó acusa cuando le toca decidir, dentro de la ventana. Con tres rivales
se pilla cerca de la mitad de las trampas (casi tres de cada cuatro
tsubame-gaeshi). Los bots nunca acusan sin haber visto nada.

Las escenas **Garito: la oruga y tsubame-gaeshi** y **Garito: dados
cargados** del laboratorio muestran los gestos.

## Cartas Saki

Las «Cartas Saki para Mahjong» (#137), de Anton00, KlorofinMaster y
DramaTheurgist, con ilustraciones de PilaYamato y traducción al español de
Acertrox y Caballo; basadas en *Saki*, de Ritz Kobayashi. Cada jugador juega
cada mano con la habilidad de un personaje. Se elige en **Cartas** del menú
(práctica o al abrir una sala; en la sala de espera el anfitrión la puede
cambiar). No va en Tōzai, y con cartas siempre se juega con el muro y las
fichas normales y sin mañas.

- **Cartas Saki:** cada jugador recibe 4 cartas distintas para toda la
  partida. Al empezar cada mano, después del reparto, elige una en la hoja
  **Elige tu carta** (con la mano a la vista debajo). Se puede repetir carta
  de una mano a otra.
- **Carrera de 2:** cada mano se reparten 2 cartas nuevas y se juega una;
  todas vuelven al mazo al terminar.
- Se empieza con **30.000 puntos** (retorno 30.000, sin oka).
- La carta queda boca abajo hasta que los cuatro eligieron: entonces se dan
  vuelta todas a la vez y un cartel muestra quién juega con quién. Kasumi
  pide una pinta, Megan un rival y Nelly una opción. Si se acaba el tiempo
  (30 s), se juega la misma carta que en la mano anterior, o la primera.
- Las cartas se ven como las impresas: el marco con el retrato de PilaYamato,
  el nombre y la habilidad en el pergamino de flores (en español, con las
  aclaraciones del salón). En un teléfono de lado se acuestan: el retrato a la
  izquierda y el texto al lado, para que se lea entero sobre la mano. En el
  mazo completo, tocar una carta la muestra tal como fue impresa.

**Durante la mano.** La carta de cada jugador queda **sobre la mesa**, en el
paño a su izquierda (entre su río y el del jugador anterior), mirando a su
dueño: es una copia liviana de la carta impresa. Mientras se elige, la carta
ya elegida espera boca abajo; cuando los cuatro eligieron, se dan vuelta.
**Tocar una carta de la mesa la abre en grande**, en alta resolución, al lado
de la bandeja: el retrato, la habilidad, la aclaración del salón, de quién es
y qué está haciendo ahora; con ‹ › se pasa a la de los demás, y **Ver
impresa** la muestra tal como fue impresa. Queda abierta mientras se juega
(no tapa la mano) hasta cerrarla con ✕. La abren también la bandeja
**Cartas · 札** del borde derecho, el nombre de la carta en la placa de cada
rival y **Tu carta** en la papeleta. La bandeja muestra además el estado de
cada carta: el duelo de Megan, los dora perdidos de Kuro, el boca abajo ya
usado de Nodoka, el turno extra en curso. **Ver todas las cartas** (también en
el menú de la partida y en el lobby) abre el mazo entero. En la
**repetición**, las cartas están sobre la mesa y en el panel, con su texto, y
cada una se abre como fue impresa. Cada habilidad que se dispara se avisa
(turno extra, honba de Teru, tsumogiri castigado por Koromo, apuesta de
Aislinn, cobro de Jun, cambio de Choe, fin del duelo…).

- **Boca abajo:** con Nodoka (una vez por mano), Tomoki (mientras un rival en
  riichi tiene ippatsu) o Mihoko (si tu último descarte es igual al del
  shimocha), el botón **Boca abajo** y luego la ficha. Los demás no la ven,
  nadie puede llamarla ni hacer ron sobre ella y no cuenta para el furiten.
  El turno extra de Shiromi obliga a descartar boca abajo.
- **Turno extra (opcional):** quien gana un turno extra (Aislinn, Tomoe,
  Jun, Shiromi) lo decide con su descarte, mientras los demás deciden si lo
  llaman: **Turno extra** o **Pasar**, como pide el reglamento. Si alguien
  llama, se pierde igual; si se acaba el tiempo, se toma. Los bots siempre lo
  toman; el juego automático solo lo toma con el auto descarte (D) puesto, y
  ni «sin llamadas» (C) ni el paso rápido lo rechazan.
- **Botones nuevos al responder:** **Ron** al descarte anterior (Sumire),
  **Pon al rojo** sobre un dragón rojo de cualquier río (Yuu), **Cambiar** un
  viento por una ficha tuya (Choe) y el chi de Yukiko a cualquiera, que gana
  incluso al ron.
- Las manos que una carta revela (Komaki, los rivales de Mihoko cuando va
  última) se ven abiertas en la mesa.
- En la hoja del resultado se ven los han de cada carta (Seiko, Yuu, Arata,
  Kasumi, Tomoe, Kaori) y lo que cambió el pago (Touka, Teru, Hao, Hiroe,
  Yukiko, el duelo, Komaki, Nelly).

Los bots eligen su carta según su mano y su lugar en la tabla, y aprovechan
las habilidades que les ofrece el servidor (ron al anterior, pon al rojo).
Los descartes boca abajo sí les llegan en su registro mjai.

**Cómo juega este salón lo que las cartas dejan abierto.** Cada carta lo dice
en su nota: el castigo de Koromo siempre mueve 2 fichas; el cambio de Choe se
hace si nadie llama el viento; Kasumi nunca deja a un rival en 0 han; Kirame
muestra como mucho 5 indicadores de dora; los kan abiertos cuentan como pon
para Seiko. **No están en el mazo:** Kataoka Yuuki y Nanpo Kazue (el
reglamento los saca en partidas al Este) y Kanbara Satomi, Oohoshi Awai,
Kajiki Yumi, Shibuya Takami, Onjouji Toki, Atarashi Ako y Kunihiro Hajime
(mueven el muro o los grupos de formas que la mesa todavía no tiene).

## Muro y robos

- El muro son 4 lados de 17 pilas de 2 fichas en molinete. Al empezar cada
  mano se tiran dos dados: la suma elige el muro (contando al oya como 1, en
  sentido antihorario) y cuántas pilas contar desde su extremo derecho para
  el corte. Desde el corte se roba en sentido horario; las 7 pilas al otro
  lado son el muro muerto, con el indicador de dora boca arriba en la tercera
  pila y las fichas de rinshan en la pila junto al corte.
- El servidor solo envía qué huecos están vacíos y de dónde salió el último
  robo, nunca qué ficha hay en cada posición.

## Ambientación: salón Tetsuya

Inspirada en los juegos de *Tetsuya*: habitación oscura, mesa amplia (30
fichas de lado, con bastante paño libre entre los descartes y los muros, como
en esos juegos) con marco de madera sin barnizar, gastada y grisácea (mate,
con vetas y cortado en diagonal en las esquinas, como un marco de cuadro) y tapete verde gastado bajo una sola lámpara cálida
y débil cuya luz se apaga hacia los bordes, con sillas en penumbra, y fichas
de reverso amarillo envejecido. Colores y brillos van más bien apagados,
también el papel de la interfaz. La mesa no tiene placa central: los dados quedan
toda la mano sobre el tapete a la derecha del oya (quien los tiene de su lado
reparte). Junto a ellos, el oya deja un palito de 100 por cada honba
(apuntando al centro, de a cinco por fila). Esos palitos salen de su cajón
sin descontarse de su puntaje: su cajón muestra su puntaje menos los honba
que hay en la mesa, así cada palito está en un solo lugar. Los depósitos de
riichi que nadie ganó en manos anteriores esperan en el centro de la mesa
(palitos de 1000, de a tres por fila) hasta que alguien gane; los riichi de
la mano actual siguen frente a quien los declaró.

La interfaz se diseñó en Claude Design y se pasó al juego con estos
materiales:

- **Papel** viejo para botones, la ficha de la ronda, el menú, las reglas y la
  hoja final; las hojas tienen las esquinas manchadas y algún cerco de té. El
  botón principal de cada caja lleva un borde rojo, como un sello.
- **Tablillas de madera** con nombre, viento y puntos de cada jugador.
- **Pizarras de tiza** en el lobby y la sala de espera (sin nada del estilo
  de menú de PS2): pizarra mal borrada, con restos de cuentas viejas, en un
  marco de madera abollado con clavos y una bandeja con un trozo de tiza.
  Todo lo que hay en ellas está escrito con tiza, y el modo elegido queda
  encerrado en un círculo de tiza; los equipos van en tiza azul y roja.
- **Garito clandestino:** en la pared del lobby, un aviso policial de
  "Prohibido apostar" (賭博禁止) tapado por pagarés con huella dactilar; en
  las reglas de la casa, un sello "Solo socios" (会員制) y "Aquí no se fía";
  en la trastienda (sala de espera), el cartel de "Cerrado" (本日休業) y la
  nota de "Tres golpes y esperas". La lámpara parpadea de vez en cuando. La
  hoja final es el libro de cuentas de la casa, con el vale de quien quedó
  último. Los papeles están arrugados y clavados con chinchetas.
- Letras: **Kaushan Script** (títulos y botones) y **Caveat Brush** (hojas y
  tablillas) con trazo de pincel; los avisos grandes (¡Pon!, ¡Ron!, Mangan…)
  en **Shippori Mincho B1** gruesa con un halo de luz detrás, no un contorno;
  el resto en **Zen Kaku Gothic New**. Todas de Google Fonts.
- Todo el texto está en español; el japonés va solo de acento, chico y al
  lado (ポン bajo "Pon", 満貫 detrás de "Mangan").

Pantallas:

- Fuera de la partida (lobby, sala de espera, hoja final) el salón también
  está de noche: una sola lámpara colgante ilumina la pared, con un cono de
  luz y un poco de humo flotando en él, y todo se apaga hacia las esquinas;
  la pared es papel tapiz desteñido sobre yeso con manchas de humedad, sobre
  un zócalo de tablas oscuras. Son dibujos SVG con textura (`public/img/`).
  Los campos para escribir (tu nombre, la sala) son papeletas de papel donde
  se escribe a mano.
- **Lobby**: título "Salón Mahjong", la caja **Elige cómo jugar** con los
  modos, tu nombre y la sala, y la hoja **Reglas de la casa**. **Reglas del
  salón** abre las reglas completas. Detrás está **el salón en 3D**
  (`public/js/three3d/lobby3d.js`): la misma mesa de la partida, vacía bajo
  su lámpara de esmalte verde, en el hueco entre la pizarra y las reglas (o
  bajo las reglas, si el hueco es muy angosto), con las sillas corridas como
  las dejaron los últimos jugadores y un cenicero de pie. En la pared del
  fondo, el aviso de "Prohibido apostar" tapado por pagarés, el calendario
  del mes con el día de hoy marcado en rojo, un reloj con la hora de verdad
  y la pizarra de tarifas ("Fiado: nunca"); más atrás, otra mesa cerrada
  con las sillas patas arriba, el mostrador con la caja registradora, el
  teléfono y una lámpara de escritorio, un cuadro con 運 (suerte), la
  puerta con su letrero de "Cerrado" bajo el cartel verde de salida, y una
  ventana alta con la luz fría de la calle. En la luz de la lámpara flotan
  humo y polvo; cuando la lámpara parpadea, el menú se oscurece con ella, y
  el mouse mueve un poco la cámara. El salón aparece en cuanto se dibuja;
  mientras tanto (y sin WebGL) queda la pared verde oliva de antes, con la
  lámpara colgando entre la pizarra y las reglas. Se queda quieto con
  "reducir movimiento" del sistema, en pantallas angostas (donde la pizarra
  lo tapa) y sin tarjeta gráfica, y deja de dibujarse fuera del menú.
- **Sala de espera** (la trastienda): vista desde arriba, un piso de
  baldosas baratas rajadas y sucias, con mugre en las juntas, colillas,
  ceniza, algo derramado y una ficha boca abajo tirada en el suelo. La mesa
  tiene el paño pelado donde se arrastran las fichas, quemaduras de
  cigarro, un cerco de vaso, un tajo parchado con cinta, el marco gris
  astillado y un cenicero rebosante en la esquina. Los cuatro asientos son
  tablillas de madera (los libres, marcados con tiza)
  (en el modo por equipos, Norte abajo y a la derecha, Sur arriba y a la
  izquierda) y la caja para elegir equipo, marcar listo y comenzar.
- **En partida**: una franja oscura arriba con un marco por rival (izquierda =
  kamicha, centro = toimen, derecha = shimocha) que tapa su silla, con la
  tablilla de nombre debajo (riichi, compañero, desconectado, su turno). Aún
  no hay retratos: cada marco (de madera abollada, con clavos) muestra al
  rival como una silueta en penumbra contra papel tapiz sucio, con la luz de
  la lámpara apenas en el borde de la cabeza, y un papelito "bot" pegado si
  es un bot. Con la cámara en la mesa
  entera (cursor en la mitad superior) la franja se pliega hacia arriba y
  quedan solo las tablillas. Debajo del marco izquierdo, el botón de menú y la
  ficha de papel con la ronda, honba, depósitos, fichas que quedan y tus
  puntos. Estos dos no se mueven cuando la franja se pliega, así el menú
  no se escapa al ir a hacerle clic. Abajo a la izquierda **Puntos** y el reloj; a la derecha los
  botones de llamada (Ron y Tsumo con un sello 和).
  Jugando **con personajes** (ver [Personajes](#personajes)) no hay franja
  ni marcos: los rivales están sentados a la mesa y arriba quedan solo las
  tablillas, con el aviso de bot dentro.
- **Resultado de la mano**: una hoja oscura cubre la parte de arriba con la
  ronda y el ganador, han, fu, los puntos, el nombre del límite en grande con
  sus kanji tenues detrás (Mangan 満貫, Haneman 跳満, Baiman 倍満, Sanbaiman
  三倍満, Yakuman 役満) cruzado por un trazo de luz, y los yaku escritos a
  mano, cada uno con su nombre japonés en kanji. Debajo, la cámara enfoca desde atrás del ganador su mano tumbada, sus
  fichas llamadas (que se corren a la misma línea de la mano) y la fila de
  dora y ura dora, alejándose lo necesario para que todo quepa a lo ancho. Al pie, una tablilla por jugador con su puntaje y
  lo que ganó o perdió, y **Aceptar**. Los empates usan la misma hoja
  ("Empate" y quién quedó en tenpai), con la mesa entera de fondo.
- **Fin de la partida**: la hoja de papel **Resultados** con puesto, puntos y
  resultado (y la suma de cada equipo), un sello rojo "Gana" y **Volver al
  lobby**.

La ambientación Frutiger Aero y la vista 2.5D se quitaron; siguen en el
historial del repositorio (último commit con ambas: `b9c1116`).

## Vista 3D

Hecha con [three.js](https://threejs.org) (0.170, MIT, incluido en
`public/vendor/three/`, sin build). three.js se descarga al empezar la
primera partida.

- Pantalla completa en cualquier proporción (16:9, ultrawide, móvil vertical).
- **Fichas estilo PS2**: cada ficha es una sola caja casi recta (sin piezas
  redondeadas separadas, así no hay escalón entre el frente y el reverso). El
  canto usa colores por vértice (marfil hacia la cara y una franja del color
  del reverso atrás) y el bisel está pintado en las texturas, como se hacía en
  PS2. Iluminación Phong mate, sin reflejos de entorno. Cada cara lleva una
  línea oscura fina en el borde y entre fichas vecinas queda siempre un poco
  de aire (muros, manos, descartes, llamadas y tu mano), así nunca se ven
  fundidas en un solo bloque.
- **Llamadas**, como en Tetsuya: quedan apoyadas contra el borde de la mesa,
  frente a su dueño, corridas hasta la esquina derecha. Las fichas de una
  llamada nueva se juntan un poco hacia dentro y hacia el centro, se empujan
  juntas contra el borde y se deslizan por él hasta la esquina, junto a las
  llamadas anteriores. Como el borde propio no se ve desde la cámara del
  jugador, esa cámara mira un poco más cerca para que tu esquina derecha
  (con tus llamadas) quede a la vista junto a tu mano.
- Muros en molinete, descartes y dora en el muro muerto. Cada ficha
  viaja a su lugar, así robos, descartes y llamadas se animan solos.
- **Movimientos firmes**: las fichas se mueven a velocidad constante por
  tramos rectos, sin aceleraciones. Una ficha que cambia de lugar o se da
  vuelta primero sube por encima de todo lo que hay en la mesa (muros
  incluidos), cruza a esa altura y baja derecho. Si termina acostada, gira
  mientras sube (un descarte ya va acostado boca arriba, o de lado si es de
  riichi, antes de llegar a los descartes); si termina parada, gira mientras
  baja (un robo solo se para al llegar a la mano). Tu mano 3D y el palito de
  riichi también se mueven a velocidad constante. Robar y descartar son casi
  inmediatos (un descarte tarda una décima de segundo); llamadas, dora y el
  resto van a la mitad de esa velocidad. **Las jugadas no se pisan**: el robo
  del siguiente jugador espera a que termine de caer el descarte anterior, y
  lo mismo las llamadas y el palito de riichi, aunque lleguen varias jugadas
  en la misma actualización del servidor.
- **Sombras**: mapa de sombras ajustado a la mesa sin desplazamiento por
  normal (evita sombras despegadas), placa central opaca para que reciba
  sombras, y sombras de contacto suaves bajo cada ficha apoyada (estilo PS2),
  que se desvanecen cuando la ficha se levanta.
- Como en el 3D de Tenhou, **tu mano no está sobre la mesa**: son fichas 3D en
  una escena superpuesta con cámara ortográfica, de frente a ti al pie de la
  pantalla, levemente inclinadas para que se vea el canto superior, y con el
  tamaño ajustado al ancho y alto de la pantalla. No hay recuadro detrás:
  solo la penumbra del lado del jugador, una sombra suave sin bordes que sube
  desde el borde de la pantalla para que las fichas se lean sobre el marco
  de la mesa. La mano siempre deja libre
  el lugar de la ficha robada, así no se corre cada vez que robas. La ficha
  robada vuela desde su hueco del muro hasta ese lugar. Al descartar de la
  mano (tedashi), la ficha robada sube, pasa por encima de las demás y baja a
  su lugar mientras las otras le hacen espacio, como en Tetsuya; durante el reparto la mano se llena a medida
  que llegan tus fichas.
- **Cámara de jugador y mesa completa:** por defecto la cámara está baja,
  cerca de tu lado (estilo Tetsuya), lo bastante cerca para que el paño siga
  detrás de tu mano (nunca queda flotando sobre el piso). Con el mouse en la mitad superior de la
  pantalla, o tocándola en el móvil, sube y muestra la mesa entera; en la
  mitad inferior vuelve. En pantallas verticales siempre se ve la mesa entera.
- **Cajón de puntos**: el botón **Puntos** (siempre a la izquierda, justo
  encima de tu mano, como los botones de llamada a la derecha) hace que la
  cámara mire hacia
  tu borde de la mesa, de donde sale un cajón con tus palitos de puntos (de
  10000, 5000, 1000 y 100, repartidos como en una bandeja real: 25000 son
  1 + 2 + 4 + 10, y los cambios se pagan y se reciben en 100 y 1000: 24700
  son 1 + 2 + 4 + 7). Están todos y siempre suman tu puntaje: cada
  compartimento tiene uno a tres montoncitos donde los palitos se apoyan
  unos sobre otros, un poco desordenados pero con una franja de cada uno a
  la vista para poder contarlos (el de 100, el más lleno, es el más ancho).
  Un mismo puntaje queda siempre igual (`public/js/three3d/sticks.js`). Los palitos son los de un juego japonés tradicional,
  blancos con puntos pintados: 100 = ocho puntos negros en dos filas; 1000 =
  un punto rojo (el palito de riichi); 5000 = un punto rojo grande con cuatro
  chicos en cuadro; 10000 = lo mismo, más un punto rojo chico a cada lado y
  uno negro grande hacia cada extremo. Encima del cajón aparece tu tablilla
  con tu puntaje y alrededor las de los demás en su posición (izquierda =
  kamicha, arriba = toimen, derecha = shimocha), con la diferencia con el
  tuyo. Un toque fuera de los palitos (o en una tablilla) lo cierra.
  **Acomodar los palitos**, como en una mesa real: con el cajón abierto,
  arrastra un palito (con el mouse o el dedo) y queda donde lo sueltas,
  acostado sobre lo que haya debajo y sin quedar cruzado sobre una
  separación. Si lo mantienes presionado un momento antes de moverlo, se
  levanta todo su grupo: suéltalo sobre otro compartimento y los dos grupos
  cambian de lugar (cada compartimento conserva el ancho de su grupo). El
  orden de los grupos queda guardado en el navegador para las próximas
  partidas; los palitos movidos a mano duran la mano, aunque en medio pagues
  o cobres (los montoncitos dan y reciben primero). Los demás no ven cómo los
  acomodas.
- Botones, menú, resultados y el panel del compañero son HTML encima del
  canvas.

### Animaciones de riichi y de victoria (3D)

- **Riichi**: aviso grande "¡Riichi!" (リーチ debajo); la ficha sale de la mano, se acuesta de
  lado mientras sube y cae así en los descartes. Si nadie hace ron sobre ella
  (el servidor recién entonces marca el riichi), un palito de 1000 puntos en
  3D entra girando y se acomoda en el tapete frente al jugador.
- **Victoria**: aviso grande "¡Tsumo!"/"¡Ron!"; la mano del ganador queda
  parada sobre la mesa (la mano oculta de un rival se convierte en ella; la
  tuya, que no está en la mesa, se apoya ficha por ficha), espera un instante
  y las fichas caen boca arriba una tras otra, cada una girando sobre su
  canto trasero, así ninguna atraviesa la mesa. En un ron, la ficha ganadora
  vuela desde los descartes hasta su lugar, separada y brillando. En un doble
  ron hay una sola ficha: primero cae la mano del segundo ganador y la ficha
  va a ella; luego cae la del primero (el de la hoja de resultado) y la ficha
  pasa de una mano a la otra, sin duplicarse. Tras un kan, la ficha de
  reposición sale del extremo del muro muerto junto al corte y la última
  ficha de la pared viva queda en su sitio (pasa al muro muerto solo en la
  cuenta). La cámara muestra la mesa entera. Luego, justo delante de esa mano, se arma
  una fila con cartel **Dora**: los indicadores de dora vuelan desde el muro
  muerto hasta ella; con riichi sigue el cartel **Ura** y los ura dora salen
  de debajo de los indicadores, se voltean en el aire y se ponen al lado. Las
  fichas de la mano que valen dora se iluminan (dorado: dora y cincos rojos;
  rosado: ura dora) y un cartel cuenta dora, ura y rojas. Después viene el
  **pago con palitos** (ver abajo), la cámara
  baja detrás del ganador a su mano y se abre la hoja de resultado. Su número
  grande es el valor de la mano, sin honba: en ron lo que paga quien
  descartó (7700), en tsumo lo que paga cada uno, "no oya/oya" (2000/3900) o
  "cada uno" si gana el oya. Si hay honba, va al lado y aparte
  (`+ 600 honba`, o `+ 200 honba cada uno` en tsumo); en un doble ron, igual
  en la línea del segundo ganador. Con pao se muestra el valor de la mano.
- **Empate por agotamiento**: la cámara pasa a la mesa entera (la franja de
  arriba se pliega), todas las manos quedan paradas sobre la mesa y luego se
  tumban a la vez, ficha por ficha, y se ven 3 segundos antes de la hoja de
  resultado, para mirar quién estaba en tenpai: las que están en tenpai boca arriba con el cartel **Tenpai**, y
  las noten boca abajo con **Noten**; las fichas llamadas se quedan donde
  estaban, así no chocan en las esquinas con la mano del vecino. Después los
  noten les pagan a los tenpai con palitos (ver abajo) y se abre la pantalla
  de resultado. Los empates abortivos van directo al resultado.
- **Pago con palitos**: cada uno que paga le **arroja** sus palitos al que
  cobra (lo que paga en palitos de 10000, 5000, 1000 y 100, uno tras otro;
  como mucho 12 por pago, los más grandes primero). Son objetos físicos: giran
  en el aire, rebotan en el paño, en las fichas y entre ellos, y quedan como
  caigan, sin salir de la mesa. Cuando se quedan quietos, **quien cobra se
  los lleva**: cada palito vuela hacia su borde de la mesa y desaparece en su
  cajón. El ganador se lleva igual los palitos de riichi y los depósitos que
  había en la mesa. En un tsumo pagan los tres; en un doble ron, cada ganador
  se lleva lo suyo; en un empate, los noten se reparten el pago entre los
  tenpai en palitos de 100 (1500 entre dos son 800 y 700). La física es
  [cannon-es](https://github.com/pmndrs/cannon-es), que se descarga solo
  para esto; sin ella la mano termina como antes, sin palitos. Una misma mano
  se arroja siempre igual (`public/js/three3d/payments.js`; quién le paga a
  quién y cuánto, en `sticks.js`).

### Animación de inicio de cada mano

Al empezar cada mano el servidor pausa los relojes y los bots durante
`INTRO_SECONDS` (8 s por defecto; 0 la desactiva) y la mesa reproduce, con
las 136 fichas y la mesa vista entera:

1. **Revolver**: las fichas boca abajo caen amontonadas al centro y dos
   "manos" las revuelven por toda la mesa siguiendo recorridos irregulares,
   arrastrándolas y empujándolas, con un remolino suelto cuyo centro también
   se mueve: nunca giran como un disco ordenado. Es una pequeña simulación
   física (`public/js/three3d/shuffle.js`): cada ficha conserva su impulso y
   frena con el roce del paño, chocan entre sí y rebotan (y se ponen a
   girar), y rebotan contra el borde de la mesa; una esquina puede montarse
   un momento sobre la vecina, como pasa de verdad, pero nunca se atraviesan.
   Al final se juntan y se enderezan para dejar lugar a los muros.
2. **Armar los muros**, a la manera clásica: cada jugador saca las fichas
   de la pila (pasando por encima de las demás) y arma frente a él dos filas
   de 17 fichas boca abajo, una al lado de la otra, un poco hacia afuera;
   empuja las dos filas a su lugar y después levanta la fila más cercana a
   él y la pone sobre la más lejana, y queda el muro de dos pisos.
3. **Tirar los dados**: el oya lanza los dos dados desde su lado hacia el
   centro de la mesa, cada mano en otra dirección; ruedan, rebotan y se
   detienen donde caen, en cualquier ángulo, mostrando la tirada real, que
   decide el corte del muro. Luego se levantan y se acomodan a la derecha del
   oya, juntos y alineados, donde se quedan toda la mano.
4. **Repartir**: desde el corte, en bloques de 4 (tres vueltas), luego 1 cada
   uno y el primer robo del oya; cada bloque se levanta por encima de los
   muros (los que vuelan a la vez, a distinta altura) antes de ir a la mano, y
   tu mano se llena a medida que llegan tus fichas. Al final se voltea el
   indicador de dora.

Quien se conecta a mitad de la pausa ve la animación acortada.

La mesa 3D dibuja la "vista" que envía el servidor (`public/js/three3d/`).

## Ver partidas

Cada partida queda guardada y se puede mirar en la mesa 3D, con las cuatro
manos abiertas y los comentarios del gato negro del pueblo. Todo pasa en
`/repeticion.html`.

- **Repetición.** Al terminar una partida, la hoja de resultados trae
  **Ver la repetición**: un enlace propio de esa partida
  (`repeticion.html?partida=…`) que se puede guardar o compartir. Se elige la
  mano, se avanza y se retrocede jugada a jugada (**◀ Jugada** y
  **Jugada ▶**, o las flechas), se pausa (espacio), se cambia la velocidad,
  se salta a cualquier momento con la barra o a otra mano (**⏮ Mano**,
  **Mano ⏭**, o Re Pág y Av Pág). Se elige **desde qué asiento** se mira y
  si se ven **las cuatro manos** (desde una esquina del salón, como la vista
  de transmisión del laboratorio) o solo la de ese asiento, desde su silla.
  **Descargar el registro mjai de la mano** baja la mano en formato mjai,
  para mjai-reviewer y herramientas parecidas.
- **Mirar una sala en curso.** Quien entra a una sala con una partida en
  curso ve en el lobby el enlace **mírala** (`repeticion.html?sala=…`): la
  mesa de esa partida con las cuatro manos abiertas y los comentarios,
  **siempre con retraso** (dos minutos), para que un jugador no pueda mirar
  las manos rivales desde otra pestaña. Cuando la partida termina, el
  espectador pasa a su repetición.
- **Comentarios.** En cada jugada el gato dice a cuánto quedó la mano de
  tenpai (shanten), cuántas **fichas útiles siguen vivas** (las que ese
  jugador no ha visto), si había un descarte más eficiente, lo **peligroso**
  del descarte contra un riichi o una mano con tres llamadas (seguro,
  casi seguro, poco peligroso, peligroso, muy peligroso: genbutsu, suji y
  honores vistos) y qué ficha más segura tenía, y los **yaku** que tiene o
  a los que puede ir y cuántas fichas le faltan para cada uno. **Solo ese
  asiento** deja solo los comentarios del asiento elegido. Al final de cada
  mano dice un resumen: quién ganó y cuánto, y los descartes poco
  eficientes o peligrosos de cada uno.
- **Opinión de Mortal.** En la repetición, **Opinión de Mortal** hace que el
  bot difícil revise cada decisión del asiento elegido (tarda unos
  segundos): el gato dice qué habría hecho Mortal y cuánto pierde la jugada
  real según su red ("por muy poco", "por algo", "por bastante", "por
  mucho", con el número). Las jugadas que pierden bastante quedan en rojo
  en la barra. Mortal es AGPL y vive aparte (`server/engine/mortal/`): sin
  él, todo lo demás funciona igual.
- **Resumen con un modelo de lenguaje (opcional).** Con `SUMMARY_API_KEY`
  configurada, el resumen de fin de mano suma unas frases de un modelo de
  lenguaje (DeepSeek por defecto). El modelo solo recibe los nombres de los
  jugadores y los números ya calculados (resultado, descartes poco
  eficientes o peligrosos, rones dejados pasar y, si se pidió, lo de
  Mortal), nunca las fichas, y se le pide no calcular nada.
  Sin la clave, solo están las frases escritas a mano.
- **Quien juega no ve los comentarios.** La repetición solo abre partidas
  terminadas, y un jugador sentado a una mesa en curso no puede mirarla en
  vivo desde su navegador (el juego lo rechaza); a los demás les llega con
  retraso.

**Qué se guarda.** Por cada mano, el estado de la partida antes de repartir,
los números al azar que usó (el barajado, los dados y lo demás) y cada
jugada con su hora; con eso el motor vuelve a jugar la mano exactamente
igual (`server/engine/replay.js`). Junto a eso, el registro mjai de la mano
y su resultado; y de la partida, los jugadores (nombre, personaje, si era
bot), las reglas y el resultado final. Nunca los tokens de los jugadores. Se
guarda en Redis durante un año (`RECORD_DAYS`).

## Juego por equipos

Solo en el modo **Por equipos**:


- Cada jugador ve la **mano de su compañero** como en Tetsuya: una fila
  ordenada y algo traslúcida justo encima de la propia mano, con el aviso
  "Mano de tu compañero" a la izquierda (al pasar el mouse se ve nítida).
  Aparece cuando termina el reparto y el oya puede hacer su primer descarte,
  y se oculta en el resultado. Clic en el aviso la pliega.
- **Pedir descarte**: clic en una ficha del compañero. A él se le resalta en
  naranja en su mano con el aviso "X te pide ▢". Es una sugerencia, no
  obliga; otro clic la cancela y caduca cuando la ficha sale de su mano o
  termina la mano.
- **Sin riichi**: el botón de papel junto a la mano del compañero le pide que
  no declare riichi en esta mano (otro clic lo quita; se borra al empezar la
  mano siguiente). Un compañero bot obedece: descarta la misma ficha sin
  declarar (dama). Un compañero humano ve el aviso "Compañero: no riichi"
  sobre su mano mientras no haya declarado.
- El servidor solo envía la mano del compañero (nunca la de los rivales), y
  las peticiones solo las ve el equipo.
- Los puntos y el uma siguen siendo individuales; al final se suma el
  resultado de cada equipo y gana el que tenga más.

## Modo Tōzai (Este contra Oeste)

Inspirado en la final de la batalla Este–Oeste (東西戦) del manga *Ten:
Tenhōdōri no Kaidanji*: 8 personas en una mesa de 4 asientos.

- **Dos bandos de 4**, Este y Oeste. Cada bando ocupa dos asientos uno al
  lado del otro (se sortea cuál empieza de Este y en qué asiento va cada
  pareja), y cada asiento lo comparte una **pareja**: el **titular** (el
  primero que entró a la pareja en la sala de espera) empieza jugando y el
  **relevo** espera.
- **Relevo:** cada 6 descartes del asiento (el anfitrión elige en la sala
  **Cada 3**, **Cada 6** o **Cada 10**, como en el manga; al abrir la sala o
  en práctica se elige en el menú, en **Relevo**) los dos se cambian. El
  cambio cae justo después del descarte que cumple la cuenta, así nunca corta
  una decisión a medias, y quien entra hereda la mano tal como está: fichas,
  llamadas, riichi (sigue con el tsumogiri automático) y furiten. Cada
  asiento lleva su propia cuenta, que **sigue de una mano a la otra**: el
  relevo puede caer a mitad de mano.
- **El que espera** (en la banca, 控え) ve la mesa desde su asiento y la
  **mano de su pareja** en vivo, como suya, pero no puede jugar ni aceptar el
  resultado. Nunca ve la mano de la otra pareja de su bando ni la de los
  rivales. Puede ayudar como por equipos: **pedir un descarte** (clic en una
  ficha de la fila "Mano de tu pareja") y **Sin riichi**; a la pareja le
  llega como "X te pide ▢" y "X: no riichi". Al cambiar, lo pedido se borra.
  Como juega en esa mesa, tampoco puede mirarla como espectador (con las
  manos abiertas); los espectadores, la repetición y los registros nombran
  cada asiento por su pareja ("Ana y Beto").
- **En la mesa:** la placa de cada asiento muestra a quien juega y "⇄ N",
  los descartes que faltan para su relevo (al pasar el mouse, quién entra);
  "bando" marca a tu compañero de bando. La papeleta de la ronda dice tu
  bando y tu cuenta ("tu relevo, X, entra en N descartes", o desde la banca
  "juega X, entras en N descartes"). Al cambiar un asiento sale un aviso:
  **¡Te toca!** cuando entras, **Relevo** cuando sales y **Entra X** en los
  demás asientos; con personajes, en el asiento se sienta el de quien entra.
- **Puntaje:** el normal del juego, por asiento (por pareja). La hoja final
  muestra el resultado de cada pareja ("Ana y Beto") y la suma de cada bando,
  y gana el bando que sume más.
- **Bots:** con **Empezar y rellenar con bots**, quien no eligió pareja entra
  a la que tenga menos gente (así juega de titular) y los bots ocupan los
  lugares libres, de titular o de relevo. Un relevo bot juega como en la
  práctica y obedece lo que le pidas.
- Por ahora se juega sin [duelo de sangre](#modo-duelo-de-sangre) (¿de quién
  sería la sangre, con dos por asiento?) ni [mañas](#modo-garito-trampas).
  Las reglas duras del manga (solo valen las manos de mangan o más, puntaje
  por descuento y eliminación) quedan para más adelante.

## Práctica (contra bots)

En el menú principal, el modo **Práctica** con **Empezar práctica** crea una
sala privada (`bots-…`) y empieza al instante: tú contra 3 bots; con **Bot 1
en práctica: De compañero**, tú y **Bot 1** (Equipo Norte) contra Bot 2 y Bot
3 por equipos; con **De pareja**, Tōzai: tú de titular y Bot 1 de relevo en
el bando Este, contra Bot 2 a Bot 7 (los bots 4 a 7 juegan en nivel normal).
Sirve para jugar sin juntar a 4 personas. Cualquier sala cuyo código
empiece por `bots-` funciona así, y los mismos bots ocupan los asientos libres
con **Empezar y rellenar con bots**.

### Personajes

Jugar con personajes es **opcional** y vale para cualquier modo (clásico,
por equipos, Tōzai y práctica): marca **Jugar con personajes** en el lobby, o en
**Configuración** (también en medio de una partida). Es una preferencia de
cada jugador y queda guardada en el navegador: sin marcarla, la mesa se ve
como siempre (sillas vacías, marcos de los rivales arriba, la vista baja de
antes), aunque otros en la misma sala jueguen con personajes y te vean a ti
como el tuyo.

Con la opción marcada eliges **tu personaje** en el lobby y puedes
cambiarlo en la sala de espera, donde cada asiento muestra el retrato del
que eligió cada uno. Dos jugadores pueden elegir el
mismo. Los bots se sientan con personajes que nadie eligió.

| Personaje | Quién es | Cómo juega |
| --- | --- | --- |
| **Genzo** | El viejo del salón: camisa gris, cigarro en la boca | Sin apuro: apoya la ficha y se toma su tiempo. Se rasca la barba |
| **Shiro** | Pelo blanco, camisa celeste abierta | Echado atrás, un gesto seco y rápido. Apoya la cara en la mano |
| **Ryuji** | Terno blanco, corbata a rayas, una cicatriz | El fanfarrón: planta la ficha y sacude la muñeca. Se arregla la corbata |
| **Momo** | Estudiante de uniforme marinero, pelo rosado largo | Prolija y rápida. Se acomoda el pelo |
| **Kaito** | Camisa verde abierta, polera negra, jeans, pelo negro más largo atrás | Inquieto, echado sobre la mesa, manos veloces. Se soba la nuca |
| **Tatsuo** | Un señor de pelo cano peinado hacia atrás, traje negro, camisa roja y detalles dorados | Erguido, lento y exacto. Se acomoda la solapa |
| **Michihime** | Chica gato vestida de miko festiva: bob castaño rojizo, kimono coral, lazo rojo, hakama oscuro, okobo y cascabeles dorados | Rápida y liviana, inclinada sobre la mesa. Hace sonar su cascabel |

En la mesa:

- **La vista baja** (la de jugar; no la de la mesa entera) pasa a mirar
  desde detrás de tu asiento: se ve a los tres rivales sentados, de la mesa
  para arriba, con las manos apoyadas en el borde.
- **Robar y descartar** (las fichas van algo más lento que sin personajes,
  para que se vea): la mano derecha del rival va hasta la ficha, viaja
  con ella (del muro a su mano, o de su mano a su río), la suelta y vuelve a
  su lugar. El cuerpo se inclina si la ficha queda lejos y los demás siguen
  el descarte con la mirada. Cada uno lo hace a su manera y a su ritmo.
- **Tu propio descarte**: de tu personaje solo se ven **el antebrazo y la
  mano**, que entran desde el borde de la pantalla llevando la ficha a tu río
  y se retiran.
- **Victoria y empate**: cuando se muestran manos sobre la mesa (ron, tsumo,
  tenpai o noten al agotarse el muro), todos sacan las manos de la mesa y se
  echan atrás, para no tapar las fichas; y el ganador desaparece mientras la
  cámara mira su mano desde detrás de su asiento.
- Entre jugadas respiran, miran su mano, levantan la vista hacia los demás y
  cada tanto hacen su gesto.
- **Riichi** de quien va último, o de cualquiera en la última mano: quien
  declara levanta la ficha sobre la mesa, la muestra y la golpea de lado en
  su río, mientras la cámara corta entre primeros planos
  (ver [Cinemática de riichi](#cinemática-de-riichi)). Si eres tú, tu
  personaje aparece entero solo durante esa escena.

### Cinemática de riichi

Solo los riichi dramáticos tienen cinemática:

- los declara **quien va último** en ese momento (con los puntos que tenía
  antes de poner el palito; en un empate va último el asiento posterior,
  como en la tabla final);
- o cualquiera los declara en **la última mano** de la partida (all last:
  la cuarta mano de la última ronda, sus repeticiones con honba, y
  cualquier mano de una extensión).

La regla está en `public/js/shared/drama.js`, y el servidor y la mesa usan la
misma. En esos riichi (de un rival o tuyos), la mesa pasa unos 4 segundos a
cámara de cine, con franjas negras y el cartel **立直** con el retrato, el
nombre de quien declara y el motivo (**Va último** o **Última mano**):

1. **Su cara de cerca**, con la cámara acercándose.
2. **Contrapicado** desde el paño: la ficha en alto y su cara mirándola.
3. **El golpe**: la cámara junto al río, un zoom rápido, la ficha cae de
   lado, la imagen tiembla y destella.
4. **La reacción** de un rival (el de enfrente primero).

Sin personajes en la mesa, las mismas tomas siguen a la ficha, y la última
mira el río desde arriba. **El reloj de todos se detiene mientras dura**
(también los bots esperan): el servidor congela los turnos 5 segundos al
declararse uno de esos riichi (`CINEMA_SECONDS`; los demás riichi no
detienen nada), y el turno siguiente, o la
decisión de hacer ron, empieza entera al terminar. Un clic en la mesa la
salta, un ron la corta, y se apaga en **Configuración**. Las tomas están en
`public/js/three3d/cinema.js`; las escenas **Riichi y ron de un rival** (va
último) y **Tu riichi en la última mano** del laboratorio la muestran (casilla **Cinemáticas**, con la cámara del juego).

Todo el movimiento está hecho por código (`public/js/three3d/characters.js`):
los modelos solo traen un esqueleto en reposo, y la postura, la mirada, los
gestos y los brazos (cinemática inversa de dos huesos que sigue a la ficha)
se calculan cuadro a cuadro. Cómo están hechos los modelos:
[public/models/personajes/README.md](public/models/personajes/README.md).

#### Personajes nuevos (de prueba)

En **Configuración**, **Personajes nuevos, de prueba** cambia los modelos
por los nuevos hechos con Meshy, para los personajes que ya tienen uno (por
ahora solo **Ryuji**). Queda guardado en el navegador y se nota al momento
en la mesa; en la ciudad, la próxima vez que se abra. Ryuji nuevo juega
igual que el de siempre (se sienta, roba, descarta, se arregla la corbata,
levanta la ficha del riichi), con piel suave y más detalle, y además
reacciona con animaciones propias:

- **gana** (ron o tsumo): levanta el puño;
- **le hacen ron**: se agarra la cabeza y se echa atrás;
- **un rival declara un riichi dramático**: niega con el dedo, cuando la
  ficha ya cayó.

Las animaciones mueven solo de la cintura para arriba (las piernas quedan
bajo la mesa) y la mano derecha deja la animación si tiene que mover una
ficha. En la ciudad, Ryuji está sentado en el jansou.

### Niveles de los bots

Cada bot es **normal** o **difícil**, y en una misma mesa puede haber de los
dos. En el menú, **Nivel de los bots** tiene Bot 1, Bot 2 y Bot 3: un clic
cambia el nivel de cada uno (queda guardado en el navegador). Vale para la
práctica y para **Empezar y rellenar con bots**. En la mesa, el retrato dice
"bot" o "bot difícil" (con personajes, la tablilla).

- **Normal:** majiang-ai (abajo). Unos 40 ms por decisión.
- **Difícil:** [Mortal](https://github.com/Equim-chan/Mortal), una red neuronal
  entrenada con partidas de jugadores fuertes de Tenhou y Mahjong Soul (pesos
  Mortal-S42). Unos 70 ms por decisión (hasta unos 300 ms; un riichi hace dos
  consultas) y medio segundo la primera vez que carga la red. Si algo falla,
  decide majiang-ai. En 512 partidas de prueba contra 3 normales quedó en el
  puesto medio 2,31 (un rival igual daría 2,5): primero el 31 % de las veces y
  último el 19 %. Fuerza medida, verificación y licencias en
  [mortal/README.md](mortal/README.md).

### Cómo piensan los bots normales

Juegan con **majiang-ai**, la IA del juego web japonés 電脳麻将 (Denno Majan),
de Satoshi Kobayashi (licencia MIT, sin redes neuronales):

- eligen el descarte que mejor deja la mano: fichas útiles, puntos probables
  y mejoras posibles;
- llaman (chi, pon, kan) solo cuando la llamada mejora la mano;
- declaran riichi, ganan por ron o tsumo y declaran kyuushu kyuuhai;
- se defienden: cuando un rival está en riichi calculan el peligro de cada
  ficha (genbutsu, suji, fichas ya vistas) y se retiran si su mano no vale el
  riesgo;
- en la última mano no ganan si la victoria terminaría la partida con ellos
  en 4º lugar (*agarasu*);
- en el modo por equipos, tu compañero bot descarta la ficha que le pidas
  cuando le toca descartar (si es legal), salvo que prefiera ganar o hacer kan,
  y no declara riichi si se lo pediste con **Sin riichi**.

Cada decisión tarda unos 40 ms (algunas, hasta 1 s). La IA no guarda nada
entre decisiones: en cada una reconstruye la mesa desde el registro mjai de la
mano (ver [Registro mjai](#registro-mjai)), viendo solo lo que ese asiento
puede ver. Si alguna vez respondiera algo ilegal, el bot tira la ficha robada
(o pasa) y la partida sigue. El adaptador está en `server/engine/majiang-bot.js`.

### Registro mjai

El motor guarda en `k.mjai` todos los eventos de la mano en curso en formato
**mjai**, el que usan Mortal, akochan y mjai-reviewer (`start_kyoku`, `tsumo`,
`dahai`, `reach`, `chi`, `pon`, kanes, `dora`, `hora`, `ryukyoku`,
`end_kyoku`), con el mismo orden de eventos que los registros de Tenhou.
`mjaiView(log, asiento)` (en `server/engine/mjai.js`) oculta las manos y los
robos ajenos. El registro se validó con `validate_logs` de Mortal, que
comprueba la legalidad de cada evento y los puntos de cada agari, sobre las
partidas aleatorias de `test/mjai.test.js` y sobre partidas entre bots. Las
de las pruebas se guardan con `MJAI_DUMP=dir npm test`. Más contexto en
[docs/ia-investigacion.md](docs/ia-investigacion.md). El registro de cada
mano queda guardado con la partida (ver [Ver partidas](#ver-partidas)) y se
descarga desde la repetición.

## Desplegar en Vercel

1. Importa este repositorio en Vercel (*Add New → Project*). No necesita
   configurar nada: `vercel.json` sirve `public/` y las funciones de `api/`.
2. En el proyecto: *Storage → Create Database →* **Upstash for Redis** (plan
   gratuito) y conéctala al proyecto. Eso crea las variables
   `KV_REST_API_URL` y `KV_REST_API_TOKEN` (también se aceptan
   `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`).
   Si al conectar eliges un prefijo (p. ej. `STORAGE`), también sirve:
   se aceptan las variables con cualquier prefijo.
3. Vuelve a desplegar (*Deployments → Redeploy*) para que la función tome las
   variables.
4. Abre `https://<tu-proyecto>.vercel.app/api/health`: debe responder
   `"store": "upstash"` y `"ok": true`.

Sin Redis la función usa memoria, que **no funciona** en Vercel (cada
invocación puede caer en una instancia distinta): Redis es obligatorio en
producción.

Variables opcionales: `TURN_SECONDS` (5), `BANK_SECONDS` (10),
`RESULT_SECONDS` (20, tiempo para cerrar la pantalla de resultado; cuenta desde que termina la mano, antes de la revelación y el pago con palitos),
`CINEMA_SECONDS` (5, pausa de todos los relojes tras un riichi con cinemática, el de quien va último o cualquiera en la última mano; 0 la quita),
`BLOOD_CINEMA_SECONDS` (7, tiempo extra de la hoja de resultado cuando un pago le quita sangre a un jugador, para su cinemática; 0 lo quita),
`RECORD_DAYS` (365, días que se guarda cada partida para verla de nuevo),
`SPECTATOR_DELAY_SECONDS` (120, retraso con que un espectador ve una sala en curso; ver [Ver partidas](#ver-partidas)).

Para el resumen de fin de mano con un modelo de lenguaje (opcional), define
`SUMMARY_API_KEY`; `SUMMARY_API_URL` (por defecto
`https://api.deepseek.com/chat/completions`) y `SUMMARY_MODEL` (por defecto
`deepseek-chat`) sirven para cualquier servicio compatible con la API de
chat de OpenAI. Sin la clave no se llama a ningún servicio.

Para leer los [reportes](#reportes) de los jugadores en `/reportes.html`,
define `REPORTS_KEY` (una clave larga cualquiera) en *Settings → Environment
Variables* y vuelve a desplegar. Sin ella los reportes se guardan igual, pero
nadie los puede leer.

### Costo aproximado

Los clientes consultan el servidor cada ~0,7 s. Una partida tonpuusen completa
usa del orden de 15.000–20.000 comandos de Redis y unas 10.000 invocaciones de
la función, así que el plan gratuito de Upstash alcanza para unas pocas
decenas de partidas al mes. Para más uso, un plan de pago de Upstash o pasar
a un servicio de tiempo real (ver "Limitaciones").

Guardar las partidas suma poco: una escritura por mano (unos 15 kB) y por
partida. Mirar una sala en curso cuesta como un jugador más: el espectador
consulta cada segundo y cada consulta lee la sala (y a veces una mano
guardada). Una repetición lee la mano una vez; la opinión de Mortal se
calcula una vez por mano y asiento, y queda guardada.

## Desarrollo local

Requiere Node.js 20 o superior.

```sh
npm install      # las IA de los bots
npm run dev      # http://localhost:3000 (store en memoria)
npm test         # tests del motor, puntuación y salas
```

Para probar solo, abre 4 ventanas (o una normal y tres de incógnito, porque la
sesión vive en `localStorage`) y únete a la misma sala.

## Laboratorio de animaciones

`/lab.html` (en local `http://localhost:3000/lab.html`, y también en el sitio
publicado; no está enlazado desde el juego) reproduce escenas fijas sobre la
mesa 3D real para mirar las animaciones de cerca y afinarlas:

- **Escenas**: inicio de mano (revolver, muros, dados, reparto), robos y
  descartes (con 3 honba y 2 depósitos de riichi), pon de un rival, tu pon y tu chi, riichi y ron de un rival, tu
  riichi en la última mano (los dos con su cinemática), tu tsumo, tu tsumo con tres kan, empate, kan y muro muerto, doble ron, racha
  (cielo, mar y fuego, con el brillo de las manos), y el modo Washizu (el
  inicio de mano con el agujero, una mano con fichas de vidrio, y riichi y
  ron con los ura saliendo del agujero), y el duelo de sangre (600 cc, 1200 cc
  con una alucinación de cada tipo, 1600 cc al borde, un ron que te quita
  sangre con su cinemática, la moneda y la muerte), y **Tōzai: el relevo**
  (miras desde la banca, cambia el asiento de enfrente con su aviso y
  después entras tú: "¡Te toca!"). Salen de
  `public/lab/scenarios.json`, que arma `npm run lab:scenarios` con el motor
  del juego (manos y muros preparados, siempre iguales).
- **Partida de exhibición**: las 13 manos de la partida entre bots elegida
  para la exhibición, cada una desde el inicio hasta el resultado (con el
  pago con palitos), con el elenco de la exhibición en la mesa (Momo,
  Kaito, Michihime y Shiro) y en la **vista de transmisión** (ver abajo).
  Aparecen después de correr
  `node scripts/exhibition/scenes.mjs`, que vuelve a jugar la partida con el
  motor, comprueba que sale igual al registro guardado y escribe
  `public/lab/exhibicion.json` (fuera del repositorio).
- **Tiempo**: pausa (espacio), cuadro a cuadro (→), cámara lenta hasta
  0,05×, comienzo (R) y una barra para saltar a cualquier momento (con una
  marca por cada jugada). Toda la mesa usa un reloj propio de la página, así
  que también se detienen y frenan los avisos de llamada.
- **Cámara**: vistas preparadas (la del juego, mesa completa, desde arriba,
  tu mano, el centro, cada rival, la esquina de tus llamadas) y cámara libre:
  botón derecho para girar, Mayús + arrastre para mover, rueda para acercar.
  Se puede ocultar tu mano de frente.
- **Cajón de puntos**: ábrelo con cualquier puntaje para ver cómo quedan los
  palitos.
- **Personajes en la mesa**: los mismos del juego (ver
  [Personajes](#personajes)), con un reparto fijo (las escenas de la
  exhibición traen el suyo), para afinar sus animaciones; se pueden ocultar. Las cámaras **Rivales desde tu silla** y
  **Rival de enfrente, de cerca** los muestran. **Personajes nuevos (Meshy)**
  es la misma opción de Configuración (ver
  [Personajes nuevos](#personajes-nuevos-de-prueba)) y sienta a Ryuji nuevo
  enfrente si la escena no lo tiene; **Doble ron** lo muestra ganando y
  **Riichi y ron de un rival**, negando con el dedo. En los ajustes,
  **Personajes nuevos (Meshy)** pasa sus animaciones a pocos cuadros por
  segundo (12 o 15, como en una PS1; 0 las deja como vienen).
- **Vista de transmisión** (para grabar una partida como la vería un
  espectador): los cuatro personajes sentados a la mesa, también el del
  asiento desde el que se arma la escena, y las **cuatro manos abiertas**:
  paradas en su lugar, con las caras hacia el centro de la mesa y bien
  echadas hacia atrás, para que desde arriba se lean las cuatro (también las
  del lado de la cámara); el personaje queda detrás de su mano, sin que lo
  tape. Las cámaras **Transmisión: esquina** y **Transmisión: esquina baja**
  miran la mesa entera desde una esquina del salón, sin la silla de nadie, y
  al encender la vista se pasa a la primera. Encima de la imagen va el
  **registro de jugadas**, como un rótulo de televisión: la mano que empieza
  y quién reparte, cada descarte (y si fue la ficha que robó), riichi, chi,
  pon y kan, y quién gana, a quién y cuánto, o el empate y quién quedó en
  tenpai (`public/js/shared/playlog.js`); se puede apagar. Las escenas de la
  exhibición se abren en esta vista; cualquier otra escena se puede ver así
  con la casilla **Vista de transmisión**. La vista normal del juego no
  cambia.
- **Ajustes en vivo** (`public/js/three3d/tuning.js`): velocidades de las
  fichas y de tu mano, tiempos de la victoria, del empate, de los dados, del
  cajón y del pago con palitos (gravedad, rebote, vuelo y cuánto esperan
  quietos), y la luz. Los que cambian se marcan; **Copiar cambios** da el texto
  con los valores nuevos para dejarlos fijos en el juego. Algunos (los tiempos
  de una animación ya empezada) se ven al volver al comienzo.
- **Grabar en video** (`npm run lab:capture`, con Playwright y ffmpeg):
  graba una escena cuadro a cuadro con el reloj del laboratorio, así cada
  toma sale igual, con cualquier cámara de la lista y en cualquier tamaño
  (también vertical, para redes). Además del juego tal cual (`color`) graba
  dos guías para modelos de IA de video a video:
  `arcilla` (todo de un mismo barro mate, sin texturas: formas, luz y
  sombras) y `profundidad` (blanco cerca, negro lejos), sin los avisos de
  llamada. `--rivales` graba con los personajes en la mesa, y
  `--transmision` en la vista de transmisión, con su registro de jugadas
  (`--sin-registro` lo quita), por ejemplo
  `npm run lab:capture -- --escena p600-08 --camara "Transmisión: esquina" --transmision`.
  `npm run lab:capture -- --lista` muestra escenas y cámaras; las
  opciones están al principio de `scripts/lab-capture.mjs` y el plan en
  [docs/animaciones-ia.md](docs/animaciones-ia.md). Los videos quedan en
  `capturas/` (fuera del repositorio).

## Panel de personajes

`/personajes.html` (en local `http://localhost:3000/personajes.html`; no está
enlazado desde el juego) muestra todos los modelos de personajes en 3D, en
fila: los siete de la mesa, los nuevos hechos con Meshy (por ahora Ryuji,
como **Ryuji nuevo**, al lado del actual; en el juego, con
[Personajes nuevos](#personajes-nuevos-de-prueba)) y el gato de la ciudad.

- **Elegir uno:** con su tarjeta, con un clic sobre el modelo o con las
  flechas ← →; la cámara se acerca. **Todos en fila** (o `Esc`) vuelve a la
  fila. `?p=<id>` abre la página con uno elegido (por ejemplo
  `personajes.html?p=momo`). Un clic en el gato lo hace maullar.
- **Cámara:** arrastrar para girar, rueda para acercar; **Girar sola** la
  deja dando vueltas.
- **Pose,** para todos a la vez: de pie, caminando, sentado (en un piso, con
  los brazos sobre una mesa larga) y levantándose de una cama, las mismas de
  la ciudad (`public/js/city/actors.js`). **Muebles** esconde el piso, la mesa
  y la cama.
- **Vista:** con la luz de la mesa, sin luz (la textura tal cual, como en la
  ciudad) o **por hueso** (cada pieza del color de la articulación de la que
  cuelga, para revisar el reparto de `build.py`); **Malla** muestra los
  triángulos.
- **Ficha** del elegido: caras, vértices, piezas sueltas, huesos, altura,
  ancho, peso del `.glb` y su atlas de texturas.
- **Los modelos de Meshy** traen sus propias animaciones en vez de las poses
  de la ciudad: caminando y sentado eligen las suyas, y su ficha tiene un
  botón por animación (sentado, caminar, ganar, burla, perder, frotarse las
  manos, correr). Las sentadas le ponen un piso. **12 cuadros (PS1)** las muestra a
  12 cuadros por segundo.

## Fichas

Las imágenes vienen del set `Regular` de
[FluffyStuff/riichi-mahjong-tiles](https://github.com/FluffyStuff/riichi-mahjong-tiles)
(dominio público, CC0) y están en `public/tiles/`. Para cambiar de set, mira
[`public/tiles/README.md`](public/tiles/README.md). Si la carpeta queda sin
imágenes, las fichas se dibujan con CSS.

## Estructura

```
api/game.js              Función de Vercel (POST /api/game)
api/replay.js            Función de Vercel (POST /api/replay): partidas guardadas, para verlas de nuevo
api/report.js            Función de Vercel (POST /api/report): reportes de los jugadores
server/reports.js        Reportes: guardar (con la sala del servidor, sin tokens), listar, leer y borrar
server/handler.js        Salas, cola, temporizadores, vistas por jugador; guarda el registro de cada partida
server/records.js        Dónde se guarda el registro de una partida (claves de Redis y caducidad)
server/replay.js         Repeticiones: la mano jugada de nuevo, vista desde un asiento, con comentarios, Mortal y resumen
server/spectate.js       Espectador de una sala en curso, con retraso
server/store.js          Upstash Redis (REST) o memoria
server/engine/game.js    Máquina de estados de la partida (reglas)
server/engine/score.js   Yaku, fu y puntos
server/engine/hand.js    Descomposición de manos, esperas, shanten
server/engine/mjai.js    Notación y registro mjai, vista por asiento
server/engine/replay.js  Vuelve a jugar una mano desde su registro
server/engine/analysis.js  Comentarios sin IA: shanten, fichas vivas, peligro, yaku
server/engine/bot.js     Bots: decisión, peticiones del compañero, respaldo
server/engine/cheats.js  Modo garito: las mañas en el muro y la mano, y las de los bots
server/engine/fluid.js   Muro fluido (experimento): el yakuman más cercano a una mano
server/engine/saki.js    Cartas Saki: reparto, elección y cada habilidad (puntaje, turnos, llamadas, pagos)
server/engine/majiang-bot.js  Adaptador a majiang-ai (registro mjai → majiang-core)
server/engine/mortal/    Bot difícil: codificador (WASM), red (ONNX), adaptador a Mortal y su revisión de una mano (review.js)
mortal/                  Fuentes del bot difícil (libriichi en Rust) y herramientas
public/                  Cliente (index.html, css/, js/)
public/models/personajes/  Personajes de la mesa (glTF con esqueleto)
public/img/personajes/   Retratos de los personajes para el lobby
public/img/saki/         Cartas Saki recortadas de las hojas impresas: la carta entera, una copia liviana para la mesa 3D (-sm), su parte de arriba, el retrato redondo y el pergamino del texto
scripts/personajes/      Arma los personajes (build.py), sus retratos (retratos.mjs) y trae los de Meshy (importar.py)
public/img/              Dibujos SVG del salón (lámpara, luz, humo, pared, marco, pizarra, tiza, papel arrugado, huella, chincheta)
public/js/shared/        Modelo de fichas, lista de personajes, niveles de la racha (streak.js), reglas del duelo de sangre (blood.js), las mañas del garito (cheats.js), las cartas Saki (saki.js) y registro de jugadas de la vista de transmisión (playlog.js), qué riichi tienen cinemática (drama.js) y las frases del comentarista (commentary.js)
public/js/blood-ui.js    Duelo de sangre en pantalla: opción, medidor, moneda, efectos
public/js/cheats-ui.js   Modo garito en pantalla: opción, bandeja de mañas, acusación, selector de la oruga
public/js/relay-ui.js    Modo Tōzai en pantalla: relevo en las placas, la papeleta y el aviso al cambiar
public/js/saki-ui.js     Cartas Saki en pantalla: opción, hoja para elegir, bandeja de cartas, avisos y el mazo
public/js/three3d/       Mesa 3D (three.js); lobby3d.js: el salón detrás del menú; tuning.js: velocidades, tiempos y luz; climate.js: climas de la racha; hallucinate.js: alucinaciones del duelo de sangre; bloodmachine.js: sus máquinas de sangre; sakicards.js: las cartas Saki sobre el paño; gestures.js: gestos de las mañas del garito; payments.js: pago con palitos (física); sticks.js: palitos del cajón y quién le paga a quién
public/repeticion.html   Ver partidas: repetición y espectador en vivo (js/replay.js)
public/js/report.js      El letrero de reportes: pantallazo, estado del cliente, errores y la hoja
public/reportes.html     Lectura de los reportes (js/reports-admin.js), con REPORTS_KEY
public/lab.html          Laboratorio de animaciones (js/lab.js, lab/scenarios.json)
public/personajes.html   Panel con todos los modelos de personajes (js/gallery.js)
scripts/lab-scenarios.mjs  Arma las escenas del laboratorio
scripts/lab-capture.mjs  Graba escenas del laboratorio en video (color, arcilla, profundidad)
scripts/exhibition/      Partida de exhibición entre bots: estilos, búsqueda de la partida y sus escenas del laboratorio
dev-server.js            Servidor local
test/                    node:test
```

El estado completo de la partida es un objeto JSON. Cada request: toma un
lock de la sala en Redis, carga el estado, aplica la acción y los
temporizadores vencidos, y guarda; son dos idas y vueltas a Redis (tomar el
lock y leer en un pipeline, guardar y soltar el lock en otro). Al descartar,
el cliente no espera al servidor: dibuja de inmediato la ficha fuera de la
mano y en los descartes, y la respuesta del servidor la confirma (o, si la
rechaza, la devuelve a la mano). Cada jugador recibe solo su vista (nunca
las manos ajenas ni la pared).

## Limitaciones conocidas

- Polling en vez de WebSockets (Vercel no mantiene conexiones abiertas): hay
  hasta ~0,7 s de latencia. Para algo más fluido se puede mover la parte de
  tiempo real a Ably, Pusher, PartyKit o un servidor Node con WebSockets; el
  motor (`server/engine`) es independiente del transporte.
- No hay cuentas, rating ni historial: el "ranked" se limita a las reglas y
  al cálculo final de puntos. Las partidas se guardan, pero solo se abren
  con su enlace (no hay una lista de partidas).
- En doble ron, cada ganador cobra los honba y los depósitos de riichi van al
  primero en orden de turno desde quien descartó.
- En pao se aplica la responsabilidad a todo el valor de la mano.
- En móvil vertical se ve siempre la mesa entera desde arriba.

## Organización del trabajo

Lo pendiente se lleva en un tablero kanban de **GitHub Projects**
([Projects de Cesar-63](https://github.com/Cesar-63?tab=projects)), hecho con
los [issues](https://github.com/Cesar-63/riichi-mahjong-aero/issues) de este
repo.

- **Un ticket por issue.** Cada cosa por hacer (mejora, bug, documento) es un
  issue, con qué hay hoy, qué se busca y una lista de "Hecho cuando".
- **El estado vive solo en el tablero**, no en etiquetas. Las columnas son:

  | Columna | Qué significa |
  | --- | --- |
  | **Todo** | Por hacer. Ordenada por prioridad: arriba lo próximo. |
  | **En curso** | Alguien está trabajando en él. |
  | **En revisión** | Hecho o con PR abierto, falta probarlo o confirmarlo. |
  | **Done** | Cerrado. |

- **Las etiquetas son de tipo y área**, para filtrar:
  - tipo: `mejora`, `bug` y `docs`;
  - área: `mesa-3d`, `partida`, `puntaje`, `por-equipos`, `sala`, `menú`,
    `bots` y `laboratorio`.
- **Automatizaciones del tablero:**
  - los issues nuevos entran solos en Todo;
  - al cerrar un issue o mergear su PR, pasa solo a Done.
- **Cada PR cierra su issue.** El PR dice `Closes #N` en la descripción.
  Un PR que mezcla varias cosas cierra un issue por cada una.

## Licencia

El juego se publica con la **GNU Affero General Public License v3.0**
([LICENSE](LICENSE)), porque incluye código de Mortal, que usa esa licencia. En
la práctica: cualquiera puede usar, modificar y hospedar el juego, siempre que
publique su código con la misma licencia, también si solo lo ofrece por
internet. El menú tiene el enlace **Código fuente (AGPL)**.

Componentes de terceros:

| | Licencia |
| --- | --- |
| Mortal / libriichi (`mortal/libriichi`) | AGPL-3.0-or-later |
| Pesos Mortal-S42 (`server/engine/mortal/mortal-s42.onnx`) | Apache-2.0 |
| majiang-ai y majiang-core | MIT |
| onnxruntime-web | MIT |
| three.js (`public/vendor/three/`, con GLTFLoader) | MIT |
| cannon-es 0.20 (`public/vendor/cannon-es/`, minificado) | MIT |
| Fichas FluffyStuff | CC0 |
| Personajes (`public/models/personajes/`, fuentes en `scripts/personajes/fuentes/`) | Propios del proyecto |
| Personajes nuevos (`public/models/personajes/v2/`) | Propios del proyecto: diseño con ChatGPT, modelo, esqueleto y animaciones con Meshy (plan Pro) |

**Contribuciones.** Para poder reutilizar el código propio en otros proyectos
(incluso con otra licencia), las contribuciones externas se aceptan solo si su
autor acepta ceder ese permiso al dueño del repositorio.

