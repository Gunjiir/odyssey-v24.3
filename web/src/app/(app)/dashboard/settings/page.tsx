"use client";

import { useState } from "react";
import { RequireAuth } from "../../../../components/auth/RequireAuth";
import { Container } from "../../../../components/layout/Container";
import { Button } from "../../../../components/ui/Button";
import { accountApi } from "../../../../lib/api/account";

export default function SettingsPage() {
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);

  const onDelete = async () => {
    await accountApi.deleteAccount();
    setDone(true);
    window.location.href = "/";
  };

  return (
    <RequireAuth>
      <Container>
        <div className="py-16">
          <h1 className="h2-standard">Paramètres</h1>
          <p className="mt-4 small-text text-gray-600">
            Tapez DELETE pour supprimer votre compte.
          </p>
          <input
            className="mt-4 w-full rounded-xl border border-sand px-3 py-2"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <Button className="mt-4" onClick={onDelete} disabled={confirm !== "DELETE" || done}>
            Supprimer le compte
          </Button>
        </div>
      </Container>
    </RequireAuth>
  );
}
