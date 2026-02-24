"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useMe } from "../../lib/hooks/useMe";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data, isLoading, isError } = useMe();

  useEffect(() => {
    if (!isLoading && (isError || !data?.user)) {
      const next = encodeURIComponent(pathname ?? "/");
      router.push(`/login?next=${next}`);
    }
  }, [isLoading, isError, data, pathname, router]);

  if (isLoading || !data?.user) {
    return <div className="py-16 text-center">Chargement...</div>;
  }
  return <>{children}</>;
}
