import type { Metadata } from "next";
import Link from "next/link";
import { parseAmount } from "@/lib/eet/format";
import { getProfile } from "@/lib/server/eet-service";
import { listServices } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { btn } from "../ui";
import { SaleForm } from "./sale-form";

export const metadata: Metadata = { title: "Nový prodej" };

export default async function NewSalePage() {
  const user = await requireUser();
  const [services, profile] = await Promise.all([listServices(user.id, { activeOnly: true }), getProfile(user.id)]);

  if (!profile?.hasCertificate)
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-xl font-semibold">Vítejte v pokladně</h1>
        <p className="mb-6 mt-2 text-zinc-500">Než začnete prodávat, vyplňte údaje pro EET a nahrajte certifikát.</p>
        <Link href="/settings" className={btn.primary}>
          Otevřít nastavení
        </Link>
      </div>
    );

  return (
    <SaleForm
      services={services.map((s) => ({ id: s.id, name: s.name, priceHalere: parseAmount(s.priceCzk) }))}
      environment={profile.environment}
      hasBankAccount={!!profile.bankIban}
    />
  );
}
