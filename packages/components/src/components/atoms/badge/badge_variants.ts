import { cva } from "class-variance-authority";

import styles from "./badge.module.css";

export const badgeVariants = cva(styles["ming-badge"], {
  variants: {
    tone: {
      neutral: styles["ming-badge--neutral"],
      info: styles["ming-badge--info"],
      success: styles["ming-badge--success"],
      warning: styles["ming-badge--warning"],
      error: styles["ming-badge--error"],
    },
  },
  defaultVariants: { tone: "neutral" },
});
