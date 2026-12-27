import { describe, expect, test } from "bun:test";

import { QM_MENU_LIST_TAG_NAME, defineQmMenuList } from "./qm-menu-list";
import { QM_PROMO_LIST_TAG_NAME, defineQmPromoList } from "./qm-promo-list";
import { QM_RECOMMENDED_LIST_TAG_NAME, defineQmRecommendedList } from "./qm-recommended-list";

import type { LitElement } from "lit";

defineQmMenuList();
defineQmPromoList();
defineQmRecommendedList();

function emptyParagraph(list: LitElement): HTMLParagraphElement | null {
  return list.renderRoot.querySelector('p[part="empty"]');
}

describe("qm-menu-list empty label", () => {
  test("renders the empty label when nothing is slotted", async () => {
    const list = document.createElement(QM_MENU_LIST_TAG_NAME);
    list.emptyLabel = "Sin platos";
    document.body.append(list);
    await list.updateComplete;

    expect(emptyParagraph(list)?.textContent).toBe("Sin platos");
    list.remove();
  });

  test("renders nothing when empty and no label is set", async () => {
    const list = document.createElement(QM_MENU_LIST_TAG_NAME);
    document.body.append(list);
    await list.updateComplete;

    expect(emptyParagraph(list)).toBeNull();
    list.remove();
  });
});

describe("qm-promo-list empty label", () => {
  test("renders the empty label when nothing is slotted", async () => {
    const list = document.createElement(QM_PROMO_LIST_TAG_NAME);
    list.value = { emptyLabel: "Sin promos" };
    document.body.append(list);
    await list.updateComplete;

    expect(emptyParagraph(list)?.textContent).toBe("Sin promos");
    list.remove();
  });
});

describe("qm-recommended-list empty label", () => {
  test("renders the empty label when nothing is slotted", async () => {
    const list = document.createElement(QM_RECOMMENDED_LIST_TAG_NAME);
    list.value = { emptyLabel: "Sin recomendados" };
    document.body.append(list);
    await list.updateComplete;

    expect(emptyParagraph(list)?.textContent).toBe("Sin recomendados");
    list.remove();
  });
});
