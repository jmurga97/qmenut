import { QmLang } from "@qmenut/ui/components/qm-lang/react";
import { isQmTemplateName, PRESETS } from "@qmenut/ui/theme/presets";
import { useNavigate } from "@tanstack/react-router";

import { usePublicRouteLayout } from "~/shared/components/public-route-layout/public-route-layout-context";
import { useTemplatePreview } from "~/shared/hooks/use-template-selection";

const TEMPLATE_ORDER = Object.keys(PRESETS).filter((name) => isQmTemplateName(name));
const TEMPLATE_OPTIONS = TEMPLATE_ORDER.map((value) => ({ value, label: PRESETS[value].label }));

/** Preset picker slotted next to the language selector of the public headers. */
export function DevTemplateSelect() {
  const { template } = usePublicRouteLayout();
  const enabled = useTemplatePreview();
  const navigate = useNavigate();
  if (!enabled) return null;

  return (
    <QmLang
      slot="controls"
      label="Plantilla"
      value={template}
      options={TEMPLATE_OPTIONS}
      onQmChange={(event) => {
        // The header listens for `qm-change` as a language change.
        event.stopPropagation();
        const next = TEMPLATE_ORDER.find((name) => name === event.detail.value);
        if (next) void navigate({ to: ".", search: (prev) => ({ ...prev, template: next }), replace: true });
      }}
    />
  );
}
