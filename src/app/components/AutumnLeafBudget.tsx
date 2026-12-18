"use client";

import Link from "next/link";
import { Leaf, TreePine } from "lucide-react";
import { useEffect, useState } from "react";
import { getActiveOfferSeason } from "@/lib/seasonal-offers";

export function AutumnLeafBudget({ userSub, votes, ready }: { userSub?: string; votes?: string[]; ready?: boolean }) {
  const season = getActiveOfferSeason();
  const [saved, setSaved] = useState<{ userSub: string; count: number } | null>(null);
  const supplied = votes !== undefined;
  useEffect(() => {
    setSaved(null);
    if (!season || !userSub || supplied) return;
    const controller = new AbortController();
    fetch("/api/user/offer-votes", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      .then(async response => {
        if (!response.ok) throw new Error("Votes unavailable");
        return response.json() as Promise<{ votes: string[] }>;
      })
      .then(result => { if (!controller.signal.aborted && Array.isArray(result.votes)) setSaved({ userSub, count: result.votes.length }); })
      .catch(() => { /* Do not invent an available balance when storage is unavailable. */ });
    return () => controller.abort();
  }, [userSub, supplied, season]);
  const count = !userSub ? 0 : supplied ? ready ? votes.length : null : saved?.userSub === userSub ? saved.count : null;
  const remaining = count == null ? "…" : Math.max(0, 5 - count);
  if (!season) return null;
  const label = season.id === "winter" ? "Arbolitos de Navidad disponibles" : "Hojas de otoño disponibles";
  const Icon = season.id === "winter" ? TreePine : Leaf;
  return <Link href={season.path} className="autumnLeafBudget" data-season={season.id} title={label}
    aria-label={`${label}: ${remaining} de 5`}><Icon size={17} aria-hidden="true" /><span>{remaining}/5</span></Link>;
}
