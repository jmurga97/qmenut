import { InlineMessage, StatusText } from "@jmurga97/components";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { trpc } from "~/lib/trpc";
import { usd } from "~/shared/fields";

import { JoinForm } from "./join-form";

export function OfferPage() {
  const offer = useQuery(trpc.referrals.offer.queryOptions());

  if (!offer.data) {
    return offer.error ? (
      <InlineMessage message="No pudimos cargar la oferta. Recarga la página." tone="error" />
    ) : (
      <StatusText label="Cargando oferta…" tone="info" />
    );
  }

  const reward = usd(offer.data.rewardCents);

  return (
    <>
      <header className="ming-page-header">
        <div className="ming-page-header__title">
          <p className="ming-eyebrow">QMenut Referidos</p>
          <h1>{`Gana ${reward} por cada restaurante que nos presentes`}</h1>
          <p>
            QMenut le da a cada restaurante su carta, reservas y fidelización en su propia web. Si conoces uno al que le
            sirva, preséntanoslo.
          </p>
        </div>
      </header>
      <section aria-labelledby="how-title" className="ming-section">
        <h2 className="ming-section__title" id="how-title">
          Cómo funciona
        </h2>
        <ol className="ref-steps">
          <li>Nos presentas el restaurante con este formulario y confirmas tu correo.</li>
          <li>Lo contactamos y le mostramos QMenut.</li>
          <li>{`Si contrata QMenut Business anual, te pagamos ${reward} por Pago Móvil.`}</li>
        </ol>
      </section>
      <section aria-labelledby="rules-title" className="ming-section">
        <h2 className="ming-section__title" id="rules-title">
          Condiciones
        </h2>
        <ul className="ref-rules">
          <li>{`Sin límite de restaurantes: tu recompensa de ${reward} se mantiene para cada uno.`}</li>
          <li>Califica QMenut Business pagado por un año: $39 al mes, $468 al año.</li>
          <li>Pagamos una recompensa por restaurante nuevo, a quien lo presentó primero.</li>
          <li>
            Pagamos en bolívares por Pago Móvil a la tasa del día. Te pedimos tus datos de pago cuando aprobamos tu
            primer referido.
          </li>
        </ul>
      </section>
      <section aria-labelledby="form-title" className="ming-section">
        <div>
          <h2 className="ming-section__title" id="form-title">
            Presenta un restaurante
          </h2>
          <p className="ming-section__description">
            ¿Ya participas? <Link to="/acceso">Entra con tu correo</Link> para ver tus referidos.
          </p>
        </div>
        <JoinForm />
      </section>
    </>
  );
}
