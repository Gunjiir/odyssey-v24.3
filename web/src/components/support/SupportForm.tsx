"use client";

import { useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { Button } from "../ui/Button";
import { SUPPORT_EMAIL } from "../../lib/support";

type Props = {
  defaultOrderNumber?: string | null;
};

export function SupportForm({ defaultOrderNumber }: Props) {
  const { t, locale } = useI18n();
  const tf = (key: string, vars?: Record<string, string>) => t(`contact.form.${key}`, vars);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [orderNumber, setOrderNumber] = useState(defaultOrderNumber ?? "");
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          message,
          orderId: orderNumber.trim() || undefined,
          locale
        })
      });
      if (!res.ok) {
        setStatus("error");
        return;
      }
      setStatus("success");
      setMessage("");
    } catch {
      setStatus("error");
    }
  };

  return (
    <form className="mt-8 grid gap-5" onSubmit={submit}>
      <div className="grid gap-2">
        <label className="small-text text-textMuted" htmlFor="support-email">
          {tf("emailLabel")}
        </label>
        <input
          id="support-email"
          type="email"
          required
          className="w-full rounded-xl border border-neutral-200 px-4 py-2"
          placeholder={tf("emailPlaceholder")}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <div className="grid gap-2">
        <label className="small-text text-textMuted" htmlFor="support-order">
          {tf("orderLabel")}
        </label>
        <input
          id="support-order"
          className="w-full rounded-xl border border-neutral-200 px-4 py-2"
          placeholder={tf("orderPlaceholder")}
          value={orderNumber}
          onChange={(event) => setOrderNumber(event.target.value)}
        />
        <p className="small-text text-textMuted">{tf("orderHint")}</p>
      </div>
      <div className="grid gap-2">
        <label className="small-text text-textMuted" htmlFor="support-message">
          {tf("messageLabel")}
        </label>
        <textarea
          id="support-message"
          required
          rows={5}
          className="w-full rounded-xl border border-neutral-200 px-4 py-2"
          placeholder={tf("messagePlaceholder")}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </div>
      {status === "success" ? (
        <p className="small-text text-primary-900">{tf("success")}</p>
      ) : null}
      {status === "error" ? (
        <p className="small-text text-red-600">{tf("error")}</p>
      ) : null}
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <Button type="submit" className="w-full md:w-auto" disabled={status === "sending"}>
          {status === "sending" ? tf("sending") : tf("submit")}
        </Button>
        <p className="small-text text-textMuted">
          {tf("fallback", { email: SUPPORT_EMAIL })}
        </p>
      </div>
    </form>
  );
}
