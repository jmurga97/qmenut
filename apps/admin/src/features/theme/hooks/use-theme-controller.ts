import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { i18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
import { getThemeQueryOptions } from "~/shared/api";

import { getSaveThemeMutationOptions } from "../api";
import { toThemeDraft, toThemeFormValues, toThemeInput } from "../mappers";
import { NO_OVERRIDES, themeFormSchema, withAllOverrideKeys } from "../types";

import type { ThemeFormValues } from "../types";

export function useThemeController(branchId: string) {
  const queryClient = useQueryClient();
  const { data: current } = useSuspenseQuery(getThemeQueryOptions({ branchId, trpc }));
  const form = useForm<ThemeFormValues>({
    resolver: zodResolver(themeFormSchema),
    defaultValues: toThemeFormValues(current),
  });
  const save = useMutation(getSaveThemeMutationOptions({ branchId, queryClient, trpc }));
  const watchedValues = useWatch({ control: form.control });
  // Keyed on the serialized values so the draft keeps referential identity across unrelated
  // re-renders and ThemePreview only postMessages when the draft really changes.
  const watchedKey = JSON.stringify(watchedValues);
  const preview = useMemo(() => {
    const parsed = themeFormSchema.safeParse(JSON.parse(watchedKey));
    return parsed.success ? toThemeDraft({ current, values: parsed.data }) : null;
  }, [current, watchedKey]);
  return {
    form,
    pending: save.isPending,
    preview,
    resetOverrides: () => {
      form.setValue("knobs", NO_OVERRIDES.knobs, { shouldDirty: true });
      form.setValue("variants", NO_OVERRIDES.variants, { shouldDirty: true });
    },
    submit: form.handleSubmit((values) =>
      save.mutate(toThemeInput({ branchId, current, values }), {
        onSuccess: () => {
          form.reset(withAllOverrideKeys(values));
          toast.success(i18n.t("theme___Tema guardado."));
        },
      }),
    ),
  };
}
