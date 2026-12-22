import { createComponent } from "@lit/react";
import * as React from "react";

import { defineQmOrderStatus, QM_ORDER_STATUS_TAG_NAME, QmOrderStatus as Element } from "./index";

defineQmOrderStatus();
export const QmOrderStatus = createComponent({
  react: React,
  tagName: QM_ORDER_STATUS_TAG_NAME,
  elementClass: Element,
  displayName: "QmOrderStatus",
});
