import { cva } from "class-variance-authority";

import styles from "./inline_message.module.css";

export const inlineMessageVariants = cva(styles["ming-inline-message"], {
  variants: {
    tone: {
      info: styles["ming-inline-message--info"],
      success: styles["ming-inline-message--success"],
      warning: styles["ming-inline-message--warning"],
      error: styles["ming-inline-message--error"],
    },
  },
  defaultVariants: { tone: "info" },
});
