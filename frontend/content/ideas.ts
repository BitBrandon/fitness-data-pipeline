// Cuaderno de ideas: pequeños documentos que se leen dentro de la Guarida (Markdown).
// Para añadir uno: otra entrada en DOCS. Evita las comillas invertidas dentro del texto.

export type Doc = { slug: string; title: string; emoji: string; summary: string; updated: string; body: string };

const JUEGO = `
# Juego de criaturas: idea base (v2)

> Actualizado el 12-12-2026, por la noche. Un juego 2D en **Godot 4**, para jugar en el **PC con WASD**: te mueves por el mundo en
> tiempo real, estilo clásico de capturar criaturas, y los **combates son por turnos**. Pixel art sencillo, todo **original**
> y, por ahora, **personal** (no se publica).

## 0. Decisiones tomadas

- **Exploración en tiempo real** con WASD, vista cenital (desde arriba) para empezar.
- **Combates por turnos**, con resistencias reales: si una criatura aguanta más, encaja mejor el golpe.
- **Pixel art tierno y sencillo**, criaturas con aire de animal; nada realista.
- **Tres iniciales**, cada uno se consigue de una manera distinta.
- El **guiño al cíclope** va escondido en una ciudad o en un legendario, no como protagonista.
- **No habrá nombres, dibujos ni tipos copiados** de ninguna otra saga. Más abajo, cómo evitarlo.

## 1. Dónde está el cariño

Lo que más te gusta no es el combate, es **descubrir cosas que nadie te cuenta**: la cueva escondida, la isla que solo aparece de cierta
manera, la casa encantada con su criatura de evento. Por eso:

- Cada mapa tiene **al menos un secreto** (camino oculto, objeto, personaje que solo sale a cierta hora).
- Los legendarios **se encuentran y se merecen**, y casi siempre llevan una historia pequeña detrás.
- La **música** cuenta lo mismo que el mapa: un tema por región y otro, más callado y raro, para los secretos.

## 2. Perspectiva: arriba o de lado

| | Vista desde arriba (cenital) | Vista de lado (como Hollow Knight) |
|---|---|---|
| Parecido a | Los clásicos de capturar criaturas | Plataformas de exploración |
| Mapas | Rápidos de hacer con cuadrículas (TileMap) | Más trabajo: saltos, caídas, físicas |
| Combate por turnos | Encaja de forma natural | Encaja, pero se nota el cambio de género |
| Secretos | Caminos ocultos, árboles, cuevas | Salas ocultas, atajos, paredes falsas |

**Recomendación:** empezar **desde arriba**, que es mucho más rápido de construir. Lo que sí podemos coger de Hollow Knight es el
**ambiente**: mundo conectado, zonas con mucha personalidad, atmósfera oscura y bonita, y secretos para quien se pierda por ahí.

## 3. Criaturas y combate

- Unas **60-80** criaturas para una primera versión pequeña. Estilo animalito con carácter.
- **Combate por turnos**: elegir ataque, objeto, cambiar de criatura o huir. Cada criatura tiene vida, ataque, **resistencia**, velocidad
  y un papel (apoyo, tanque, daño).
- Las **resistencias** son numéricas y propias (más resistencia = menos daño recibido), y no un triángulo cerrado de tipos.

### Clases propias (en vez de los tipos de siempre)

Para no parecernos a nadie, en lugar de Fuego/Agua/Planta usamos **clases de criatura** con un papel claro:

| Clase | Idea | Papel típico |
|---|---|---|
| **Bestia** | Animales del valle | Daño directo y velocidad |
| **Espectro** | Fantasmas, sombras | Esquivan, debilitan, miedo |
| **Druida** | Magia de la naturaleza | Curar, proteger, venenos suaves |
| **Humano** | Gente con oficio (cazador, herrero…) | Objetos, trampas, ayuda |
| **Coloso** | Rocas, metales, grandes | Aguantar golpes (mucha resistencia) |
| **Brujo** | Magia oscura y rara | Estados raros, efectos fuera de lo común |

Cada clase tiene **fortalezas y debilidades repartidas** (por ejemplo, los Espectros esquivan a las Bestias pero los Druidas los
aplacan), de forma que sea nuestro propio sistema y no una copia.

## 4. Historia y mundo (borrador)

- **Arranque:** un **cíclope pequeño** se ha perdido y lo encuentras. Para devolverlo con los suyos tienes que **recorrer todo el valle**.
- **Tres iniciales**, cada uno de una manera: uno te lo da quien cuida el pueblo, otro hay que **ganárselo** (una prueba corta)
  y el tercero hay que **encontrarlo** (escondido en un sitio que no se ve a la primera).
- **El equipo malo:** un grupo que caza criaturas (el **Gremio**). Idea abierta para pensar: capturaron a la **madre del cíclope**, y esa
  es la razón del viaje. Es una idea con emoción; si se hace pesada, se cambia por algo más ligero.
- **El guiño al cíclope de la Guarida:** una **estatua** en una ciudad y/o uno de los **legendarios** (el cíclope de agua del lago).

## 5. Secretos y legendarios (originales)

1. **Los Tres Vigías de los Sentidos** (el trío de los lagos): el *Oído* (lago del Silencio), la *Vista* (lago del Espejo, un cíclope de
   agua) y el *Tacto* (lago de la Bruma). Cada uno exige algo distinto para dejarse ver.
2. **Alba y Ocaso** (el dúo de la cueva profunda): la cueva solo se abre **al amanecer o al anochecer de verdad** (hora real del PC).
3. **La Isla Bajamar:** solo aparece en los días de marea más baja del calendario. Vive el *Visitante*, una criatura de cristal de un cometa.
4. **La Casa del Páramo:** de noche, con un objeto raro y hablando con el fantasma del pozo. Dentro duerme el *Insomnio*, que **solo se
   consigue una vez por partida**.
5. **Huevos de Pascua:** la estatua del cíclope, un mensaje en una botella, un personaje que recuerda lo que hiciste hace días, códigos
   en un cartel que cambian el color de una criatura.

## 6. Música

- Un tema por región y su versión nocturna (el mismo tema con otros instrumentos).
- Una melodía corta de **leitmotiv** para los legendarios: al oírla sabes que "aquí hay algo".
- Godot 4.3 tiene música interactiva: cambia de capa sin cortes al pasar de explorar a combatir.
- Para componer gratis: **LMMS**, **BeepBox** (en el navegador), **Furnace** o **FamiStudio**. Música propia o con licencia libre (CC0).

## 7. Cómo se hace por dentro

- Godot 4 con GDScript. Mapas con TileMap de 16x16, cámara que sigue al jugador, movimiento con WASD.
- **Datos aparte:** criaturas, ataques y objetos en archivos de datos, para ajustar el equilibrio sin tocar código.
- **Sistema de marcas** para los secretos ("habló con la estatua 3 veces", "vio la botella") que los mapas consultan.
- **Pixel art** con Pixelorama o LibreSprite (gratis). Las primeras versiones, con formas simples.
- **Repositorio aparte** de la Guarida.

## 8. Qué es seguro y qué no, si algún día se enseña

- **Para ti, en tu PC, no hay problema.** El riesgo aparece si algún día **se publica o se comparte**.
- Las **reglas de un juego** (turnos, capturar, equipo de criaturas) no se pueden proteger como tal, pero **sí** los **nombres, dibujos,
  música y personajes**. Todo lo nuestro es original, así que va bien.
- Ojo con las **patentes**: que yo sepa, hay empresas grandes de este género que han demandado por patentes de mecánicas muy parecidas
  a otros juegos de capturar criaturas. Por eso conviene que **nuestro combate y nuestra captura sean distintos** de la fórmula clásica.
  No soy abogado: si el juego llega a mostrarse en público, habría que consultarlo antes.
- Por eso las clases propias (arriba), una forma de "ganarse" a las criaturas que no sea tirar una bola, y evoluciones a nuestro modo.

## 9. Plan por fases

0. **Preparar:** instalar Godot y un personaje que camina con WASD por un mapa pequeño.
1. **Un combate por turnos** completo con 2 criaturas.
2. **Hacerse amigo de criaturas** (captura a nuestra manera), equipo e inventario.
3. **Primer pueblo + ruta + primera guarida.** Ya se puede jugar un rato.
4. **Sistema de secretos y hora real.** Primer secreto: la estatua.
5. A partir de aquí: más zonas, más criaturas, los legendarios uno a uno.

> Son **meses** a ratos. Mejor una versión pequeña y redonda (una región corta con 2 o 3 secretos) que una enorme a medias.

## 10. Cosas por decidir

- ¿Vista **desde arriba** (recomendada) o **de lado**?
- ¿Cómo se **ganan** las criaturas, si no es con una bola? (amistad con comida, retos, ritmo…)
- ¿Seguimos con **la madre del cíclope** como historia, o algo más ligero?
- ¿Tono **tierno** o con algo de **oscuridad** a lo Hollow Knight?
- ¿Nombre? Mientras tanto: **"Guarida"**.
`;

export const DOCS: Doc[] = [
  { slug: "juego", title: "El juego: idea base", emoji: "🎮", summary: "Exploración con WASD y combate por turnos: clases propias, 3 iniciales, secretos, música y plan.", updated: "2026-12-12", body: JUEGO },
];
