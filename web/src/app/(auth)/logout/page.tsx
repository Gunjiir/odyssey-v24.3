"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { authApi } from "../../../lib/api/auth";

export default function LogoutPage() {
  const router = useRouter();
  useEffect(() => {
    authApi.logout().finally(() => router.push("/"));
  }, [router]);
  return <div className="mx-auto max-w-md px-6 py-16">Déconnexion…</div>;
}


