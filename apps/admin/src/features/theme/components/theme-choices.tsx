import { buildQmThemeVars } from "@qmenut/ui/theme/apply-theme";
import { getPreset } from "@qmenut/ui/theme/presets";
import { QM_HEX_COLOR_PATTERN } from "@qmenut/ui/theme/tenant-theme-config";
import { useController, useFormContext, useWatch } from "react-hook-form";

import { i18n } from "~/lib/i18n";

import { NO_OVERRIDES, THEME_OPTIONS } from "../types";

import type { ThemeFormValues } from "../types";
import type { CSSProperties } from "react";

type ChoiceProps = {
  disabled?: boolean;
  label: string;
  name: `knobs.${string}` | `variants.${string}`;
  options: { id: string; label: string }[];
};

/** A segmented radio group for one knob or zone. Unset values show the preset's choice. */
export function ThemeChoice({ disabled, label, name, options }: ChoiceProps) {
  const { control } = useFormContext<ThemeFormValues>();
  const template = useWatch({ control, name: "template" });
  // eslint-disable-next-line typescript/no-unsafe-type-assertion -- `name` is a path inside knobs or variants
  const { field } = useController({ control, name: name as "knobs" });
  // eslint-disable-next-line typescript/no-unsafe-type-assertion -- the `name` type has exactly these two parts
  const [group, key] = name.split(".") as ["knobs" | "variants", string];
  const presetValue = (getPreset(template)[group] as Record<string, string>)[key];
  // eslint-disable-next-line no-restricted-syntax, typescript/no-unsafe-type-assertion -- `name` is a path inside knobs or variants, which the form can't type.
  const value = (field.value as unknown as string | undefined) ?? presetValue;
  return (
    <fieldset className="admin-theme-choice" disabled={disabled}>
      <legend>{label}</legend>
      <div className="admin-segmented">
        {options.map((option) => (
          <label key={option.id}>
            <input
              checked={value === option.id}
              name={field.name}
              onChange={() => field.onChange(option.id)}
              type="radio"
              value={option.id}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Visual preset cards: each one is a tiny menu painted with the preset's own tokens and the owner's colors. */
export function PresetGallery({ disabled }: { disabled?: boolean }) {
  const { control, setValue } = useFormContext<ThemeFormValues>();
  const { field } = useController({ control, name: "template" });
  const [primary, secondary] = useWatch({ control, name: ["primary", "secondary"] });
  return (
    <fieldset className="admin-theme-presets" disabled={disabled}>
      <legend>{i18n.t("theme___Plantilla")}</legend>
      {THEME_OPTIONS.map((option) => (
        <label key={option.id}>
          <input
            checked={field.value === option.id}
            name={field.name}
            onChange={() => {
              field.onChange(option.id);
              // A new preset starts clean: overrides tuned for the previous one rarely fit.
              setValue("knobs", NO_OVERRIDES.knobs, { shouldDirty: true });
              setValue("variants", NO_OVERRIDES.variants, { shouldDirty: true });
            }}
            type="radio"
            value={option.id}
          />
          <PresetSample primary={primary} secondary={secondary} template={option.id} />
          <span className="admin-theme-presets__label">{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function PresetSample({ primary, secondary, template }: Pick<ThemeFormValues, "primary" | "secondary" | "template">) {
  const { variants } = getPreset(template);
  // Mid-typing colors are invalid: fall back to the defaults until the field parses.
  const style = buildQmThemeVars({
    template,
    primary: QM_HEX_COLOR_PATTERN.test(primary) ? primary : undefined,
    secondary: QM_HEX_COLOR_PATTERN.test(secondary) ? secondary : undefined,
  }) as CSSProperties;
  return (
    <span aria-hidden className="admin-theme-sample" data-dishes={variants.dishes} style={style}>
      <span className="admin-theme-sample__head" data-hero={variants.header === "hero" || undefined}>
        Aa
      </span>
      <span className="admin-theme-sample__section">{i18n.t("theme___Entrantes")}</span>
      <span className="admin-theme-sample__row">
        <span />
        <b>12</b>
      </span>
      <span className="admin-theme-sample__row">
        <span />
        <b>9</b>
      </span>
    </span>
  );
}
