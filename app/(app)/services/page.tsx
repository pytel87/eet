import type { Metadata } from "next";
import { listServices } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { Card, CardHeader, PageHeader } from "../../ui";
import { NewServiceForm, ServiceRow } from "./service-forms";

export const metadata: Metadata = { title: "Ceník" };

export default async function ServicesPage() {
  const user = await requireUser();
  const services = await listServices(user.id);
  return (
    <div>
      <PageHeader title="Ceník" description="Služby, které se nabízejí na obrazovce prodeje. Pořadí lze měnit šipkami." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="order-2 lg:order-1">
          <CardHeader title="Služby" description={`${services.length} ${services.length === 1 ? "položka" : services.length < 5 ? "položky" : "položek"}`} />
          {services.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-zinc-500">Zatím žádné služby. Přidejte první vpravo.</p>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {services.map((s, i) => (
                <ServiceRow
                  key={s.id}
                  service={{ id: s.id, name: s.name, price: s.priceCzk.replace(/\.00$/, "").replace(".", ","), active: s.active }}
                  first={i === 0}
                  last={i === services.length - 1}
                />
              ))}
            </ul>
          )}
        </Card>
        <Card className="order-1 self-start lg:order-2">
          <CardHeader title="Nová služba" />
          <div className="p-5">
            <NewServiceForm />
          </div>
        </Card>
      </div>
    </div>
  );
}
