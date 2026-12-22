import { createComponent } from "@lit/react";
import * as React from "react";

import { defineQmCartLine, QM_CART_LINE_TAG_NAME, QmCartLine as Element } from "./index";

defineQmCartLine();
export const QmCartLine = createComponent({
  react: React,
  tagName: QM_CART_LINE_TAG_NAME,
  elementClass: Element,
  displayName: "QmCartLine",
});
