import settings from "../../data/seasonal-offers.json";
import autumnSelection from "../../data/autumn-selection.json";
import winterSelection from "../../data/winter-selection.json";
import type { StoreIdentifiers } from "./types";

export type OfferSeasonId = "autumn" | "winter";
export type OfferSelection = Array<StoreIdentifiers & { title: string }>;
export type OfferSeason = {
  id: OfferSeasonId;
  filter: string;
  path: string;
  title: string;
  tokens: string;
  token: string;
  selection: OfferSelection;
  videoId: string | null;
};

export const OFFER_SEASONS: Record<OfferSeasonId, OfferSeason> = {
  autumn: { id: "autumn", filter: "otono", path: "/ofertas-de-otono", title: "Ofertas de otoño",
    tokens: "hojas", token: "hoja", selection: autumnSelection, videoId: "9j-vlNXnpV4" },
  winter: { id: "winter", filter: "invierno", path: "/ofertas-de-invierno", title: "Ofertas de invierno",
    tokens: "arbolitos", token: "arbolito", selection: winterSelection, videoId: settings.winterVideoId }
};

export function getActiveOfferSeason(): OfferSeason | null {
  return settings.activeSeason === "autumn" || settings.activeSeason === "winter" ? OFFER_SEASONS[settings.activeSeason] : null;
}

export function offerSeasonForFilter(filter: string | undefined): OfferSeason | null {
  return Object.values(OFFER_SEASONS).find(season => season.filter === filter) ?? null;
}

export function offerCampaignId(season: OfferSeasonId, year = settings.campaignYear): string {
  return `steam-${season}-${year}`;
}
