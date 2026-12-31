import styles from "./sidebar_nav.module.css";
import { cn } from "../../../lib/cn";
import { NavList } from "../../molecules/nav_list";

import type { NavListItem } from "../../molecules/nav_list";
import type { ReactNode } from "react";

const EMPTY_FOOTER_ITEMS: NavListItem[] = [];

export interface SidebarNavProps {
  ariaLabel?: string;
  className?: string;
  collapsed?: boolean;
  footer?: ReactNode;
  footerItems?: NavListItem[];
  header?: ReactNode;
  items: NavListItem[];
  onNavigate?: (id: string) => void;
}

export function SidebarNav({
  ariaLabel = "Primary navigation",
  className,
  collapsed = false,
  footer,
  footerItems = EMPTY_FOOTER_ITEMS,
  header,
  items,
  onNavigate,
}: SidebarNavProps): React.JSX.Element {
  return (
    <nav aria-label={ariaLabel} className={cn(styles["ming-sidebar-nav"], className)}>
      {header ? <div className={styles["ming-sidebar-nav__header"]}>{header}</div> : null}
      <NavList collapsed={collapsed} items={items} onNavigate={onNavigate} />
      {footerItems.length > 0 || footer ? (
        <footer className={styles["ming-sidebar-nav__footer"]}>
          {footerItems.length > 0 ? (
            <NavList collapsed={collapsed} items={footerItems} onNavigate={onNavigate} />
          ) : null}
          {footer}
        </footer>
      ) : null}
    </nav>
  );
}
