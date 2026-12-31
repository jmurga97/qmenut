import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";

import styles from "./resource_table.module.css";
import { cn } from "../../../lib/cn";

import type { Key, KeyboardEvent, MouseEvent, ReactNode } from "react";

const EMPTY_SELECTED_IDS: Key[] = [];

export type ResourceTableSortDirection = "ascending" | "descending";

export interface ResourceTableSort {
  columnId: string;
  direction: ResourceTableSortDirection;
}

export interface ResourceTableColumn<Row> {
  align?: "start" | "center" | "end";
  header: ReactNode;
  id: string;
  render: (row: Row) => ReactNode;
  sortable?: boolean;
  width?: string;
}

export interface ResourceTableSelectionLabels<Row> {
  page?: string;
  row: (row: Row) => string;
}

export interface ResourceTableProps<Row> {
  actionsLabel?: string;
  ariaLabel: string;
  className?: string;
  columns: Array<ResourceTableColumn<Row>>;
  density?: "compact" | "comfortable";
  emptyState?: ReactNode;
  error?: ReactNode;
  getRowId: (row: Row) => Key;
  loading?: boolean;
  loadingLabel?: string;
  onRowActivate?: (row: Row) => void;
  onSelectionChange?: (selectedIds: Key[]) => void;
  onSortChange?: (sort: ResourceTableSort) => void;
  refetching?: boolean;
  refetchingLabel?: string;
  renderRowActions?: (row: Row) => ReactNode;
  responsive?: "scroll" | "stacked";
  rows: Row[];
  selectedIds?: Key[];
  selectionLabels?: ResourceTableSelectionLabels<Row>;
  sort?: ResourceTableSort;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("a, button, input, select, textarea"));
}

function SortGlyph({ direction }: { direction?: ResourceTableSortDirection }): React.JSX.Element {
  if (direction === "ascending") return <ArrowUpIcon />;
  if (direction === "descending") return <ArrowDownIcon />;
  return <ArrowUpDownIcon />;
}

interface ResourceTableHeadProps<Row> {
  actionsLabel: string;
  allPageSelected: boolean;
  columns: Array<ResourceTableColumn<Row>>;
  hasActions: boolean;
  indeterminate: boolean;
  onSortChange?: (sort: ResourceTableSort) => void;
  onTogglePage: () => void;
  pageSelectionLabel: string;
  selectable: boolean;
  sort?: ResourceTableSort;
}

function ResourceTableHead<Row>({
  actionsLabel,
  allPageSelected,
  columns,
  hasActions,
  indeterminate,
  onSortChange,
  onTogglePage,
  pageSelectionLabel,
  selectable,
  sort,
}: ResourceTableHeadProps<Row>): React.JSX.Element {
  return (
    <thead>
      <tr>
        {selectable ? (
          <th className={styles["ming-resource-table__selection"]} scope="col">
            <input
              aria-label={pageSelectionLabel}
              checked={allPageSelected}
              onChange={onTogglePage}
              ref={(node) => {
                if (node) node.indeterminate = indeterminate;
              }}
              type="checkbox"
            />
          </th>
        ) : null}
        {columns.map((column) => {
          const activeSort = sort?.columnId === column.id ? sort.direction : undefined;
          return (
            <th
              aria-sort={activeSort ?? (column.sortable ? "none" : undefined)}
              data-align={column.align ?? "start"}
              key={column.id}
              scope="col"
              style={{ width: column.width }}
            >
              {column.sortable ? (
                <button
                  className={styles["ming-resource-table__sort"]}
                  onClick={() => {
                    onSortChange?.({
                      columnId: column.id,
                      direction: activeSort === "ascending" ? "descending" : "ascending",
                    });
                  }}
                  type="button"
                >
                  {column.header}
                  <span aria-hidden="true">
                    <SortGlyph direction={activeSort} />
                  </span>
                </button>
              ) : (
                column.header
              )}
            </th>
          );
        })}
        {hasActions ? <th scope="col">{actionsLabel}</th> : null}
      </tr>
    </thead>
  );
}

interface ResourceTableRowProps<Row> {
  actionsLabel: string;
  columns: Array<ResourceTableColumn<Row>>;
  onActivate?: (row: Row) => void;
  onToggleRow: (row: Row) => void;
  renderRowActions?: (row: Row) => ReactNode;
  row: Row;
  rowSelectionLabel: string;
  selectable: boolean;
  selected: boolean;
}

function ResourceTableRow<Row>({
  actionsLabel,
  columns,
  onActivate,
  onToggleRow,
  renderRowActions,
  row,
  rowSelectionLabel,
  selectable,
  selected,
}: ResourceTableRowProps<Row>): React.JSX.Element {
  function handleClick(event: MouseEvent<HTMLTableRowElement>): void {
    if (!onActivate || isInteractiveTarget(event.target)) return;
    onActivate(row);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTableRowElement>): void {
    if (!onActivate || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    onActivate(row);
  }

  return (
    <tr
      data-activatable={onActivate ? "" : undefined}
      data-selected={selected || undefined}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      tabIndex={onActivate ? 0 : undefined}
    >
      {selectable ? (
        <td className={styles["ming-resource-table__selection"]} data-label="">
          <input
            aria-label={rowSelectionLabel}
            checked={selected}
            onChange={() => {
              onToggleRow(row);
            }}
            type="checkbox"
          />
        </td>
      ) : null}
      {columns.map((column) => (
        <td
          data-align={column.align ?? "start"}
          data-label={typeof column.header === "string" ? column.header : undefined}
          key={column.id}
        >
          {column.render(row)}
        </td>
      ))}
      {renderRowActions ? <td data-label={actionsLabel}>{renderRowActions(row)}</td> : null}
    </tr>
  );
}

interface ResourceTableBodyProps<Row> {
  actionsLabel: string;
  columnCount: number;
  columns: Array<ResourceTableColumn<Row>>;
  emptyState: ReactNode;
  getRowId: (row: Row) => Key;
  getRowSelectionLabel: (row: Row) => string;
  loading: boolean;
  loadingLabel: string;
  onRowActivate?: (row: Row) => void;
  onToggleRow: (row: Row) => void;
  renderRowActions?: (row: Row) => ReactNode;
  rows: Row[];
  selectable: boolean;
  selectedSet: Set<Key>;
}

function ResourceTableBody<Row>({
  actionsLabel,
  columnCount,
  columns,
  emptyState,
  getRowId,
  getRowSelectionLabel,
  loading,
  loadingLabel,
  onRowActivate,
  onToggleRow,
  renderRowActions,
  rows,
  selectable,
  selectedSet,
}: ResourceTableBodyProps<Row>): React.JSX.Element {
  return (
    <tbody>
      {loading && rows.length === 0 ? (
        <tr>
          <td className={styles["ming-resource-table__state"]} colSpan={columnCount}>
            {loadingLabel}
          </td>
        </tr>
      ) : null}
      {!loading && rows.length === 0 ? (
        <tr>
          <td className={styles["ming-resource-table__state"]} colSpan={columnCount}>
            {emptyState}
          </td>
        </tr>
      ) : null}
      {rows.map((row) => {
        const rowId = getRowId(row);
        return (
          <ResourceTableRow
            actionsLabel={actionsLabel}
            columns={columns}
            key={rowId}
            onActivate={onRowActivate}
            onToggleRow={onToggleRow}
            renderRowActions={renderRowActions}
            row={row}
            rowSelectionLabel={getRowSelectionLabel(row)}
            selectable={selectable}
            selected={selectedSet.has(rowId)}
          />
        );
      })}
    </tbody>
  );
}

function toggleRowSelection(selectedIds: Key[], rowId: Key): Key[] {
  return selectedIds.includes(rowId) ? selectedIds.filter((id) => id !== rowId) : [...selectedIds, rowId];
}

function togglePageSelection(params: { allPageSelected: boolean; pageIds: Key[]; selectedIds: Key[] }): Key[] {
  const { allPageSelected, pageIds, selectedIds } = params;
  const pageIdSet = new Set(pageIds);
  const outsidePage = selectedIds.filter((id) => !pageIdSet.has(id));
  return allPageSelected ? outsidePage : [...outsidePage, ...pageIds];
}

export function ResourceTable<Row>({
  actionsLabel = "Actions",
  ariaLabel,
  className,
  columns,
  density = "comfortable",
  emptyState = "No resources available.",
  error,
  getRowId,
  loading = false,
  loadingLabel = "Loading resources",
  onRowActivate,
  onSelectionChange,
  onSortChange,
  refetching = false,
  refetchingLabel = "Updating resources",
  renderRowActions,
  responsive = "scroll",
  rows,
  selectedIds = EMPTY_SELECTED_IDS,
  selectionLabels,
  sort,
}: ResourceTableProps<Row>): React.JSX.Element {
  const selectedSet = new Set(selectedIds);
  const pageIds = rows.map((row) => getRowId(row));
  const selectedPageIds = pageIds.filter((id) => selectedSet.has(id));
  const allPageSelected = pageIds.length > 0 && selectedPageIds.length === pageIds.length;
  const selectable = Boolean(onSelectionChange);
  const columnCount = columns.length + Number(selectable) + Number(Boolean(renderRowActions));
  const getRowSelectionLabel = selectionLabels?.row ?? ((row: Row) => `Select row ${String(getRowId(row))}`);

  if (error) {
    return <div className={cn(styles["ming-resource-table__error"], className)}>{error}</div>;
  }

  return (
    <div
      aria-busy={loading || refetching || undefined}
      className={cn(styles["ming-resource-table"], className)}
      data-density={density}
      data-responsive={responsive}
    >
      {refetching ? <span className={styles["ming-resource-table__announcement"]}>{refetchingLabel}</span> : null}
      <table aria-label={ariaLabel}>
        <ResourceTableHead
          actionsLabel={actionsLabel}
          allPageSelected={allPageSelected}
          columns={columns}
          hasActions={Boolean(renderRowActions)}
          indeterminate={selectedPageIds.length > 0 && !allPageSelected}
          onSortChange={onSortChange}
          onTogglePage={() => {
            onSelectionChange?.(togglePageSelection({ allPageSelected, pageIds, selectedIds }));
          }}
          pageSelectionLabel={selectionLabels?.page ?? "Select current page"}
          selectable={selectable}
          sort={sort}
        />
        <ResourceTableBody
          actionsLabel={actionsLabel}
          columnCount={columnCount}
          columns={columns}
          emptyState={emptyState}
          getRowId={getRowId}
          getRowSelectionLabel={getRowSelectionLabel}
          loading={loading}
          loadingLabel={loadingLabel}
          onRowActivate={onRowActivate}
          onToggleRow={(row) => {
            onSelectionChange?.(toggleRowSelection(selectedIds, getRowId(row)));
          }}
          renderRowActions={renderRowActions}
          rows={rows}
          selectable={selectable}
          selectedSet={selectedSet}
        />
      </table>
    </div>
  );
}
