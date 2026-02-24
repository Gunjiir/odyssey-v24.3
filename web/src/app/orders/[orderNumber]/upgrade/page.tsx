"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Container } from "../../../../components/layout/Container";
import { Card } from "../../../../components/ui/Card";
import { Button } from "../../../../components/ui/Button";

type Entitlements = {
  hasBookPdf: boolean;
  hasBookPrint: boolean;
  hasWorkbookPdf: boolean;
  hasWorkbookPrint: boolean;
  hasCorrectionsPdf: boolean;
};

type UpgradeOption = {
  upgradeCode: string;
  label: string;
  description: string;
  deltaPriceCents: number;
};

type UpgradeResponse = {
  entitlements?: Entitlements;
  availableUpgrades?: UpgradeOption[];
};

type ViewState = "loading" | "ready" | "unauthorized" | "error" | "comingSoon";

function formatPrice(cents: number) {
  const value = (cents / 100).toFixed(2).replace(".", ",");
  return `+${value} €`;
}

function buildEntitlementsLabel(entitlements: Entitlements | null) {
  if (!entitlements) return "—";
  const items: string[] = [];
  if (entitlements.hasBookPdf) items.push("Livre PDF");
  if (entitlements.hasBookPrint) items.push("Livre imprimé");
  if (entitlements.hasWorkbookPdf) items.push("Cahier PDF");
  if (entitlements.hasWorkbookPrint) items.push("Cahier imprimé");
  if (entitlements.hasCorrectionsPdf) items.push("Corrigés PDF");
  if (!items.length) return "Aucun élément activé";
  return items.join(" • ");
}

export default function UpgradePage() {
  const params = useParams();
  const orderNumber = params.orderNumber as string;
  const [options, setOptions] = useState<UpgradeOption[]>([]);
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [view, setView] = useState<ViewState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null);

  useEffect(() => {
    const run = async () => {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/upgrade-options`, {
          credentials: "include"
        });
        if (res.status === 401 || res.status === 403) {
          setView("unauthorized");
          return;
        }
        if (res.status === 404) {
          setView("comingSoon");
          return;
        }
        if (!res.ok) {
          setView("error");
          return;
        }
        const data = (await res.json()) as UpgradeResponse;
        setEntitlements(data.entitlements ?? null);
        const list = data.availableUpgrades ?? [];
        setOptions(list);
        setView("ready");
      } catch {
        setView("error");
      }
    };
    run();
  }, [orderNumber]);

  const summary = useMemo(() => buildEntitlementsLabel(entitlements), [entitlements]);

  const startCheckout = async (upgradeCode: string) => {
    setSubmitting(upgradeCode);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/upgrade-checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ upgradeCode })
      });
      if (!res.ok) {
        setError("Impossible de lancer le paiement pour le moment.");
        return;
      }
      const payload = (await res.json()) as { checkoutUrl?: string };
      if (payload.checkoutUrl) {
        window.location.href = payload.checkoutUrl;
        return;
      }
      setError("Impossible de lancer le paiement pour le moment.");
    } catch {
      setError("Impossible de lancer le paiement pour le moment.");
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <main className="min-h-screen bg-bgWarm">
      <Container>
        <div className="py-12">
          <h1 className="h2-standard">Compléter votre commande</h1>
          <p className="body-text mt-2 text-textMuted">
            Ajoutez l’impression ou le cahier d’activités — vous gardez vos PDFs.
          </p>

          {view === "unauthorized" ? (
            <div className="mt-8 rounded-xl border border-sand/50 bg-white p-6 shadow-softShadow">
              <p className="body-text text-textMuted">
                Connectez-vous, ou utilisez le lien reçu par email après paiement.
              </p>
              <a className="link mt-4 inline-block" href="/dashboard">
                Retour à ma bibliothèque
              </a>
            </div>
          ) : null}

          {view === "comingSoon" ? (
            <div className="mt-8 rounded-xl border border-sand/50 bg-white p-6 shadow-softShadow">
              <p className="h3-standard">Bientôt disponible</p>
              <p className="body-text mt-2 text-textMuted">
                Cette option arrive juste après le lancement. En attendant, vos PDFs restent disponibles depuis le dashboard.
              </p>
              <a className="link mt-4 inline-block" href="/dashboard">
                Retour à ma bibliothèque
              </a>
            </div>
          ) : null}

          {view === "error" ? (
            <div className="mt-8 rounded-xl border border-sand/50 bg-white p-6 shadow-softShadow">
              <p className="body-text text-textMuted">Une erreur est survenue.</p>
              <a className="link mt-4 inline-block" href="/dashboard">
                Retour à ma bibliothèque
              </a>
            </div>
          ) : null}

          {view === "ready" ? (
            <div className="mt-8 grid gap-6">
              <Card className="shadow-softShadow">
                <p className="small-text text-textMuted">Récapitulatif</p>
                <p className="body-text mt-2 text-textMain">{summary}</p>
              </Card>

              {options.length ? (
                <div>
                  <p className="small-text text-textMuted">Options disponibles</p>
                  <div className="mt-4 grid gap-6 md:grid-cols-2">
                    {options.map((item) => (
                      <Card key={item.upgradeCode} className="shadow-softShadow">
                        <h2 className="h3-standard">{item.label}</h2>
                        <p className="body-text mt-2 text-textMuted">{item.description}</p>
                        <p className="small-text mt-4 text-textMuted">Supplément</p>
                        <p className="mt-1 text-2xl font-semibold text-textMain">
                          {formatPrice(item.deltaPriceCents)}
                        </p>
                        {error ? (
                          <p className="small-text mt-3 text-red-600">{error}</p>
                        ) : null}
                        <Button
                          className="mt-6 w-full"
                          onClick={() => startCheckout(item.upgradeCode)}
                          disabled={Boolean(submitting)}
                        >
                          Commander
                        </Button>
                      </Card>
                    ))}
                  </div>
                </div>
              ) : (
                <Card className="shadow-softShadow">
                  <p className="body-text text-textMuted">
                    Aucune amélioration disponible pour le moment.
                  </p>
                  <a className="link mt-4 inline-block" href="/dashboard">
                    Retour à ma bibliothèque
                  </a>
                </Card>
              )}

              <p className="small-text text-textMuted">
                Le prix affiché est le prix final. Aucun frais à payer à la livraison.
              </p>
            </div>
          ) : null}
        </div>
      </Container>
    </main>
  );
}
