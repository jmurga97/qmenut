# Competencia: Wink by Yummy (Venezuela)

Revisión del 9 de diciembre de 2026: [usawink.com](https://usawink.com/), sus guías, términos,
[Wink POS](https://wink-pos.com/) y el checkout real de una tienda en producción
([cocosaltagua.winktienda.com](https://cocosaltagua.winktienda.com/productos)).

## Qué es Wink

Tienda online "llave en mano" de Yummy (la superapp de delivery líder en Venezuela). Promesa:
"todo tu negocio en línea en un solo lugar": tienda propia, cobros en USD y Bs., panel de
pedidos, delivery y un agente de IA por WhatsApp. Dicen tener más de 400 negocios.

| Pieza    | Qué incluye                                                                                                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tienda   | `tutienda.winktienda.com` o dominio propio, logo, colores, tipografía y banners, productos uno a uno o por Excel, pickup, delivery y pedidos programados, varias sedes según plan   |
| Cobros   | Pago Móvil **verificado automáticamente**, Zelle, transferencia, Binance, Zinli, efectivo, tarjetas, **Cashea** (cuotas), precios en USD con tasa BCV del día, **IGTF calculado**   |
| Panel    | Alerta sonora por pedido, app iOS/Android, estados del pago a la entrega, ventas, ticket promedio, top productos y clientes, cupones y campañas, roles admin / caja / desarrollador |
| Delivery | Flota propia (app de repartidor Android), **repartidor Yummy con un clic** (Mandaditos $2,90 / XL $4,60 / XXL $7,40 en el demo), zonas por mapa, km o tarifa fija, MRW / Zoom       |
| WhatsApp | "Wink GPT": responde 24 h, toma el pedido, manda el link de pago y lo deja en el panel; el equipo puede tomar la conversación. Solo plan Avanzado                                   |
| Wink POS | POS y sistema administrativo **gratis**: vuelto, inventario con documentos, caja, cuentas por cobrar/pagar, recibos 54/58/80 mm, tasa BCV automática, IGTF 3 %                      |

Alta self-serve en 7 pasos (`usawink.com/crear-tienda`): nombre, rubro (comida, moda, belleza,
tecnología, hogar, otro), ubicación, datos personales, correo + contraseña, código por correo,
**RIF y dirección fiscal**. Prueba de 5 días solo para configurar: la tienda no vende hasta pagar.

Clientes que muestran en la landing: AlQuadrado Pizza, Bonsai Sushi, Domino's, KFC, Plan-B,
Todo Carnes, Oceania, Cata Shop. **Sus referencias son casi todas restaurantes.**

## Checkout probado (Cocos Altagua)

Producto: 8 pack agua de coco, REF 29. El checkout vive en `pay.winktienda.com/<id>`, separado de
la tienda.

1. **Catálogo**: grilla de producto con precio "REF" (USD de referencia), botón Agregar que se
   convierte en contador, barra flotante "Ir al carrito".
2. **Carrito** lateral con subtotal → botón de checkout.
3. **Contacto**: correo obligatorio. Al escribirlo aparecen nombre, apellido, **cédula (V/E)** y
   teléfono +58. Opción "Iniciar sesión" para clientes recurrentes.
4. **Entrega**: Envío o Retiro.
   - Envío → "Entrega local". Dirección con **Google Places + mapa con pin** y validación de
     zona ("Sí entregamos aquí"), luego punto de referencia. El envío se calcula al momento
     (REF 4 → total REF 33).
   - Retiro → muestra la sede (Av. Lebrún, Caracas) con "Ver dirección"; el envío desaparece.
   - Cuándo: Inmediato o **Programado** (fecha + franja de 1 h).
5. **Cupón de descuento**, "¿Necesitas factura personalizada?" y "Contactar a soporte".
6. **Métodos de pago** activos en esta tienda: Zelle, Pago Móvil, Transferencia, Venmo,
   Efectivo en $, **Pago combinado** (repartir el total entre varios métodos). El resumen
   muestra "Pagas con: <método> REF 33".
7. Botón **"Completa tus datos"**: el siguiente paso (datos bancarios del comercio, referencia,
   verificación) solo se muestra con cédula y teléfono completos.

**Dónde me detuve y por qué.** No escribí una cédula ni un teléfono inventados: pueden ser los de
una persona real, y la cédula es un documento de identidad. Tampoco envié el pedido: es un
negocio real y un pedido con referencia de pago falsa le haría trabajar en balde. La API pública
del checkout (`api.winktienda.com/payment-system/all`) tampoco la consulté por fuera del
navegador. Para ver la pantalla de cada método hay que completar el paso 7 con tus datos reales
y parar antes de "Pagar"; en la siguiente sección está qué mirar.

Lo que muestra la landing (mock del checkout) para ese paso: Pago Móvil con etiqueta "Pago
automático" (banco 0105 Mercantil, cédula y teléfono enmascarados), tarjetas "Pago automático",
Zelle "Pago manual, en dólares, con comprobante", y una pantalla "Verificando pago… confirmando con
tu banco" que termina en "¡Pago recibido! Verificado automáticamente vía Pago Móvil". En la tienda
real el selector de Pago Móvil **no** muestra la etiqueta "automático"; no se puede confirmar si
esta tienda tiene la verificación automática activa sin el paso siguiente.

### Para terminar la prueba a mano

Por cada método, tras "Completa tus datos", anotar:

- Qué datos del comercio muestra (banco, teléfono, RIF, correo Zelle, wallet).
- Qué pide al cliente: referencia, banco emisor, teléfono emisor, captura del comprobante.
- Si verifica solo (spinner "Verificando…") o deja el pedido "por confirmar".
- Monto en Bs. a qué tasa, si suma IGTF en divisas, cuánto tiempo da para pagar.
- En Pago combinado: cómo reparte el total.

## Qmenut hoy frente a Wink

| Tema                 | Wink                                                | Qmenut                                                                                          |
| -------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Carta / catálogo     | Grilla de tienda genérica                           | Carta de restaurante: variantes, extras, alérgenos, horarios por menú, destacados, 6 plantillas |
| Pedidos              | Sí: pickup, delivery, programados                   | **No existe.** Planificado: pickup (`docs/plans/pickup/`) y delivery (`docs/plans/delivery/`)   |
| Pagos en línea VE    | 8 métodos, Pago Móvil automático, Cashea, combinado | **Ninguno.** Plan: pagar al retirar, luego "reportar pago", luego agregador de Pago Móvil       |
| Moneda               | USD con tasa BCV, IGTF                              | USD con precio en Bs. a la tasa que elige el restaurante; sin IGTF                              |
| Delivery             | Flota propia + Yummy con un clic + agencias         | No. Planificado: flota propia, tarifa fija, app nativa                                          |
| WhatsApp             | Agente IA (Avanzado, $0,30 por venta)               | `ming-msg-worker` en construcción (notificaciones)                                              |
| Fidelización         | Cupones y campañas                                  | **Puntos/sellos, solicitudes de sello, insights**                                               |
| Reservas             | No                                                  | **Sí** (rama `feat/reservations`)                                                               |
| Experiencia en salón | No (es tienda online)                               | **QR en mesa, carta imprimible, idiomas, PWA instalable, reseñas de Google**                    |
| POS / administración | Wink POS gratis                                     | No                                                                                              |
| Alta                 | Self-serve, 5 días sin vender, RIF obligatorio      | Self-serve demo de 14 días en `qmenut.app/empezar`, sin RIF                                     |
| Cliente final        | Correo + nombre + cédula + teléfono para comprar    | Plan: pickup sin cuenta de invitado (ADR 0011)                                                  |

## Pricing

Wink (precios en USD, **sin IVA 16 %**, se pagan en Bs. a tasa BCV):

| Plan     | Precio   | Con IVA | Sedes      | Notas                                                       |
| -------- | -------- | ------- | ---------- | ----------------------------------------------------------- |
| Básico   | $35/mes  | $40,60  | 1          | Tienda, cobros, panel, delivery, cupones, reportes          |
| Pro      | $100/mes | $116    | 2 a 5      | Igual que Básico                                            |
| Avanzado | A medida | —       | Sin límite | + Wink GPT ($0,30 por venta cerrada en WhatsApp), ejecutivo |
| Wink POS | Gratis   | —       | —          | Gancho de entrada                                           |

Costos aparte: envíos Yummy por uso, procesador de tarjetas por uso. "Sin comisión por venta" en
la landing, pero **los términos** describen cuatro tarifas: suscripción, **comisión sobre ventas**,
**tarifa fija por transacción de fondos asociados a la Cuenta Wink** y servicios adicionales.
Sin reembolsos; suspensión tras 3 cobros fallidos. Es decir: el plan publicado no cobra comisión,
pero el contrato deja la puerta abierta, y sugiere que algunos cobros pasan por una cuenta de Wink.

Qmenut Venezuela hoy:

| Concepto               | Precio                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Business               | $55/mes                                                                                                                  |
| Fundador público       | 39 USD/mes el primer año, primeros 100 Business (`FOUNDER_PRICE`, `docs/domains/billing.md`)                             |
| Beta (10 restaurantes) | 3 meses gratis, luego 348 USD/año (29/mes). También se llama "fundador" en `hoja-comercial-venezuela.md`: es otra oferta |
| Basic                  | €15 (definido para España; VE no tiene Basic publicado)                                                                  |
| Pedidos (propuesta)    | Pickup +€60, delivery €230 en total; ahora "por acuerdo, se activa desde Lab"                                            |

Comparación directa para un restaurante de una sede que quiere pedidos online:

| Opción                               | Mes    | Qué obtiene                                               |
| ------------------------------------ | ------ | --------------------------------------------------------- |
| Wink Básico                          | $40,60 | Tienda + 8 métodos de pago + delivery Yummy + panel y app |
| Qmenut Business + pickup (propuesta) | ~$115  | Carta, fidelización, reservas + pickup pagado al retirar  |
| Qmenut Business (sin pedidos)        | $55    | Carta, fidelización, reservas, idiomas, analytics         |

Con la propuesta actual, Qmenut con pedidos costaría casi tres veces Wink y ofrecería menos en
pagos y delivery. El add-on de €60 no se sostiene en Venezuela. Con el ajuste propuesto
(pickup incluido en Business, ver abajo), la fila del medio pasa a $55, o $39 con precio de
fundador.

## Conclusiones

1. **"Ellos son generalistas, yo soy nicho" es menos cierto de lo que parece.** Wink vende a
   cualquier rubro, pero sus casos y testimonios son pizzerías, sushi y cadenas de comida rápida.
   En pedidos online, Wink ya es una herramienta para restaurantes. Competir de frente en
   "tienda + cobro + delivery" es pelear contra Yummy con su flota, sus integraciones bancarias y
   su base de comercios.
2. **Donde Wink no está es en el salón.** No tiene carta QR de mesa, idiomas, reservas, programa
   de puntos ni reseñas. Su modelo es e-commerce: correo y cédula obligatorios para comprar. Qmenut
   ya cubre el salón y la relación con el cliente que vuelve. Ese es el posicionamiento:
   "Wink te trae el pedido de delivery; Qmenut llena tus mesas y hace que el cliente vuelva."
3. **Delivery se construye, con el salón como ventaja.** Decisión del grill del 9 de diciembre:
   Qmenut tendrá delivery con la flota del restaurante, tarifa fija y app nativa de repartidor
   ([plan 4](../plans/delivery/4-delivery.md)). No compite con los repartidores de Yummy: el
   restaurante usa los suyos, y el pedido nace en la misma carta que el comensal ya conoce.
4. **Pickup sigue teniendo sentido, pero ligero.** Pedir desde la carta para retirar o para la mesa,
   sin cuenta (ADR 0011), es un flujo más corto que el de Wink. Lo que hay que copiar del checkout
   de Wink: pago combinado, programado por franja, cupón en checkout, montos en REF con Bs. a la
   tasa del día, IGTF.
5. **Pagos: el orden del plan de Venezuela sigue siendo correcto**, ahora con referencia de
   mercado:
   - Primero "reportar pago" (referencia + banco) y confirmación manual en la bandeja: funciona con
     todos los rieles.
   - Luego Pago Móvil automático vía agregador (Pabilo tiene API y plugin de WooCommerce con
     verificación por webhook) con credenciales del restaurante. Es lo que hace que Wink se sienta
     "mágico" y lo que más vale replicar.
   - Cashea, tarjetas y Binance después; son procesadores con su propio costo.
6. **Pricing: no quedar por encima de Wink con pedidos.** Ajuste recogido en
   [plan-features.md](plan-features.md#ordering-in-venezuela):
   - Business sigue en 55 USD/mes y el fundador público en 39 USD/mes el primer año, al nivel de
     Wink Básico con IVA ($40,60).
   - Pickup con pago en persona o "pago reportado" incluido en Business, sin add-on (se sigue
     activando desde Lab por acuerdo).
   - Pago Móvil automático como add-on con precio según el costo por transacción del agregador.
   - Delivery: precio por decidir; la referencia es que Wink lo incluye en $35 + IVA.
   - Pendiente: la oferta de beta (29/mes) y la pública (39/mes) se llaman las dos "fundador";
     conviene renombrar una en la hoja comercial.
7. **Distribución: la ventaja de Yummy es real, la respuesta es otro canal.** Qmenut entra por la
   mesa: el QR lo ve cada comensal, no solo quien pide delivery. El programa de referidos
   (`apps/referrals`) y la demo self-serve son el canal; un argumento comercial claro es "lo que
   Wink no hace".

## Fuentes

- [usawink.com](https://usawink.com/), [crear tienda](https://usawink.com/crear-tienda),
  [guía tienda online](https://usawink.com/crear-tienda-online),
  [guía WhatsApp](https://usawink.com/automatizar-ventas-whatsapp),
  [guía administración](https://usawink.com/administrar-tu-negocio),
  [términos](https://usawink.com/terminos)
- [wink-pos.com](https://wink-pos.com/)
- [Tienda Cocos Altagua](https://cocosaltagua.winktienda.com/productos)
- [El Diario: Yummy lanza su Marketplace](https://eldiario.com/2025/08/08/yummy-lanza-marketplace-compra-venta-venezuela/)
- [Plugin Pabilo para WooCommerce](https://es-mx.wordpress.org/plugins/pabilo-payment-gateway-for-woocommerce/)
- Internos: `docs/plans/pickup/venezuela-payments.md` (rama `feature/stripe-connect`),
  `docs/sales/plan-features.md`, `docs/sales/hoja-comercial-venezuela.md`, `docs/domains/billing.md`
