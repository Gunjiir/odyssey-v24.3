import { Container } from "../../../components/layout/Container";
import { SUPPORT_EMAIL } from "../../../lib/support";

export default function CgvPage() {
  return (
    <Container>
      <div className="py-16">
        <h1 className="h2-standard">Conditions Générales de Vente</h1>
        <p className="mt-4 body-text text-textMuted">
          Les présentes conditions s’appliquent à toute commande passée sur ODYSSEY.
        </p>

        <div className="mt-10 grid gap-6">
          <section>
            <h2 className="h3-standard">Produits</h2>
            <p className="mt-2 body-text text-textMuted">
              ODYSSEY propose un livre personnalisé (PDF et/ou imprimé) et un cahier d’activités
              (PDF et/ou imprimé), selon la formule choisie.
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Commande et paiement</h2>
            <p className="mt-2 body-text text-textMuted">
              Le paiement est effectué avant la création des fichiers.
            </p>
            <p className="body-text text-textMuted">
              Le prix affiché est le prix final, sans frais cachés.
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Accès aux fichiers</h2>
            <p className="mt-2 body-text text-textMuted">
              Les PDFs sont disponibles depuis votre bibliothèque après création.
            </p>
            <p className="body-text text-textMuted">
              Vous pouvez les retélécharger sans limite.
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Impression et livraison</h2>
            <p className="mt-2 body-text text-textMuted">
              Si vous choisissez l’option imprimée, l’impression et la livraison sont déclenchées
              après la création.
            </p>
            <p className="body-text text-textMuted">
              Un suivi peut être disponible selon le transporteur.
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Délais</h2>
            <p className="mt-2 body-text text-textMuted">
              Les délais de création et d’impression peuvent varier selon la charge et les
              prestataires.
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Droit de rétractation et produits personnalisés</h2>
            <p className="mt-2 body-text text-textMuted">
              Conformément aux règles applicables aux biens personnalisés, le droit de rétractation
              peut ne pas s’appliquer une fois la création lancée.
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Service client</h2>
            <p className="mt-2 body-text text-textMuted">Pour toute question : {SUPPORT_EMAIL}</p>
          </section>

          <section>
            <h2 className="h3-standard">Données personnelles</h2>
            <p className="mt-2 body-text text-textMuted">
              Le traitement des données est décrit dans la Politique de Confidentialité.
            </p>
          </section>
        </div>

        <p className="mt-10 small-text text-textMuted">Dernière mise à jour : 2026</p>
      </div>
    </Container>
  );
}
