import { Checkbox, Field, Input } from "@jmurga97/components";

import { TermsDialog } from "./signup-terms";
import { Turnstile } from "./signup-widgets";

export type Country = "ESP" | "VEN";

export interface Draft {
  name: string;
  country: Country;
  slug: string | null;
  ownerName: string;
  email: string;
  phone: string;
  terms: boolean;
  marketing: boolean;
  token: string | null;
  code: string;
}

export interface StepProps {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
}

// The country comes from the market page the visitor signs up on.
// eslint-disable-next-line react/only-export-components -- Astro reloads the whole island.
export const COUNTRIES: Record<Country, { prefix: string }> = {
  VEN: { prefix: "+58" },
  ESP: { prefix: "+34" },
};

export function RestaurantStep({
  draft,
  update,
  slug,
  host,
  problem,
}: StepProps & { slug: string; host: string | null; problem: string | null }) {
  return (
    <>
      <Field label="Nombre del restaurante" required>
        <Input
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the first field of each step the visitor just opened.
          autoFocus
          maxLength={80}
          minLength={2}
          onValueChange={(name) => update({ name })}
          required
          value={draft.name}
        />
      </Field>
      <Field
        error={problem}
        hint={host && !problem ? `Tu web: https://${host}` : "Tu web en qmenut.app"}
        invalid={Boolean(problem)}
        label="Subdominio"
        required
      >
        <div className="signup-slug">
          <Input
            maxLength={40}
            onValueChange={(value) => update({ slug: value.toLowerCase() })}
            required
            value={slug}
          />
          <span>.qmenut.app</span>
        </div>
      </Field>
    </>
  );
}

export function AccountStep({ draft, update }: StepProps) {
  return (
    <>
      <Field label="Tu nombre" required>
        <Input
          autoComplete="name"
          maxLength={80}
          minLength={2}
          onValueChange={(ownerName) => update({ ownerName })}
          required
          value={draft.ownerName}
        />
      </Field>
      <Field hint="Te enviaremos un código para entrar. Sin contraseña." label="Correo" required>
        <Input
          autoComplete="email"
          onValueChange={(email) => update({ email })}
          required
          type="email"
          value={draft.email}
        />
      </Field>
      <Field hint="Para ayudarte por WhatsApp si lo necesitas." label="Teléfono" required>
        <div className="signup-slug">
          <span>{COUNTRIES[draft.country].prefix}</span>
          <Input
            autoComplete="tel-national"
            inputMode="tel"
            onValueChange={(phone) => update({ phone })}
            pattern="[\d\s]{7,15}"
            required
            value={draft.phone}
          />
        </div>
      </Field>
      <Checkbox
        checked={draft.terms}
        label="Acepto las condiciones del plan gratuito y el tratamiento de mis datos."
        onCheckedChange={(value) => update({ terms: value })}
        required
      />
      <TermsDialog />
      <Checkbox
        checked={draft.marketing}
        label="Quiero recibir novedades y consejos de Qmenut (opcional)."
        onCheckedChange={(value) => update({ marketing: value })}
      />
      <Turnstile onToken={update} />
    </>
  );
}

export function CodeStep({ draft, update }: StepProps) {
  return (
    <Field hint={`Lo enviamos a ${draft.email}. Caduca en 5 minutos.`} label="Código de 6 dígitos" required>
      <Input
        autoComplete="one-time-code"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- the first field of each step the visitor just opened.
        autoFocus
        inputMode="numeric"
        maxLength={6}
        onValueChange={(value) => update({ code: value.replaceAll(/\D/g, "") })}
        pattern="\d{6}"
        required
        value={draft.code}
      />
    </Field>
  );
}
