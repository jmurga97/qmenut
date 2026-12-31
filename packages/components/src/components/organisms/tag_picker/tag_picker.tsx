import { CheckIcon, PlusIcon } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import styles from "./tag_picker.module.css";
import { cn } from "../../../lib/cn";
import { Input } from "../../atoms/input";

export interface TagPickerOption {
  disabled?: boolean;
  id: string;
  label: string;
}

export interface TagPickerProps {
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  emptyLabel?: string;
  onValueChange: (ids: string[]) => void;
  options: TagPickerOption[];
  placeholder?: string;
  value: string[];
}

function findNextEnabledIndex(params: { activeIndex: number; delta: 1 | -1; options: TagPickerOption[] }): number {
  const { activeIndex, delta, options } = params;
  const count = options.length;
  if (count === 0) return -1;
  let index = activeIndex < 0 || activeIndex >= count ? (delta === 1 ? 0 : count - 1) : activeIndex + delta;
  for (let step = 0; step < count; step += 1) {
    index = (index + count) % count;
    if (!options[index]?.disabled) return index;
    index += delta;
  }
  return -1;
}

interface TagPickerOptionListProps {
  ariaLabel: string;
  disabled: boolean;
  emptyLabel: string;
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
  onOptionFocus: (index: number) => void;
  onOptionRef: (id: string, node: HTMLButtonElement | null) => void;
  onToggle: (id: string, index: number) => void;
  options: TagPickerOption[];
  selected: Set<string>;
}

function TagPickerOptionList({
  ariaLabel,
  disabled,
  emptyLabel,
  onKeyDown,
  onOptionFocus,
  onOptionRef,
  onToggle,
  options,
  selected,
}: TagPickerOptionListProps): React.JSX.Element {
  return (
    <div
      aria-label={ariaLabel}
      aria-multiselectable="true"
      className={styles["ming-tag-picker__options"]}
      role="listbox"
    >
      {options.length === 0 ? (
        <p>{emptyLabel}</p>
      ) : (
        options.map((option, index) => (
          <button
            aria-selected={selected.has(option.id)}
            disabled={disabled || option.disabled}
            key={option.id}
            onClick={() => {
              onToggle(option.id, index);
            }}
            onFocus={() => {
              onOptionFocus(index);
            }}
            onKeyDown={onKeyDown}
            ref={(node) => {
              onOptionRef(option.id, node);
            }}
            role="option"
            type="button"
          >
            {option.label}
            <span aria-hidden="true">{selected.has(option.id) ? <CheckIcon /> : <PlusIcon />}</span>
          </button>
        ))
      )}
    </div>
  );
}

export function TagPicker({
  ariaLabel = "Select tags",
  className,
  disabled = false,
  emptyLabel = "No tags found.",
  onValueChange,
  options,
  placeholder = "Search tags",
  value,
}: TagPickerProps): React.JSX.Element {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const selected = new Set(value);
  const optionRefs = useRef(new Map<string, HTMLButtonElement>());
  const filteredOptions = useMemo(
    () => options.filter((option) => option.label.toLocaleLowerCase().includes(query.toLocaleLowerCase())),
    [options, query],
  );

  function handleKeyDown(event: React.KeyboardEvent<HTMLElement>): void {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const nextIndex = findNextEnabledIndex({
      activeIndex,
      delta: event.key === "ArrowDown" ? 1 : -1,
      options: filteredOptions,
    });
    if (nextIndex < 0) return;
    setActiveIndex(nextIndex);
    optionRefs.current.get(filteredOptions[nextIndex]?.id ?? "")?.focus();
  }

  return (
    <div className={cn(styles["ming-tag-picker"], className)}>
      <Input
        aria-label={ariaLabel}
        disabled={disabled}
        onKeyDown={handleKeyDown}
        onValueChange={setQuery}
        placeholder={placeholder}
        type="search"
        value={query}
      />
      <TagPickerOptionList
        ariaLabel={ariaLabel}
        disabled={disabled}
        emptyLabel={emptyLabel}
        onKeyDown={handleKeyDown}
        onOptionFocus={setActiveIndex}
        onOptionRef={(id, node) => {
          if (node) optionRefs.current.set(id, node);
          else optionRefs.current.delete(id);
        }}
        onToggle={(id, index) => {
          onValueChange(selected.has(id) ? value.filter((item) => item !== id) : [...value, id]);
          setActiveIndex(index);
        }}
        options={filteredOptions}
        selected={selected}
      />
      <span aria-live="polite" className={styles["ming-tag-picker__announcement"]}>
        {value.length} tags selected
      </span>
    </div>
  );
}
