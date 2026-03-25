import { NavLink } from "react-router-dom";

import styles from "@/features/browse-shell/BrowseUtilityDock.module.css";

export function BrowseUtilityDock() {
  return (
    <nav aria-label="Browse utilities" className={styles.dock}>
      <NavLink
        className={({ isActive }) =>
          isActive ? `${styles.link} ${styles.linkActive}` : styles.link
        }
        to="/account"
      >
        Account
      </NavLink>
      <NavLink
        className={({ isActive }) =>
          isActive ? `${styles.link} ${styles.linkActive}` : styles.link
        }
        to="/submissions"
      >
        Submissions
      </NavLink>
      <NavLink
        className={({ isActive }) =>
          isActive ? `${styles.link} ${styles.linkActive}` : styles.link
        }
        to="/review"
      >
        Review
      </NavLink>
    </nav>
  );
}
