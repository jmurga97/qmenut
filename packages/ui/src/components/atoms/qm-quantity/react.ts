import { createComponent } from "@lit/react";
import * as React from "react";

import { defineQmQuantity, QM_QUANTITY_TAG_NAME, QmQuantity as Element } from "./index";

import type { EventName } from "@lit/react";

defineQmQuantity();
export const QmQuantity = createComponent({
  react: React,
  tagName: QM_QUANTITY_TAG_NAME,
  elementClass: Element,
  displayName: "QmQuantity",
  events: { onQmChange: "qm-change" as EventName<CustomEvent<{ quantity: number }>> },
});
