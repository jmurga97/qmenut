import { Button } from "@jmurga97/components";
import { useRef } from "react";

import { whatsapp } from "../../lib/markets";

const SUPPORT_LINK = whatsapp("Hola, tengo una sugerencia sobre QMenut.");

// Plain-language summary of the free plan, shown before the terms checkbox. Not a substitute for full legal terms.
const TERMS: [title: string, body: string][] = [
  [
    "Qué incluye",
    "Una carta digital con una plantilla fija, un local, tu logo y tu foto de portada, en una dirección tunombre.qmenut.app y con el sello «Hecho con QMenut».",
  ],
  [
    "Gratis mientras podamos",
    "Queremos mantener el plan gratuito todo el tiempo posible, pero no es un compromiso de por vida. Podemos cambiar qué incluye, sus límites o su precio. Si lo hacemos, te avisamos por correo con al menos 30 días de antelación y puedes darte de baja o cambiar de plan.",
  ],
  [
    "Si QMenut deja de prestar servicio",
    "Tu plan termina con el servicio. Te avisaremos con al menos 30 días para que puedas guardar tu carta.",
  ],
  [
    "Sin soporte",
    "El plan gratuito no incluye soporte personalizado. Leemos tus sugerencias con gusto, pero sin plazos de respuesta. La ayuda por WhatsApp está en el plan Business.",
  ],
  [
    "Sin garantía de disponibilidad",
    "Hacemos lo posible para que tu carta esté siempre en línea, pero en el plan gratuito no garantizamos un tiempo mínimo de funcionamiento.",
  ],
  [
    "Tu carta es tu responsabilidad",
    "Tú decides y revisas lo que publicas: platos, precios y alérgenos. Debes tener derecho a usar tu logo y tus fotos. Nos das permiso para mostrarlos en tu carta.",
  ],
  [
    "Uso correcto",
    "Una cuenta por restaurante y solo para negocios reales. Podemos suspender cuentas falsas, que publiquen contenido ilegal o engañoso, o que abusen del servicio.",
  ],
  [
    "Cuentas sin uso",
    "Si tu carta sigue vacía 90 días después de crearla, o la cuenta no tiene actividad en 12 meses, podemos darla de baja. Te avisamos antes por correo.",
  ],
  [
    "Tu dirección",
    "La dirección tunombre.qmenut.app es nuestra y te la prestamos mientras uses QMenut. Podemos retirarla si infringe una marca o confunde a los clientes.",
  ],
  [
    "Tus datos",
    "Guardamos tu nombre, correo y teléfono para darte acceso, avisarte de cambios en el servicio y ayudarte si lo pides. Solo te enviamos novedades si lo aceptas. No vendemos tus datos. Puedes pedir verlos, corregirlos o borrarlos cuando quieras.",
  ],
  ["Darte de baja", "Puedes cerrar tu cuenta cuando quieras, sin coste. Pídelo desde el panel o escríbenos."],
];

/** Opens the free-plan terms in a native modal dialog. */
export function TermsDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="signup-terms-open" onClick={() => dialog.current?.showModal()} type="button">
        Leer las condiciones
      </button>
      <dialog aria-labelledby="signup-terms-title" className="signup-terms" ref={dialog}>
        <h2 id="signup-terms-title">Condiciones del plan gratuito</h2>
        <dl>
          {TERMS.map(([title, body]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{body}</dd>
            </div>
          ))}
        </dl>
        <p>
          ¿Dudas o sugerencias?{" "}
          <a href={SUPPORT_LINK} rel="noreferrer" target="_blank">
            Escríbenos por WhatsApp
          </a>
          .
        </p>
        <Button onClick={() => dialog.current?.close()} type="button">
          Entendido
        </Button>
      </dialog>
    </>
  );
}
