# Analítica

La analítica agrupa los datos de todas las sucursales del restaurante. Los periodos terminan el último día completo en UTC; el resumen de fidelización usa los últimos 30 días completos.

| Métrica                  | Significado                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| Visitas a la carta       | Veces que se abrió la carta, no personas únicas.                                           |
| Desde el QR              | Porcentaje de visitas que llegaron escaneando el QR.                                       |
| Platos vistos por visita | Media de platos abiertos por visita a la carta.                                            |
| Contactos                | Toques en llamar, WhatsApp, mapa o redes.                                                  |
| Visitas con sello        | Visitas registradas al sumar sellos con el código del local.                               |
| Clientes nuevos          | Clientes que sellaron por primera vez en el periodo.                                       |
| Clientes que repiten     | Visitas con sello de clientes que ya habían venido.                                        |
| Tarjetas con uso (30 d)  | Clientes con al menos una visita con sello en los 30 días anteriores al final del periodo. |
| Tasa de repetición       | Porcentaje de clientes con dos o más visitas con sello en el periodo.                      |

## Pedidos para recoger

Aparece cuando alguna sucursal tiene acceso a pedidos. Sale de los pedidos reales en D1, sin contar los que esperan el pago.

| Métrica                 | Significado                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| Pedidos                 | Pedidos recibidos, sea cual sea su resultado.                                                    |
| Ventas y pedido medio   | Importe de los pedidos recogidos y su media.                                                     |
| Tiempo hasta aceptar    | Mediana entre recibir y aceptar un pedido.                                                       |
| Compradores que repiten | Emails que ya habían pedido antes.                                                               |
| Embudo (estimado)       | Cargas de página que añadieron un plato, abrieron el pedido y empezaron a pagar. Es orientativo. |

## Cómo llegan los datos

1. `track` (`apps/web/src/lib/analytics.ts`) envía cada evento a `/menu-events` con `sendBeacon`: sin cookies ni identificador de visitante.
2. El Worker de la web lo valida y lo escribe en Workers Analytics Engine (`qmenut_events`), con el host de la petición como índice.
3. El cron diario (`roll-up-analytics.ts`) lee los eventos con el binding `ANALYTICS_SQL` y suma los tres últimos días en `analytics_daily`, según el día local del restaurante. Analytics Engine solo guarda tres meses.

Los bindings existen solo en producción: en local y E2E no se guarda nada, y los hosts demo (`*.dev.qmenut.app`) tampoco escriben eventos ni reciben el digest.

Añadir un evento: su nombre en `MENU_EVENTS` y una llamada a `track`. Llega a `analytics_daily` sin migración.
