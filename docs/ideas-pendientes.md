# Ideas pendientes de la Guarida

## Cuenta compartida (probablemente 2027)
Idea de Brandon: cada persona lleva **sus finanzas aparte** (privadas) y, además, existe una **cuenta compartida** a la que se invita
a Emma y donde se mete dinero para ahorrar juntos.

Cómo encajaría con lo que hay:
- Hoy Finanzas va por *hogar*: todos los miembros de un hogar ven todas las cuentas (`fin_members`: un usuario → un hogar). Por eso al crear
  usuarios la casilla «compartir» está **desmarcada** por defecto: marcarla enseña todas las cuentas del administrador.
- Propuesta: cada usuario tiene su hogar privado + puede pertenecer a un **hogar compartido** («pareja»). Finanzas tendría un selector
  «Mis cuentas | Compartida». Las aportaciones se apuntan como traspasos (de la cuenta propia a la compartida), sin contar como gasto.
- Cambios: permitir varios hogares por usuario (hoy la clave es solo `username`), selector en la interfaz, y en el panel del administrador
  «crear hogar compartido» e invitar (añadir miembro). La lista de la compra y la despensa irían al hogar compartido.
- La salud, entrenos y comidas siguen siendo siempre privadas por usuario.

## Otras
- Coach financiero/Comidas ya hechos; pendientes: caducidades en la despensa, avisos al móvil (necesita servidor), Oura de Emma.
