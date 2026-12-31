import { Field } from "@base-ui/react/field";

import styles from "./textarea.module.css";
import { cn } from "../../../lib/cn";

import type { ComponentPropsWithoutRef } from "react";

export interface TextareaProps extends Omit<ComponentPropsWithoutRef<"textarea">, "onChange"> {
  invalid?: boolean;
  onChange?: ComponentPropsWithoutRef<"textarea">["onChange"];
  onValueChange?: (value: string) => void;
}

export function Textarea({
  "aria-invalid": ariaInvalid,
  className,
  invalid = false,
  onChange,
  onValueChange,
  ...props
}: TextareaProps): React.JSX.Element {
  return (
    <Field.Control
      aria-invalid={ariaInvalid ?? (invalid || undefined)}
      className={cn(styles["ming-textarea"], className)}
      defaultValue={props.defaultValue}
      disabled={props.disabled}
      id={props.id}
      name={props.name}
      render={
        <textarea
          {...props}
          onChange={(event) => {
            onChange?.(event);
            if (!event.defaultPrevented) onValueChange?.(event.currentTarget.value);
          }}
        />
      }
      required={props.required}
      value={props.value}
    />
  );
}
