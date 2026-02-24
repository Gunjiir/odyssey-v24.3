import { Container } from "../../../components/layout/Container";
import Link from "next/link";

export default function CancelPage() {
  return (
    <Container>
      <div className="py-16">
        <h1 className="h2-standard">Paiement annulé</h1>
        <p className="mt-2 body-text text-gray-700">Vous pouvez réessayer quand vous voulez.</p>
        <Link href="/choose" className="link mt-4 inline-block">
          Retour au choix
        </Link>
      </div>
    </Container>
  );
}
