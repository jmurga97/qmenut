import { cva } from "class-variance-authority";

import styles from "./status_text.module.css";

export const statusTextVariants = cva(styles["ming-status-text"], {
  variants: {
    tone: {
      neutral: null,
      info: styles["ming-status-text--info"],
      success: styles["ming-status-text--success"],
      warning: styles["ming-status-text--warning"],
      error: styles["ming-status-text--error"],
    },
  },
  defaultVariants: { tone: "neutral" },
});
