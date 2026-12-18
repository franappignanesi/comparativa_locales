import Link from "next/link";
import { Leaf, Snowflake } from "lucide-react";
import { getActiveOfferSeason } from "@/lib/seasonal-offers";

export function AutumnNavLink({ active = false }: { active?: boolean }) {
  const season = getActiveOfferSeason();
  if (!season) return null;
  const Icon = season.id === "winter" ? Snowflake : Leaf;
  return <Link href={season.path} className={`sideLink autumnNavLink${season.id === "winter" ? " winterNavLink" : ""}${active ? " active" : ""}`}><Icon size={20} />{season.title}</Link>;
}
