"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "../../../i18n/useI18n";
import { authApi } from "../../../lib/api/auth";
import { Input } from "../../../components/ui/Input";
import { Button } from "../../../components/ui/Button";

export default function LoginPage() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await authApi.login(email, password);
      router.push(next);
    } catch (err: any) {
      setError(err?.message ?? t("auth.error"));
    }
  };

  return (
    <div className="mx-auto max-w-md px-6 py-16">
      <h1 className="h2-standard">{t("auth.login.title")}</h1>
      <form className="mt-6 grid gap-4" onSubmit={onSubmit}>
        <Input placeholder={t("auth.login.email")} value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          placeholder={t("auth.login.password")}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error ? <p className="small-text text-red-600">{error}</p> : null}
        <Button>{t("auth.login.cta")}</Button>
      </form>
    </div>
  );
}
