import type { PrintStatus } from "@prisma/client";

export type PrintStepStatus = "done" | "active" | "todo" | "failed";

type Step = {
  key: string;
  label: string;
  status: PrintStepStatus;
};

const statusRank: Record<PrintStatus, number> = {
  NOT_REQUESTED: 0,
  SUBMITTED: 1,
  IN_PRODUCTION: 2,
  SHIPPED: 3,
  DELIVERED: 4,
  FAILED: -1
};

export function getPrintSteps(printStatus: PrintStatus, hasPdf: boolean): Step[] {
  const current = statusRank[printStatus] ?? 0;
  const failed = printStatus === "FAILED";
  const steps: Array<{ key: string; label: string; rank: number }> = [
    { key: "generated", label: "Génération", rank: hasPdf ? 1 : 0 },
    { key: "submitted", label: "Préparation impression", rank: 1 },
    { key: "production", label: "Impression", rank: 2 },
    { key: "shipped", label: "Expédition", rank: 3 },
    { key: "delivered", label: "Livraison", rank: 4 }
  ];

  return steps.map((step) => {
    if (failed && step.key !== "generated") {
      return { ...step, status: "failed" as const };
    }
    if (current >= step.rank) {
      return { ...step, status: "done" as const };
    }
    if (current === step.rank - 1) {
      return { ...step, status: "active" as const };
    }
    return { ...step, status: "todo" as const };
  });
}
