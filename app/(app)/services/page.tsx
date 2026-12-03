import type { Metadata } from "next";
import { listServices } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { Card, PageTitle } from "../../ui";
import { NewServiceForm, ServiceRow } from "./service-forms";

export const metadata: Metadata = { title: "Ceník" };

export default async function ServicesPage() {
  const user = await requireUser();
  const services = await listServices(user.id);
  return (
    <div className="space-y-4">
      <PageTitle>Ceník</PageTitle>
      <Card>
        <h2 className="mb-3 font-semibold">Nová služba</h2>
        <NewServiceForm />
      </Card>
      {services.length > 0 && (
        <ul className="space-y-2">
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
    </div>
  );
}
