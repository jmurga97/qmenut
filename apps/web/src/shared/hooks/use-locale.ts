import { useNavigate, useRouteContext } from "@tanstack/react-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { track } from "~/lib/analytics/posthog";

import type { QmLangOption } from "@qmenut/ui/components/qm-lang";

const CHOICE_STORAGE_KEY = "qm-locale-choice";

interface LocaleState {
  handleLanguageChange: (event: CustomEvent<{ value: string }>) => void;
  lang: string;
  langLabel: string;
  langOptions: QmLangOption[];
}

export function useLocale(): LocaleState {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { availableLanguages, defaultLanguage, effectiveLocale } = useRouteContext({ from: "/{-$locale}" });

  const handleLanguageChange = useCallback(
    (event: CustomEvent<{ value: string }>) => {
      const value = event.detail.value;

      if (value !== effectiveLocale) {
        track("language_changed", { from: effectiveLocale, to: value });
      }

      window.localStorage.setItem(CHOICE_STORAGE_KEY, value);

      void navigate({
        to: ".",
        params: (prev) => ({ ...prev, locale: value === defaultLanguage ? undefined : value }),
        search: (prev) => prev,
      });
    },
    [defaultLanguage, effectiveLocale, navigate],
  );

  return {
    handleLanguageChange,
    lang: effectiveLocale,
    langLabel: t("common.languageLabel"),
    langOptions:
      availableLanguages.length > 1
        ? availableLanguages.map((language) => ({
            value: language.code,
            label: language.label,
            short: (language.code === "ca-valencia" ? "val" : language.code).toUpperCase(),
          }))
        : [],
  };
}
