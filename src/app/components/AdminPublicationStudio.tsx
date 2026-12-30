"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import type { RegionId } from "@/lib/regions";
import { STUDIO_MODE_NAMES, SERIES_MODES, type StudioMode } from "@/lib/publication-studio";
import styles from "./publications.module.css";

const Legacy = dynamic(() => import("./AdminPublications").then(module => module.AdminPublications));
const Editor = dynamic(() => import("./PublicationStudioEditor").then(module => module.PublicationStudioEditor));

export function AdminPublicationStudio({ initialRegion }: { initialRegion: RegionId }) {
  const [mode, setMode] = useState<"offers" | StudioMode>("offers");
  return <div className={styles.generator}>
    <nav className={styles.studioModes} aria-label="Tipo de publicación"><label>Generador<select aria-label="Tipo de publicación" value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
      <optgroup label="Series SHUX">{SERIES_MODES.map(value => <option key={value} value={value}>{STUDIO_MODE_NAMES[value]}</option>)}</optgroup>
      <optgroup label="Otros formatos"><option value="offers">Carrusel de ofertas</option>{(["story", "facebook", "comparison", "versus", "giveaway"] as const).map(value => <option key={value} value={value}>{STUDIO_MODE_NAMES[value]}</option>)}</optgroup>
    </select></label></nav>
    {mode === "offers" ? <Legacy initialRegion={initialRegion} /> : <Editor key={mode} mode={mode} initialRegion={initialRegion} />}
  </div>;
}
