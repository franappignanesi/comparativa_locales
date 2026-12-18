import Link from "next/link";
import { Leaf, Snowflake } from "lucide-react";
import { getActiveOfferSeason } from "@/lib/seasonal-offers";

export function MobilePrimaryNav({ current }: { current: "library" | "autumn" | "winter" | "comparison" }) {
  const season = getActiveOfferSeason();
  const Icon = season?.id === "winter" ? Snowflake : Leaf;
  return (
    <nav className="mobilePrimaryNav" aria-label="Secciones principales">
      <Link href="/">Inicio</Link>
      <Link href="/biblioteca" aria-current={current === "library" ? "page" : undefined}>Biblioteca</Link>
      {season ? <Link href={season.path} className={season.id === "winter" ? "mobileWinterLink" : "mobileAutumnLink"} aria-current={current === season.id ? "page" : undefined}><Icon size={14} />{season.title}</Link> : null}
      <Link href="/comparativa-general" aria-current={current === "comparison" ? "page" : undefined}>Comparativa</Link>
    </nav>
  );
}
