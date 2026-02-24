import { redirect } from "next/navigation";

type PageProps = { params: { token: string } };

export default function RedirectProxy({ params }: PageProps) {
  const base = process.env.BACKEND_API_BASE_URL ?? "";
  if (!base) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16">
        Redirection non configuree.
      </main>
    );
  }
  redirect(`${base.replace(/\/$/, "")}/r/${params.token}`);
}

