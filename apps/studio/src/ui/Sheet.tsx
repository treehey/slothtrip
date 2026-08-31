import type { ReactNode } from "react";

/** Structural primitive; M4-D will compose it with the Dialog focus-management primitive. */
export function Sheet({ children }: { children: ReactNode }) {
  return <aside className="trip-sheet">{children}</aside>;
}
