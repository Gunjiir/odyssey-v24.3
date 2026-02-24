import { redirect } from "next/navigation";

type PageProps = { params: { token: string } };

export default function DashboardProxy({ params }: PageProps) {
  const base = process.env.BACKEND_API_BASE_URL ?? "";
  if (!base) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16">
        Tableau de bord non configuré.
      </main>
    );
  }
  const url = `${base.replace(/\/$/, "")}/d/${params.token}`;
  redirect(url);
}