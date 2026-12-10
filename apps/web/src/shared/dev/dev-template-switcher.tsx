import { QmLang } from "@qmenut/ui/components/qm-lang/react";
import { PRESETS } from "@qmenut/ui/theme/presets";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";

import { usePublicRouteLayout } from "~/shared/components/public-route-layout/public-route-layout-context";
import { useTemplatePreview } from "~/shared/hooks/use-template-selection";

import type { QmTemplateName } from "@qmenut/ui/theme/presets";

/** Cmd/Ctrl+1…9 cycles every preset, `qmenut` included. */
const TEMPLATE_ORDER = Object.keys(PRESETS) as QmTemplateName[];
const TEMPLATE_OPTIONS = TEMPLATE_ORDER.map((value) => ({ value, label: PRESETS[value].label }));

function useSetTemplate() {
  const navigate = useNavigate();
  return useCallback(
    (template: QmTemplateName) => void navigate({ to: ".", search: (prev) => ({ ...prev, template }), replace: true }),
    [navigate],
  );
}

/** Preset picker slotted next to the language selector of the public headers. */
export function DevTemplateSelect() {
  const { template } = usePublicRouteLayout();
  const enabled = useTemplatePreview();
  const setTemplate = useSetTemplate();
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
        if (next) setTemplate(next);
      }}
    />
  );
}

export function DevTemplateSwitcher() {
  const setTemplate = useSetTemplate();

  useEffect(() => {
    if (!import.meta.env.DEV) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) {
        return;
      }

      const template = TEMPLATE_ORDER[Number(event.key) - 1];

      if (!template) {
        return;
      }

      event.preventDefault();
      setTemplate(template);
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [setTemplate]);

  return null;
}
