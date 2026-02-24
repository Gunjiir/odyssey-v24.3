"use client";

import { downloadFile } from "../../lib/api/client";
import { Button } from "../ui/Button";

export function ArtifactsDownload({
  orderNumber,
  kind,
  label,
}: {
  orderNumber: string;
  kind: string;
  label: string;
}) {
  const onClick = async () => {
    const path = `/api/download/${orderNumber}/${kind}`;
    const blob = await downloadFile(path);
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = label;
    a.click();
    window.URL.revokeObjectURL(url);
  };
  return (
    <Button onClick={onClick} className="border-neutral-200">
      {label}
    </Button>
  );
}
