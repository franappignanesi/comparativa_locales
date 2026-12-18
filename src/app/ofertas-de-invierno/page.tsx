import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BibliotecaClient } from "../biblioteca/BibliotecaClient";
import { getCatalogPage } from "@/lib/catalog";
import { getActiveOfferSeason, OFFER_SEASONS } from "@/lib/seasonal-offers";
import { pageMetadata } from "@/lib/seo";

const season = OFFER_SEASONS.winter;
export const revalidate = 3600;
export const metadata: Metadata = pageMetadata("Ofertas de invierno de Steam: selección Shux | BARATEAM",
  "Nuestra selección de las ofertas de invierno de Steam y las favoritas de la comunidad, con precios regionales y mínimos históricos.", season.path);

export default async function WinterOffersPage() {
  if (getActiveOfferSeason()?.id !== "winter") redirect("/biblioteca");
  const initialPayload = await getCatalogPage({ filter: season.filter, sort: "relevancia", limit: 30, refresh: false, useCachedExchangeRate: true });
  return <BibliotecaClient initialPayload={initialPayload} initialFilter={season.filter} initialSort="relevancia" />;
}
