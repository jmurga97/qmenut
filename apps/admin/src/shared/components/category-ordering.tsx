import { Switch } from "@jmurga97/components";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { i18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
import { useCan } from "~/shared/hooks/use-can";

export function CategoryOrdering({
  branchId,
  categoryId,
  label,
}: {
  branchId: string;
  categoryId: string;
  label?: string;
}) {
  const canManage = useCan("ordering.manage");
  const cache = useQueryClient();
  const options = trpc.admin.ordering.settings.queryOptions({ branchId }, { enabled: canManage, staleTime: 30_000 });
  const query = useQuery(options);
  const mutation = useMutation(
    trpc.admin.ordering.setCategoryOrdering.mutationOptions({
      onSuccess: () => cache.invalidateQueries({ queryKey: options.queryKey }),
    }),
  );
  const category = query.data?.categories.find((c) => c.id === categoryId);
  if (!canManage || !category) return null;
  return (
    <Switch
      label={label ?? i18n.t("ordering___Admitir pedidos de esta categoría")}
      checked={!category.closedForOrdering}
      disabled={mutation.isPending}
      onCheckedChange={(v) => mutation.mutate({ branchId, categoryId, closed: !v })}
    />
  );
}
