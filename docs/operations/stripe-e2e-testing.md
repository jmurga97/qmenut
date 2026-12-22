# Pruebas end to end con Stripe: pickup y Club

Guía manual para probar en **development** (`--env development`, Stripe en modo test) los dos flujos que cobran
al cliente a través de la cuenta Connect del restaurante: pedidos para recoger (pickup) y Club. La E2E de
Playwright no los cubre: usa el pago simulado y nunca llama a Stripe.

Tenant de pruebas: **Nisia (clon)**, `https://nisia.dev.qmenut.app`. Es una copia de la carta, fotos, tema y
horario de `nisiacafeteria.com` con IDs nuevos y datos legales de prueba; no tiene clientes ni referencias de
Stripe de producción. Se recrea desde `../qmenut-ops/intakes/nisia-dev` (ver el final).

| Qué          | Dónde                                                                       |
| ------------ | --------------------------------------------------------------------------- |
| Menú público | `https://nisia.dev.qmenut.app`                                              |
| Admin        | `https://admin.dev.qmenut.app`, `nisia-dev-owner@example.com`, OTP `000000` |
| Lab          | `https://lab.dev.qmenut.app` (Cloudflare Access)                            |
| Stripe       | Dashboard en **modo test**, cuenta de la plataforma qmenut                  |

## 1. Preparación (una vez por entorno)

### 1.0 Host del clon

Cloudflare › Workers & Pages › `qmenut-web-dev` › Settings › Domains & Routes › **Add › Custom domain**:
`nisia.dev.qmenut.app`. Espera al certificado (1–2 min) y abre el menú.

### 1.1 Stripe (modo test)

1. Connect activado en modo test, con perfil de plataforma y branding ([Deployment › Stripe](deployment.md#stripe),
   paso 4). Sin esto, "Conectar Stripe" en el admin falla.
2. Developers › Webhooks › **Add endpoint**:
   - URL: `https://api.dev.qmenut.app/webhooks/stripe-connect`
   - **Listen to: Events on Connected accounts** (no "Your account").
   - Eventos:
     - `checkout.session.completed`, `checkout.session.expired` (pickup y alta en el Club)
     - `account.updated`, `account.application.deauthorized` (estado de la cuenta del restaurante)
     - `customer.subscription.updated`, `customer.subscription.deleted` (Club: renovación, impago, baja)
3. Copia el signing secret (`whsec_…`) y guárdalo en el Worker:

   ```bash
   bun run --cwd apps/api wrangler secret put STRIPE_CONNECT_WEBHOOK_SECRET --env development
   ```

   Sin este secreto el pago online de pickup queda apagado (`paymentAccount` devuelve `null`). El Club sí
   permite pagar, pero sin webhook no se entera de bajas ni impagos.

### 1.2 Email del pase del Club

El pase llega por email con la plantilla `club-pass` de `ming-email-worker` (rama `feat/club-pass`). Ese Worker
es **compartido con producción**: despliégalo cuando la rama esté mergeada, y siempre antes que la API. Sin él,
el alta funciona igual (Stripe redirige al pase), pero "Reenviar mi pase" no envía nada y el fallo queda en
Sentry.

### 1.3 Restaurante

1. Admin › **Billing** › "Conectar Stripe". Completa el onboarding de Stripe con datos de prueba (teléfono
   `000 000 0000`, código SMS `000000`, IBAN de prueba `ES0700120345030000067890`, documento "test document").
   Vuelve al admin hasta que la tarjeta diga **conectada**. Si queda pendiente, abre de nuevo el enlace.
2. Lab › Suscripciones › fila de Nisia (clon):
   - **Pedidos**: concede el acceso a la sucursal.
   - **Club**: activa el interruptor (solo restaurantes de España).
3. Admin › **Pedidos › Ajustes**: activa "Aceptar pedidos para recoger", marca **Pago online** (aparece solo con
   la cuenta conectada y el secreto del paso 1.1) y, si quieres, "Paga al recoger". Guarda.
4. Admin › **Fidelización › Club**: crea un plan, por ejemplo "Café diario", 1 café al día, 25 €.

Comprueba: en el menú aparecen el botón de pedir y la pestaña **Club**. El horario del clon es el de Nisia
(lun–sáb mañanas, hora de Madrid); fuera de horario pickup no acepta pedidos.

## 2. Tarjetas de prueba

| Tarjeta               | Resultado                                  |
| --------------------- | ------------------------------------------ |
| `4242 4242 4242 4242` | Pago correcto                              |
| `4000 0025 0000 3155` | Pide 3-D Secure; acepta el reto            |
| `4000 0000 0000 9995` | Rechazada (fondos insuficientes)           |
| `4000 0000 0000 0341` | Se guarda pero falla en el siguiente cobro |

Cualquier fecha futura, cualquier CVC, cualquier código postal.

## 3. Pickup con pago online

Abre el menú en una ventana y el admin (**Pedidos**) en otra.

| #   | Caso                    | Pasos                                                     | Esperado                                                                                                                                                                                                                                                                                             |
| --- | ----------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Pagar, aceptar, recoger | Añade platos, /pedido, pago online, `4242…`               | Vuelve a `/pedido/<token>`: "Pago retenido: se cobrará cuando el local acepte". El pedido aparece en el admin con el siguiente número del día (los pagos abandonados no gastan número). Aceptar → Stripe lo **captura**, con una comisión de aplicación del 4 %, y la web dice "Pagado con tarjeta". |
| P2  | 3-D Secure              | Igual que P1 con `4000 0025 0000 3155`                    | Reto 3DS, después igual que P1                                                                                                                                                                                                                                                                       |
| P3  | Tarjeta rechazada       | `4000 0000 0000 9995`                                     | Se queda en Checkout; ningún pedido llega al admin                                                                                                                                                                                                                                                   |
| P4  | Abandonar Checkout      | Cierra la pestaña de Stripe                               | El pedido no llega al admin. El menú muestra "Pago sin completar" (sin número) hasta que la sesión expira (≥30 min) y el pedido se borra.                                                                                                                                                            |
| P4b | Volver sin pagar        | En Checkout, flecha "atrás" de Stripe                     | `/pedido/<token>` muestra "Pago sin completar" con **Retomar pago** (vuelve a la misma sesión) y **Descartar**. El carrito queda vacío mientras tanto. Descartar → sesión **expired** en Stripe, el pedido desaparece y los platos vuelven al carrito, sin duplicarse.                               |
| P5  | Rechazar                | P1, pero rechaza en el admin                              | PaymentIntent **canceled**; retención liberada, sin cargo. La web dice "No se te ha cobrado nada".                                                                                                                                                                                                   |
| P6  | Cancelar el cliente     | Pagar y cancelar desde `/pedido/<token>` antes de aceptar | Pide confirmación ("Liberaremos la retención de tu tarjeta"). PaymentIntent **canceled**; la web dice "No se te ha cobrado nada". En el admin queda plegado en **Hoy**, no en las columnas                                                                                                           |
| P7  | Cancelar tras aceptar   | P1, aceptar y después cancelar en el admin                | **Refund** completo en Stripe, también de la comisión; email al cliente. La web dice "Te devolvemos" con el importe.                                                                                                                                                                                 |
| P8  | Webhook repetido        | Stripe › evento `checkout.session.completed` › Resend     | Ni pedido, ni email, ni notificación duplicados                                                                                                                                                                                                                                                      |
| P9  | Cuenta desconectada     | Stripe › cuenta conectada › desconectar qmenut            | "Pago online" desaparece; pedir con pago online da error                                                                                                                                                                                                                                             |

Dónde mirar: Stripe › **Connected accounts** › la cuenta de Nisia › Payments. Los cargos van en la cuenta del
restaurante (direct charges), no en la de la plataforma.

## 4. Club

Usa un email tuyo de pruebas (puedes usar alias `+club1`, `+club2`).

| #   | Caso                            | Pasos                                                                                    | Esperado                                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1  | Alta                            | Pestaña Club, elige plan, email, acepta condiciones, `4242…`                             | Checkout muestra el texto de condiciones y solo tarjeta, Apple Pay/Google Pay y Link (sin Klarna, Revolut Pay ni Amazon Pay). Vuelve a `/club/pase?session_id=…`, muestra el pase y lo guarda en el navegador. Volver a `/club` muestra "Ver mi pase" como botón principal y el alta plegada en "Unirme con otro email". |
| C2  | Socio en el admin               | Admin › Club                                                                             | El socio aparece **Activo** con su fecha de renovación                                                                                                                                                                                                                                                                   |
| C3  | Canjear                         | En el pase, introduce el código del local (Admin › Resumen o Fidelización › Operaciones) | Animación de confirmación con reloj; "te quedan" baja a 0                                                                                                                                                                                                                                                                |
| C4  | Agotado                         | Canjear otra vez el mismo día                                                            | El pase muestra 0 y, en lugar de "Canjear", "Siguiente {producto}: mañana" (plan diario) o "…: el {fecha de renovación}" (mensual)                                                                                                                                                                                       |
| C5  | Deshacer                        | Admin › Club › Canjes de hoy › Deshacer                                                  | El pase vuelve a mostrar 1 disponible                                                                                                                                                                                                                                                                                    |
| C6  | Código incorrecto               | Código de 4 cifras inventado                                                             | "Código incorrecto"; con más de 5 intentos por minuto, "Demasiados intentos"                                                                                                                                                                                                                                             |
| C7  | Segunda alta con el mismo email | Repetir C1 con el mismo email                                                            | La web dice que ya eres socio y ofrece reenviar el pase                                                                                                                                                                                                                                                                  |
| C8  | Cancelar                        | En el pase, "Cancelar membresía" y confirma                                              | Stripe: suscripción con _cancel at period end_. El pase sigue activo hasta la fecha y ofrece reanudar.                                                                                                                                                                                                                   |
| C9  | Reanudar                        | En el pase, reanudar                                                                     | Stripe: se quita la cancelación programada                                                                                                                                                                                                                                                                               |
| C10 | Baja inmediata desde Stripe     | Stripe › suscripción › Cancel immediately                                                | Webhook `customer.subscription.deleted`: el socio pasa a cancelado y el pase deja de canjear                                                                                                                                                                                                                             |
| C11 | Reenviar pase                   | En `/club`, "¿Ya eres socio?", tu email                                                  | Llega un email con un enlace nuevo; el enlace anterior deja de funcionar (requiere el paso 1.2)                                                                                                                                                                                                                          |
| C12 | Otro dispositivo                | Abre el enlace del email en otro navegador                                               | El pase carga; el enlace se quita de la barra de direcciones                                                                                                                                                                                                                                                             |
| C13 | Plan archivado                  | Admin › Club › Archivar                                                                  | Desaparece de `/club` (sin planes, `/club` dice que no está disponible); los socios siguen                                                                                                                                                                                                                               |
| C14 | Club apagado                    | Lab › Club off                                                                           | La pestaña Club desaparece; `/club` dice que no está disponible                                                                                                                                                                                                                                                          |

Impago (`past_due`): necesita una renovación fallida, que en modo test solo se provoca con un
[test clock](https://docs.stripe.com/billing/testing/test-clocks), y Checkout no los usa. Para probarlo, crea
la suscripción en el dashboard de la cuenta conectada con un cliente con test clock y la tarjeta `…0341`, y añade
a la suscripción la metadata `kind=club`, `planId`, `host`, `locale`, igual que la que crea Checkout. Opcional
antes de producción.

## 5. Recrear el clon de Nisia

Desde `../qmenut-ops` (no copia nada de la D1 de producción):

```bash
bun run onboard nisia-dev --dry-run
```

```bash
bun run onboard nisia-dev
```

`onboard` publica la carta y los datos del local, sin fotos. En el clon actual, las URLs públicas de
`media.qmenut.app` de las fotos, el logo y la foto del local, además del horario y el tema, se copiaron después
desde producción con lecturas de solo lectura. Si recreas el clon, súbelas desde el admin. El host
`nisia.dev.qmenut.app` es un Custom Domain de `qmenut-web-dev`.

Para borrarlo (sin `--force` solo enseña el plan):

```bash
bun run tenant:delete -- --host nisia.dev.qmenut.app --remote --env development --force
```
