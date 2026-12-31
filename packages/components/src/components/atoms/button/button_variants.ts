import { cva } from "class-variance-authority";

import styles from "./button.module.css";

export const buttonVariants = cva(styles["ming-button"], {
  variants: {
    iconOnly: {
      true: styles["ming-button--icon-only"],
    },
    size: {
      sm: styles["ming-button--sm"],
      md: styles["ming-button--md"],
      lg: styles["ming-button--lg"],
    },
    variant: {
      primary: styles["ming-button--primary"],
      secondary: styles["ming-button--secondary"],
      ghost: styles["ming-button--ghost"],
      destructive: styles["ming-button--destructive"],
    },
  },
  defaultVariants: {
    iconOnly: false,
    size: "md",
    variant: "primary",
  },
});
