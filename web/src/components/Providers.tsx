"use client";

import type { ReactNode } from "react";
import { QueryProvider } from "../lib/hooks/QueryProvider";

export function Providers({ children }: { children: ReactNode }) {
  return <QueryProvider>{children}</QueryProvider>;
}
