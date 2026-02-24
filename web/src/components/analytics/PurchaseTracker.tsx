"use client";

import { useEffect } from "react";
import { track } from "../../lib/track";

export function PurchaseTracker({ orderNumber }: { orderNumber?: string | null }) {
  useEffect(() => {
    track("purchase", orderNumber ? { orderNumber } : undefined);
  }, [orderNumber]);

  return null;
}
