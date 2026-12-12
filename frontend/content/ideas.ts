// Cuaderno de ideas: pequeños documentos que se leen dentro de la Guarida (Markdown).
// Para añadir uno: otra entrada en DOCS. Evita las comillas invertidas dentro del texto.

export type Doc = { slug: string; title: string; emoji: string; summary: string; updated: string; body: string };

const JUEGO = `
# Juego de criaturas: la idea base

> Borrador del 12-12-2026. Un juego 2D por turnos en **Godot 4**, 100 % original (nombres, bichos, mapas y música propios),
> pensado para hacerse poco a poco en el PC y cuidar sobre todo **los secretos**.

## 1. Dónde está el cariño

Lo que más te gusta de aquel tipo de juegos no es el combate, es **descubrir cosas que nadie te cuenta**: la cueva que no sabías que
existía, la isla que solo aparece de aquella manera, la casa encantada. Así que el diseño parte de ahí:

- Cada mapa tiene **al menos un secreto** (un camino oculto, un objeto, un personaje que solo sale a cierta hora).
- Los legendarios **no son un jefe final más**: se encuentran, se merecen y casi siempre tienen una historia pequeña detrás.
- La **música** cuenta lo mismo que el mapa: cada región tiene su tema y los secretos tienen el suyo, más callado y raro.

## 2. Tres conceptos para elegir

| | Concepto | Tono | Por qué sí |
|---|---|---|---|
| **A** | **La Guarida** — eres aprendiz de *vigía*: cuidas guaridas donde viven los monstruos del Valle Hondo | Cálido, con humor, un poco de misterio | Conecta con el cíclope de la app y con todo lo que ya has dibujado |
| **B** | **Ecos** — las criaturas son recuerdos de la gente que cobran forma | Melancólico, bonito | Muy buena banda sonora, pero más difícil de explicar a jugadores nuevos |
| **C** | **Marea** — archipiélago donde el mar cambia el mapa con la hora real | Aventurero | Muchos secretos por mareas, pero más trabajo de mapas |

**Mi recomendación: A.** Mismo mundo que la app, mascota ya diseñada (el cíclope puede ser el compañero inicial o un secreto muy tuyo)
y encaja con lo de las *guaridas* como mazmorras.

## 3. Cómo sería el juego (concepto A)

- **Región:** el *Valle Hondo*, con 8 *guaridas* (en lugar de gimnasios): cada una la protege un *vigía* con su especialidad.
- **Criaturas:** unas 60-80 para empezar en una versión pequeña. Se capturan en la hierba, las cuevas y el agua.
- **Naturalezas (tipos):** diez propias — *Brasa, Marea, Raíz, Rayo, Escarcha, Roca, Niebla, Sombra, Luz, Hierro* — con sus ventajas y
  desventajas. Los nombres y los dibujos son nuestros: nada de copiar bichos existentes ni sus nombres.
- **Combate:** por turnos, con 4 ataques por criatura, estados y objetos. Datos en archivos para poder ajustar sin tocar el código.
- **Ritmo:** pueblo de inicio → ruta → primera guarida → pueblo mayor… y a partir de la mitad del juego se abren los secretos grandes.

## 4. Secretos y legendarios (originales)

Inspirados en lo que te gusta, pero con otra identidad:

1. **Los Tres Vigías de los Sentidos** (el trío de los lagos): tres guardianes, uno por lago —
   *el Oído* (lago del Silencio), *la Vista* (lago del Espejo, un enorme cíclope de agua: guiño a la mascota) y *el Tacto* (lago de la Bruma).
   Cada uno exige algo distinto para dejarse ver (silencio absoluto, un reflejo a cierta hora, un objeto olvidado).
   Al reunir a los tres se abre el camino a la cueva del siguiente.
2. **Alba y Ocaso** (el dúo de la cueva profunda): dos criaturas antiguas que viven bajo la montaña. La cueva solo se abre
   **al amanecer o al anochecer de verdad** (hora real del PC) y, según cuál de las dos despiertes, cambia el final de la cueva.
3. **La Isla Bajamar** (el secreto de la isla): solo aparece en el mapa en los días de marea más baja del calendario
   (calculado por la fecha real). Dentro vive el *Visitante*, una criatura de cristal caída de un cometa.
4. **La Casa del Páramo** (la casa encantada): de noche, con un objeto raro (*el farol viejo*) y hablando con el fantasma del pozo.
   Dentro duerme el *Insomnio*, una criatura de pesadilla que **solo se puede conseguir una vez por partida** (como un evento de los de antes).
5. **Pequeños huevos de Pascua:** una estatua del cíclope que reacciona si le hablas tres veces; un mensaje en una botella que
   apunta a una coordenada; un PNJ que recuerda lo que hiciste hace días; códigos para escribir en un cartel que cambian el color de una criatura.

> Idea loca opcional: conectar el juego con la Guarida real. Los **pasos del reloj** o un entreno podrían darte energía dentro del juego.

## 5. Música

- Un **tema por región** y una versión más tranquila para la noche (el mismo tema, otros instrumentos).
- **Leitmotiv** de los legendarios: una melodía corta que sale distinta en cada uno, para que al oírla sepas que "aquí hay algo".
- Godot 4.3 tiene música interactiva (cambia de capa sin cortes), ideal para pasar de explorar a combatir.
- Herramientas gratuitas para componer: **LMMS**, **BeepBox** (en el navegador, muy fácil para empezar), **Furnace** o **FamiStudio** (sonido de consola clásica).
- Mejor componer lo propio o usar música con licencia libre (CC0). No copiar melodías de otros juegos, ni de oído.

## 6. Cómo se hace por dentro

- **Motor:** Godot 4 con GDScript. Mapas con TileMap (casillas de 16x16), cámara que sigue al jugador.
- **Datos:** criaturas, ataques y objetos como archivos de datos, no escritos a mano en el código.
- **Secretos:** un sistema sencillo de *marcas* ("ha hablado con la estatua 3 veces", "ha visto la botella") que los mapas consultan.
- **Dibujo:** Pixelorama o LibreSprite (gratis) para el pixel art; las primeras versiones pueden usar formas simples y ya vendrá el arte.
- **Repositorio aparte**, no dentro de la app. Los archivos grandes (imágenes, música) por separado.

## 7. Plan realista por fases

0. **Preparar:** instalar Godot, un personaje que camina por un mapa pequeño.
1. **Combate:** dos criaturas, cuatro ataques, un combate completo.
2. **Capturar y equipo:** capturar, guardar, objetos, subir de nivel.
3. **Primer pueblo + ruta + primera guarida.** Aquí ya se puede jugar un rato.
4. **Sistema de secretos y de la hora real.** Primer secreto de verdad (la estatua).
5. A partir de aquí: más mapas, más criaturas, los legendarios uno a uno.

> Un juego así son **meses** de trabajo a ratos. Mejor una versión pequeña y redonda (1 región corta con 2-3 secretos) que una enorme a medias.

## 8. Cosas que tienes que decidir tú

- ¿Concepto **A**, **B** o **C**? (o una mezcla)
- ¿Tono: más **tierno** o más **oscuro**?
- ¿Dibujo estilo **GBA** (pequeño y detallado) o algo más **moderno** y limpio?
- ¿Solo para ti o algún día para compartir con Emma y amigos? (cambia lo que hay que cuidar con los derechos)
- ¿Nombre provisional? Mientras tanto: **"Guarida"**.
`;

export const DOCS: Doc[] = [
  { slug: "juego", title: "El juego: idea base", emoji: "🎮", summary: "Concepto, legendarios y secretos originales, música y plan por fases.", updated: "2026-12-12", body: JUEGO },
];
