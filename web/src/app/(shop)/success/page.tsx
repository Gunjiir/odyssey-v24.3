import { Container } from "../../../components/layout/Container";
import Link from "next/link";

export default function SuccessPage() {
  return (
    <Container>
      <div className="py-16">
        <h1 className="h2-standard">Merci !</h1>
        <p className="mt-2 body-text text-gray-700">Votre creation est en cours.</p>
        <p className="mt-2 body-text text-gray-700">
          Nous envoyons votre PDF a l'email de paiement.
        </p>
        <Link href="/dashboard" className="link mt-4 inline-block">
          Acceder au dashboard
        </Link>
      </div>
    </Container>
  );
}
