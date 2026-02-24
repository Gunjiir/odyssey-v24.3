import { Container } from "../../../components/layout/Container";
import { SUPPORT_EMAIL } from "../../../lib/support";

export default function PrivacyPage() {
  return (
    <Container>
      <div className="py-16">
        <h1 className="h2-standard">Politique de Confidentialité</h1>
        <p className="mt-4 body-text text-textMuted">
          Nous prenons la confidentialité au sérieux. Cette page explique simplement quelles
          données sont utilisées, pourquoi, et quels sont vos droits.
        </p>

        <div className="mt-10 grid gap-6">
          <section>
            <h2 className="h3-standard">Responsable du traitement</h2>
            <p className="mt-2 body-text text-textMuted">ODYSSEY (micro-entreprise).</p>
            <p className="body-text text-textMuted">
              Contact : {SUPPORT_EMAIL} (à remplacer par votre email support).
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Données que nous traitons</h2>
            <ul className="mt-2 list-disc pl-5 body-text text-textMuted">
              <li>Informations de commande : email, produit choisi, statut de commande.</li>
              <li>
                Informations nécessaires à la personnalisation : prénom de l’enfant, âge,
                préférences (univers, thème émotionnel, passions).
              </li>
              <li>Informations de livraison (si impression) : nom, adresse postale.</li>
              <li>Fichiers optionnels : photos fournies (si vous choisissez d’en importer).</li>
            </ul>
          </section>

          <section>
            <h2 className="h3-standard">Pourquoi nous utilisons ces données</h2>
            <ul className="mt-2 list-disc pl-5 body-text text-textMuted">
              <li>Créer votre livre et/ou cahier personnalisés.</li>
              <li>Vous permettre d’accéder à votre bibliothèque et à vos PDFs.</li>
              <li>Assurer l’impression et la livraison si vous choisissez l’option imprimée.</li>
              <li>Support client.</li>
            </ul>
          </section>

          <section>
            <h2 className="h3-standard">Base légale</h2>
            <ul className="mt-2 list-disc pl-5 body-text text-textMuted">
              <li>Exécution du contrat (création et livraison de votre commande).</li>
              <li>Consentement (uniquement pour les emails marketing si vous l’acceptez).</li>
            </ul>
          </section>

          <section>
            <h2 className="h3-standard">Durée de conservation</h2>
            <p className="mt-2 body-text text-textMuted">
              Nous conservons vos données le temps nécessaire à la création, à la livraison et au
              support.
            </p>
            <p className="body-text text-textMuted">
              Vous pouvez demander la suppression de votre compte et des fichiers associés.
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Partage avec des prestataires</h2>
            <p className="mt-2 body-text text-textMuted">
              Nous utilisons des prestataires techniques uniquement pour exécuter le service
              (paiement, email, stockage, impression si applicable).
            </p>
            <p className="body-text text-textMuted">Nous ne vendons jamais vos données.</p>
          </section>

          <section>
            <h2 className="h3-standard">Vos droits</h2>
            <p className="mt-2 body-text text-textMuted">
              Vous pouvez demander l’accès, la rectification et la suppression de vos données.
            </p>
            <p className="body-text text-textMuted">
              Pour exercer vos droits : {SUPPORT_EMAIL}.
            </p>
          </section>

          <section>
            <h2 className="h3-standard">Sécurité</h2>
            <p className="mt-2 body-text text-textMuted">
              Nous mettons en place des mesures de sécurité pour protéger vos données et limiter
              leur exposition.
            </p>
          </section>
        </div>

        <p className="mt-10 small-text text-textMuted">Dernière mise à jour : 2026</p>
      </div>
    </Container>
  );
}
