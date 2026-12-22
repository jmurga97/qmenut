import { Button, Field, Input, ResourceTable } from "@jmurga97/components";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { trpc } from "~/lib/trpc";
import { formText } from "~/shared/form";
import { count, dateTime } from "~/shared/format";
import { PageHeader } from "~/shared/page";

import type { ResourceTableColumn } from "@jmurga97/components";
import type { LabOutputs } from "~/lib/trpc";

type Row = LabOutputs["stands"]["list"][number];

const number = (row: Row): string => String(row.code).padStart(3, "0");
// What goes on the chip and the QR. Always production: a stand is printed once.
const standUrl = (row: Row): string => `https://qmenut.app/s/${number(row)}`;

const columns: ResourceTableColumn<Row>[] = [
  { id: "code", header: "Soporte", render: (row) => <strong>{number(row)}</strong> },
  {
    id: "destination",
    header: "Destino",
    render: ({ stand }) =>
      stand ? (
        <div className="lab-identity lab-identity--wide">
          <strong>{stand.label}</strong>
          <a href={stand.url} rel="noreferrer" target="_blank">
            {stand.url}
          </a>
        </div>
      ) : (
        "Libre"
      ),
    width: "45%",
  },
  { id: "opens", header: "Aperturas", align: "end", render: ({ stand }) => (stand ? count(stand.opens) : "—") },
  { id: "last", header: "Última apertura", render: ({ stand }) => dateTime(stand?.lastOpenedAt ?? null) },
];

async function copyLink(row: Row): Promise<void> {
  await navigator.clipboard.writeText(standUrl(row));
  toast.success(`Copiado: ${standUrl(row)}`);
}

// The form opens above a 50-row table: focusing it on mount scrolls it into view.
const focusForm = (form: HTMLFormElement | null): void => form?.querySelector("input")?.focus();

function AssignForm({ row, onDone }: { row: Row; onDone: () => void }) {
  const queryClient = useQueryClient();
  const restaurants = useQuery(trpc.lab.subscriptions.list.queryOptions());
  const saved = {
    onSuccess: async () => {
      toast.success(`Soporte ${number(row)} guardado.`);
      await queryClient.invalidateQueries({ queryKey: trpc.lab.stands.pathKey() });
      onDone();
    },
  };
  const assign = useMutation(trpc.lab.stands.assign.mutationOptions(saved));
  const release = useMutation(trpc.lab.stands.release.mutationOptions(saved));
  const pending = assign.isPending || release.isPending;

  return (
    <form
      className="lab-form"
      ref={focusForm}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        assign.mutate({ code: row.code, label: formText(form, "label"), url: formText(form, "url") });
      }}
    >
      <h3>{`Soporte ${number(row)}`}</h3>
      <div className="lab-form-row">
        <Field label="Restaurante">
          <Input defaultValue={row.stand?.label} maxLength={80} minLength={2} name="label" required />
        </Field>
        <Field label="Enlace">
          <Input
            defaultValue={row.stand?.url}
            list="stand-destinations"
            maxLength={500}
            name="url"
            placeholder="https://"
            required
            type="url"
          />
        </Field>
      </div>
      <datalist id="stand-destinations">
        {restaurants.data?.rows.map((restaurant) =>
          restaurant.host ? (
            // utm_source=qr is how the menu recognises a visit from the table.
            <option key={restaurant.branchId} value={`https://${restaurant.host}/?utm_source=qr`}>
              {restaurant.restaurantName}
            </option>
          ) : null,
        )}
      </datalist>
      <div className="ming-cluster">
        <Button disabled={pending} type="submit">
          Guardar
        </Button>
        {row.stand ? (
          <Button disabled={pending} onClick={() => release.mutate({ code: row.code })} variant="secondary">
            Dejar libre
          </Button>
        ) : null}
        <Button onClick={onDone} variant="ghost">
          Cancelar
        </Button>
      </div>
    </form>
  );
}

export function StandsPage() {
  const list = useQuery(trpc.lab.stands.list.queryOptions());
  const [editing, setEditing] = useState<Row | null>(null);
  const rows = list.data ?? [];

  return (
    <>
      <PageHeader
        title="Soportes"
        status={
          list.data ? <span>{`${rows.filter((row) => row.stand).length} de ${rows.length} asignados`}</span> : null
        }
      />
      <section className="ming-section">
        {editing ? <AssignForm key={editing.code} onDone={() => setEditing(null)} row={editing} /> : null}
        <ResourceTable
          actionsLabel="Acciones"
          ariaLabel="Soportes y su destino"
          columns={columns}
          density="compact"
          emptyState="Sin soportes."
          error={list.error ? "No se pudieron cargar los soportes." : undefined}
          getRowId={(row) => String(row.code)}
          loading={list.isPending}
          loadingLabel="Cargando soportes…"
          renderRowActions={(row) => (
            <div className="lab-actions">
              <Button onClick={() => setEditing(row)} size="sm" variant="secondary">
                {row.stand ? "Cambiar" : "Asignar"}
              </Button>
              <Button
                aria-label={`Copiar enlace del soporte ${number(row)}`}
                onClick={() => void copyLink(row)}
                size="sm"
                variant="ghost"
              >
                Copiar
              </Button>
            </div>
          )}
          responsive="stacked"
          rows={rows}
        />
      </section>
    </>
  );
}
