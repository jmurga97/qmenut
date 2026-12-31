import { Button as BaseButton } from "@base-ui/react/button";

import { buttonVariants } from "./button_variants";
import { cn } from "../../../lib/cn";

import type { VariantProps } from "class-variance-authority";

export interface ButtonProps extends Omit<BaseButton.Props, "className">, VariantProps<typeof buttonVariants> {
  className?: string;
}

export function Button({
  className,
  iconOnly,
  size,
  type = "button",
  variant,
  ...props
}: ButtonProps): React.JSX.Element {
  return <BaseButton className={cn(buttonVariants({ iconOnly, size, variant }), className)} type={type} {...props} />;
}
