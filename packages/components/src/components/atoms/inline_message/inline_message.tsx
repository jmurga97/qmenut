import styles from "./inline_message.module.css";
import { inlineMessageVariants } from "./inline_message_variants";
import { cn } from "../../../lib/cn";

import type { VariantProps } from "class-variance-authority";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

export interface InlineMessageProps
  extends Omit<ComponentPropsWithoutRef<"div">, "title">, VariantProps<typeof inlineMessageVariants> {
  message?: ReactNode;
  title?: ReactNode;
}

export function InlineMessage({
  children,
  className,
  message,
  title,
  tone,
  ...props
}: InlineMessageProps): React.JSX.Element {
  const isError = tone === "error";
  return (
    <div className={cn(inlineMessageVariants({ tone }), className)} role={isError ? "alert" : "status"} {...props}>
      {title ? <strong className={styles["ming-inline-message__title"]}>{title}</strong> : null}
      <div className={styles["ming-inline-message__content"]}>{message ?? children}</div>
    </div>
  );
}
