import { createComponent } from "@lit/react";
import * as React from "react";

import { defineQmCartBar, QM_CART_BAR_TAG_NAME, QmCartBar as Element } from "./index";

defineQmCartBar();
export const QmCartBar = createComponent({
  react: React,
  tagName: QM_CART_BAR_TAG_NAME,
  elementClass: Element,
  displayName: "QmCartBar",
});
