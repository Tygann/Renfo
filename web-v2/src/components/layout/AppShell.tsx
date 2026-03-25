import { NavLink, Outlet, matchPath, useLocation } from "react-router-dom";

import brandMarkUrl from "@/assets/brand-mark.svg";
import { appEnv } from "@/app/config/env";
import styles from "@/components/layout/AppShell.module.css";

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Browse", end: true },
  { to: "/account", label: "Account" },
  { to: "/submissions", label: "Submissions" },
  { to: "/review", label: "Review" },
];

export function AppShell() {
  const location = useLocation();
  const isBrowseRoute =
    location.pathname === "/" ||
    Boolean(matchPath({ path: "/f/:festivalSlugOrId", end: true }, location.pathname));

  if (isBrowseRoute) {
    return (
      <div className={`${styles.shell} ${styles.shellBrowse}`}>
        <Outlet />
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <NavLink className={styles.brand} to="/">
            <img
              alt=""
              aria-hidden="true"
              className={styles.brandMark}
              src={brandMarkUrl}
            />
            <div>
              <span className={styles.brandName}>Renfo</span>
              <span className={styles.brandMeta}>{appEnv.appName}</span>
            </div>
          </NavLink>
          <nav aria-label="Primary" className={styles.nav}>
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                className={({ isActive }) =>
                  isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                }
                end={item.end}
                to={item.to}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <div className={styles.content}>
        <Outlet />
      </div>
    </div>
  );
}
