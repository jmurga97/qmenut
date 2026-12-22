import { createComponent } from "@lit/react";
import * as React from "react";

import { defineQmOptionGroup, QM_OPTION_GROUP_TAG_NAME, QmOptionGroup as Element } from "./index";

import type { EventName } from "@lit/react";

defineQmOptionGroup();
export const QmOptionGroup = createComponent({
  react: React,
  tagName: QM_OPTION_GROUP_TAG_NAME,
  elementClass: Element,
  displayName: "QmOptionGroup",
  events: { onQmChange: "qm-change" as EventName<CustomEvent<{ id: string }>> },
});
