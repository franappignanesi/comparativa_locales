"use client";

import { ArrowDown, ArrowUp, Copy, Download, ImagePlus, LoaderCircle, Plus, RefreshCw, Search, ThumbsDown, ThumbsUp, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { REGIONS, type RegionId } from "@/lib/regions";
import { STORES } from "@/lib/types";
import { STORE_NAMES } from "@/lib/seo";
import { MAX_PUBLICATION_IMAGES, publicationCaption, type PublicationGame } from "@/lib/social-publications";
import { duplicateStudioPlate, MODE_PLATES, moveStudioPlate, newStudioDraft, newStudioPlate, PLATE_LABELS, publicationDimensions, restoreStudioDraft, studioPlateError, studioPrices, STUDIO_TEXT_SIZES, studioHasTextSize,
  STUDIO_MODE_NAMES, SERIES_MODES, STUDIO_PRICE_CURRENCIES, studioHasImage,
  type PlateKind, type StudioDraft, type StudioMode, type StudioPlate, type StudioImageLayer } from "@/lib/publication-studio";
import { readPublicationUpload, readStudioDraft, saveStudioDraft } from "@/lib/publication-studio-storage";
import { downloadPublicationImages } from "@/lib/publication-export";
import { PublicationStudioPoster } from "./PublicationStudioPoster";
import styles from "./publications.module.css";

type SearchGame = { id: string; title: string };
const MODE_NAMES = STUDIO_MODE_NAMES;
async function loadGame(id: string, region: RegionId): Promise<PublicationGame> {
  const response = await fetch(`/api/admin/publications?gameId=${encodeURIComponent(id)}&region=${region}`, { cache: "no-store", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? "Tu sesión admin venció. Volvé a iniciar sesión." : "No pudimos cargar el juego. Reintentá.");
  return (await response.json()).game;
}
function draftGameIds(draft: StudioDraft) { return [...new Set([...draft.gameIds, ...draft.plates.map(plate => plate.coverGameId)].filter(Boolean))]; }

export function PublicationStudioEditor({ mode, initialRegion }: { mode: StudioMode; initialRegion: RegionId }) {
  const series = SERIES_MODES.includes(mode);
  const [draft, setDraft] = useState(() => { let index = 0; return newStudioDraft(mode, initialRegion, () => `${mode}-${index++}`); });
  const [games, setGames] = useState<Record<string, PublicationGame>>({});
  const [active, setActive] = useState(draft.plates[0]?.id ?? "");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchGame[]>([]);
  const [searching, setSearching] = useState(false);
  const [gameTarget, setGameTarget] = useState<"first" | "second" | "image">(series || mode === "facebook" ? "image" : "first");
  const [newKind, setNewKind] = useState<PlateKind>(MODE_PLATES[mode][0]);
  const [width, setWidth] = useState(400);
  const viewport = useRef<HTMLDivElement>(null);
  const exports = useRef<HTMLDivElement>(null);
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  const selected = draft.plates.find(plate => plate.id === active) ?? draft.plates[0];
  const dimensions = publicationDimensions(draft.format);
  const disabled = Boolean(busy) || !ready;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setBusy("Restaurando borrador...");
      try {
        const saved = restoreStudioDraft(await readStudioDraft(mode), mode);
        if (cancelled) return;
        if (saved) {
          setDraft(saved); setActive(saved.plates[0]?.id ?? "");
          const restored: Record<string, PublicationGame> = {};
          for (const id of draftGameIds(saved)) {
            if (cancelled) return;
            restored[id] = await loadGame(id, saved.region);
          }
          if (!cancelled) setGames(restored);
        }
      } catch (reason) { if (!cancelled) setError(errorText(reason)); }
      finally { if (!cancelled) { setReady(true); setBusy(""); } }
    })();
    return () => { cancelled = true; };
  }, [mode]);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => { void saveStudioDraft(draft).catch(reason => setError(errorText(reason))); }, 350);
    return () => clearTimeout(timer);
  }, [draft, ready]);

  useEffect(() => {
    if (!ready) return;
    // Flush the latest editorial choices when switching generators, including uploaded images.
    return () => { void saveStudioDraft(latestDraft.current).catch(() => {}); };
  }, [ready]);

  useEffect(() => {
    if (mode === "comparison") return;
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      void fetch(`/api/admin/publications?q=${encodeURIComponent(query)}`, { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error("No pudimos buscar juegos. Revisá tu sesión admin.");
        const data = await response.json();
        if (!controller.signal.aborted) setResults(data.games ?? []);
      }).catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); })
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, mode]);

  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [Boolean(selected)]);

  function edit(changes: Partial<StudioPlate>) {
    if (!selected) return;
    setDraft(current => ({ ...current, plates: current.plates.map(plate => plate.id === selected.id ? { ...plate, ...changes } : plate) }));
  }
  async function chooseGame(id: string) {
    if (disabled) return;
    setBusy("Cargando juego..."); setError("");
    try {
      const game = await loadGame(id, draft.region);
      setGames(current => ({ ...current, [id]: game }));
      if (gameTarget === "image") edit({ coverGameId: id, image: null });
      else setDraft(current => { const gameIds = [...current.gameIds]; gameIds[gameTarget === "second" ? 1 : 0] = id; return { ...current, gameIds }; });
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(""); }
  }
  async function refresh(region = draft.region) {
    setBusy("Consultando precios guardados..."); setError("");
    try {
      const updated: Record<string, PublicationGame> = {};
      for (const id of draftGameIds(draft)) updated[id] = await loadGame(id, region);
      setGames(updated); setDraft(current => ({ ...current, region }));
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(""); }
  }
  async function upload(file: File | undefined, rowId?: string, target: "image" | "logo" | "foreground" = "image") {
    if (!file || !selected || disabled) return;
    setBusy("Procesando imagen..."); setError("");
    try {
      const image = await readPublicationUpload(file);
      edit(rowId ? { rows: selected.rows.map(row => row.id === rowId ? { ...row, image } : row) } : target === "logo" ? { productLogo: image }
        : target === "foreground" ? { foreground: { ...(selected.foreground ?? { x: 50, y: 50, scale: 70 }), image } } : { image, coverGameId: "" });
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(""); }
  }
  async function uploadSubject(file: File | undefined) {
    if (!file || disabled) return;
    setBusy("Procesando PNG del sujeto..."); setError("");
    try {
      const image = await readPublicationUpload(file, { transparentPng: true });
      setDraft(current => ({ ...current, quoteSubject: { ...(current.quoteSubject ?? { x: 50, y: 100, scale: 100 }), image } }));
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(""); }
  }
  function addPlate() {
    if (disabled || draft.plates.length >= MAX_PUBLICATION_IMAGES) return;
    const plate = newStudioPlate(newKind, crypto.randomUUID());
    if (series && plate.kind === "cta") plate.body = "Seguinos en @shuxteam";
    setDraft(current => ({ ...current, plates: [...current.plates, plate] })); setActive(plate.id);
  }
  async function download(all: boolean) {
    if (disabled || !selected) return;
    const plates = all ? draft.plates : [selected];
    const issue = plates.map(plate => studioPlateError(plate, draft.gameIds, games, draft)).find(Boolean);
    if (issue) { setError(issue); return; }
    setError(""); setMessage(""); setBusy("Preparando imágenes...");
    try {
      const wrappers = [...exports.current!.querySelectorAll<HTMLElement>("[data-publication-export]")].filter(node => all || node.dataset.publicationExport === selected.id);
      const priceDrafts = draft.gameIds.flatMap((id, slot) => {
        const game = games[id];
        const pricePlates = plates.filter(plate => plate.kind === "versus-prices" || plate.kind === "game-offer" && plate.gameSlot === slot);
        if (!game || !pricePlates.length) return [];
        const stores = [...new Set(pricePlates.flatMap(plate => plate.stores))];
        return [{ game: { ...game, prices: studioPrices(game, stores) }, headline: game.title, description: "" }];
      });
      const caption = plates.map(plate => [plate.title, mode === "giveaway" ? games[draft.gameIds[0]]?.title : "", plate.body,
        plate.kind === "giveaway-winners" ? plate.winners.map((name, index) => `${index + 1}. ${name}`).join("\n") : "",
        plate.quote, plate.kind === "quote-reveal" ? [plate.speaker, plate.speakerRole].filter(Boolean).join(" · ") : "",
        plate.kind === "bargain-cover" ? `${plate.priceCurrency} ${plate.currentPrice} · ${plate.merchant} · ${plate.referenceDate}${plate.sponsored ? "\nContenido patrocinado" : ""}` : "",
        plate.source ? `Fuente: ${plate.source}` : "", plate.videoUrl].filter(Boolean).join("\n")).join("\n\n") + (priceDrafts.length ? `\n\n${publicationCaption(priceDrafts, MODE_NAMES[mode])}` : "\n\n@shuxteam");
      await downloadPublicationImages({ nodes: wrappers.map(wrapper => ({ node: wrapper.firstElementChild as HTMLElement,
        name: `${String(draft.plates.findIndex(plate => plate.id === wrapper.dataset.publicationExport) + 1).padStart(2, "0")}-${mode}.png` })),
        all, filename: `shux-${mode}-${draft.format}`, caption, progress: setBusy });
      setMessage(all ? "Placas descargadas." : "Imagen descargada.");
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(""); }
  }

  return <section className={styles.generator} aria-label={`Generador: ${MODE_NAMES[mode]}`}>
    <div className={styles.toolbar}><h2>{MODE_NAMES[mode]}</h2><div>
      <select aria-label="Formato de publicación" value={draft.format} disabled={disabled} onChange={event => setDraft(current => ({ ...current, format: event.target.value as StudioDraft["format"] }))}>{mode === "facebook" ? <><option value="facebook-feed">Feed 4:5</option><option value="facebook-square">Cuadrado 1:1</option></> : <><option value="post">Post 4:5</option><option value="story">Historia 9:16</option></>}</select>
      {!series && mode !== "comparison" && mode !== "facebook" ? <select aria-label="País de la publicación" value={draft.region} disabled={disabled} onChange={event => void refresh(event.target.value as RegionId)}>{REGIONS.map(region => <option key={region.id} value={region.id}>{region.label}</option>)}</select> : null}
      <button disabled={disabled} title="Actualizar precios guardados" aria-label="Actualizar precios guardados" onClick={() => void refresh()}><RefreshCw size={17} /></button>
    </div></div>
    {error ? <p className={styles.error} role="alert">{error}</p> : null}
    <div className={styles.workspace}><div className={styles.editor}>
      {mode !== "facebook" ? <fieldset className={styles.settings} disabled={disabled}><legend>Estética</legend>
        <label><input type="checkbox" checked={draft.roundedEdges} onChange={event => setDraft(current => ({ ...current, roundedEdges: event.target.checked }))} />Bordes redondeados</label>
        <label><input type="checkbox" checked={draft.minimalBranding} onChange={event => setDraft(current => ({ ...current, minimalBranding: event.target.checked }))} />Branding minimalista</label>
      </fieldset> : null}
      {mode === "quote" ? <fieldset className={styles.settings} disabled={disabled}><legend>Sujeto de la cita</legend>
        <label className={styles.uploadButton}><ImagePlus size={17} />PNG sin fondo<input type="file" accept="image/png" aria-label="Subir PNG sin fondo del sujeto" onChange={event => { void uploadSubject(event.target.files?.[0]); event.target.value = ""; }} /></label>
        {draft.quoteSubject ? <>
          <img className={styles.subjectPreview} src={draft.quoteSubject.image} alt="Sujeto recortado" />
          <button type="button" onClick={() => setDraft(current => ({ ...current, quoteSubject: null }))}><Trash2 size={15} />Quitar PNG del sujeto</button>
          <details className={styles.cropPanel}><summary>Encuadre del sujeto · ambas placas</summary><ImageLayerControls name="Sujeto" layer={draft.quoteSubject} minScale={50} maxScale={180}
            onChange={changes => setDraft(current => current.quoteSubject ? { ...current, quoteSubject: { ...current.quoteSubject, ...changes } } : current)} /></details>
        </> : null}
      </fieldset> : null}
      {mode !== "comparison" && !(mode === "quote" && selected?.kind.startsWith("quote-")) ? <details className={styles.catalogImages} open={!series || undefined}><summary>{series ? "Portada del catálogo (opcional)" : "Juegos"}</summary><fieldset className={styles.settings} disabled={disabled}><legend>{series || mode === "facebook" ? "Imagen de un juego" : "Juegos"}</legend>
        {!series && mode !== "facebook" ? <label>Destino<select aria-label="Destino del juego" value={gameTarget} onChange={event => setGameTarget(event.target.value as typeof gameTarget)}><option value="first">{mode === "versus" ? "Juego 1" : mode === "giveaway" ? "Juego del sorteo" : "Juego de la historia"}</option>{mode === "versus" ? <option value="second">Juego 2</option> : null}<option value="image">Imagen de esta placa</option></select></label> : null}
        {draft.gameIds.map((id, index) => id ? <span className={styles.selectedGame} key={index}>{index + 1}. {games[id]?.title ?? "Cargando juego..."}</span> : null)}
        <label className={styles.search}><Search size={16} /><input placeholder="Buscar juego..." aria-label="Buscar juego para la placa" value={query} maxLength={120} onChange={event => setQuery(event.target.value)} /></label>
        <div className={styles.results}>{searching ? <span className={styles.status}><LoaderCircle size={16} />Buscando...</span> : results.map(game => <button type="button" key={game.id} onClick={() => void chooseGame(game.id)}><span>{game.title}</span><Plus size={16} /></button>)}</div>
      </fieldset></details> : null}
      <h3>Placas <span>{draft.plates.length}/{MAX_PUBLICATION_IMAGES}</span></h3>
      <ol className={`${styles.queue} ${styles.studioQueue}`}>{draft.plates.map((plate, index) => <li key={plate.id}>
        <button className={selected?.id === plate.id ? styles.current : ""} disabled={disabled} onClick={() => setActive(plate.id)}><span>{index + 1}. {PLATE_LABELS[plate.kind]}</span></button>
        <button disabled={disabled || index === 0} aria-label={`Mover placa ${index + 1} arriba`} title="Mover arriba" onClick={() => setDraft(current => ({ ...current, plates: moveStudioPlate(current.plates, plate.id, -1) }))}><ArrowUp size={15} /></button>
        <button disabled={disabled || index === draft.plates.length - 1} aria-label={`Mover placa ${index + 1} abajo`} title="Mover abajo" onClick={() => setDraft(current => ({ ...current, plates: moveStudioPlate(current.plates, plate.id, 1) }))}><ArrowDown size={15} /></button>
        <button disabled={disabled || draft.plates.length >= MAX_PUBLICATION_IMAGES} aria-label={`Duplicar placa ${index + 1}`} title="Duplicar" onClick={() => { const id = crypto.randomUUID(); setDraft(current => ({ ...current, plates: duplicateStudioPlate(current.plates, plate.id, id) })); setActive(id); }}><Copy size={15} /></button>
        <button disabled={disabled} aria-label={`Quitar placa ${index + 1}`} title="Quitar" onClick={() => setDraft(current => ({ ...current, plates: current.plates.filter(item => item.id !== plate.id) }))}><Trash2 size={15} /></button>
      </li>)}</ol>
      <div className={styles.addPlate}><select aria-label="Tipo de placa nueva" value={newKind} disabled={disabled} onChange={event => setNewKind(event.target.value as PlateKind)}>{MODE_PLATES[mode].map(kind => <option key={kind} value={kind}>{PLATE_LABELS[kind]}</option>)}</select><button disabled={disabled || draft.plates.length >= MAX_PUBLICATION_IMAGES} onClick={addPlate}><Plus size={17} />Agregar placa</button></div>
      {selected ? <>
        {selected.kind !== "image" ? <fieldset className={styles.settings} disabled={disabled}><legend>{PLATE_LABELS[selected.kind]}</legend>
          {!selected.kind.startsWith("quote-") ? <label>Título<input value={selected.title} maxLength={180} onChange={event => edit({ title: event.target.value })} /></label> : null}
          {selected.kind !== "quote-mystery" ? <label>{selected.kind === "quote-reveal" ? "Contexto" : "Texto"}<textarea value={selected.body} maxLength={1600} rows={5} onChange={event => edit({ body: event.target.value })} /></label> : null}
          {studioHasTextSize(selected.kind) ? <label>Tamaño de texto<select aria-label="Tamaño de texto" value={selected.textSize} onChange={event => edit({ textSize: event.target.value as StudioPlate["textSize"] })}>{Object.entries(STUDIO_TEXT_SIZES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label> : null}
          {mode === "facebook" ? <>
            <label>Composición<select aria-label="Composición de Facebook" value={selected.facebookLayout} onChange={event => edit({ facebookLayout: event.target.value === "framed" ? "framed" : "full" })}><option value="full">Imagen completa</option><option value="framed">Imagen enmarcada</option></select></label>
            <label><input type="checkbox" checked={selected.facebookRounded} onChange={event => edit({ facebookRounded: event.target.checked })} />Bordes redondeados</label>
            <label>Oscurecimiento · {selected.facebookShade}%<input aria-label="Oscurecimiento del degradado" type="range" min={35} max={85} value={selected.facebookShade} onChange={event => edit({ facebookShade: Number(event.target.value) })} /></label>
          </> : null}
          <label><input type="checkbox" checked={selected.showEyebrow} onChange={event => edit({ showEyebrow: event.target.checked })} />Mostrar epígrafe</label>
          {selected.showEyebrow ? <label>Epígrafe<input value={selected.eyebrow} maxLength={80} onChange={event => edit({ eyebrow: event.target.value })} /></label> : null}
          {mode === "versus" && selected.kind === "game-feature" ? <label>Juego de la placa<select value={selected.gameSlot} onChange={event => edit({ gameSlot: event.target.value === "1" ? 1 : 0 })}><option value="0">Juego 1</option><option value="1">Juego 2</option></select></label> : null}
          {draft.format === "story" ? <label><input type="checkbox" checked={selected.reserveLink} onChange={event => edit({ reserveLink: event.target.checked })} />Reservar espacio para enlace de Instagram</label> : null}
          {selected.kind === "giveaway-announcement" && draft.format === "post" ? <label><input type="checkbox" checked={selected.showMoreInfo} onChange={event => edit({ showMoreInfo: event.target.checked })} />Mostrar «Más info en la descripción»</label> : null}
        </fieldset> : null}
        {selected.kind === "review-cover" ? <fieldset className={styles.settings} disabled={disabled}><legend>Valoración editorial</legend>
          <div className={styles.verdictChoices}>{(["up", "down", "none"] as const).map(value => <button type="button" key={value} aria-label={value === "up" ? "Recomendado" : value === "down" ? "No recomendado" : "Sin valoración"} title={value === "up" ? "Pulgar arriba" : value === "down" ? "Pulgar abajo" : "Ocultar valoración"} aria-pressed={selected.verdict === value} onClick={() => edit({ verdict: value })}>{value === "up" ? <ThumbsUp size={20} /> : value === "down" ? <ThumbsDown size={20} /> : <X size={20} />}</button>)}</div>
          <label className={styles.uploadButton}><ImagePlus size={17} />Logo del producto<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Subir logo del producto" onChange={event => { void upload(event.target.files?.[0], undefined, "logo"); event.target.value = ""; }} /></label>
          {selected.productLogo ? <button type="button" onClick={() => edit({ productLogo: null })}><Trash2 size={15} />Quitar logo del producto</button> : null}
        </fieldset> : null}
        {selected.kind === "bargain-cover" ? <fieldset className={styles.settings} disabled={disabled}><legend>Oferta del producto</legend>
          <label>Moneda<select value={selected.priceCurrency} onChange={event => edit({ priceCurrency: event.target.value })}>{STUDIO_PRICE_CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</select></label>
          <label>Precio actual<input inputMode="decimal" value={selected.currentPrice} maxLength={30} onChange={event => edit({ currentPrice: event.target.value })} /></label>
          <label>Precio anterior<input inputMode="decimal" value={selected.previousPrice} maxLength={30} onChange={event => edit({ previousPrice: event.target.value })} /></label>
          <label>Tienda<input value={selected.merchant} maxLength={100} onChange={event => edit({ merchant: event.target.value })} /></label>
          <label><input type="checkbox" checked={selected.discounts} onChange={event => edit({ discounts: event.target.checked })} />Mostrar descuento</label>
          <label><input type="checkbox" checked={selected.sponsored} onChange={event => edit({ sponsored: event.target.checked })} />Contenido patrocinado</label>
        </fieldset> : null}
        {selected.kind.startsWith("quote-") ? <fieldset className={styles.settings} disabled={disabled}><legend>Cita</legend>
          <label>Cita textual<textarea value={selected.quote} maxLength={700} rows={5} onChange={event => edit({ quote: event.target.value })} /></label>
          <button type="button" onClick={() => setDraft(current => ({ ...current, plates: current.plates.map(plate => plate.kind.startsWith("quote-") ? { ...plate, quote: selected.quote } : plate) }))}><Copy size={16} />Aplicar cita a ambas placas</button>
          {selected.kind === "quote-reveal" ? <><label>Nombre<input value={selected.speaker} maxLength={100} onChange={event => edit({ speaker: event.target.value })} /></label><label>Cargo o rol<input value={selected.speakerRole} maxLength={140} onChange={event => edit({ speakerRole: event.target.value })} /></label></> : null}
        </fieldset> : null}
        {series && selected.kind !== "quote-mystery" ? <fieldset className={styles.settings} disabled={disabled}><legend>Referencia</legend>
          <label>{selected.kind === "timeline-event" ? "Año o fecha del hito" : selected.kind === "bargain-cover" ? "Fecha de referencia" : "Fecha (opcional)"}<input value={selected.referenceDate} maxLength={80} onChange={event => edit({ referenceDate: event.target.value })} /></label>
          <label>Fuente o crédito<input value={selected.source} maxLength={300} onChange={event => edit({ source: event.target.value })} /></label>
        </fieldset> : null}
        {["video-cover", "quote-mystery", "timeline-cover"].includes(selected.kind) ? <fieldset className={styles.settings} disabled={disabled}><legend>Llamado a la acción</legend>
          <label><input type="checkbox" checked={selected.showCta} onChange={event => edit({ showCta: event.target.checked })} />Mostrar llamado a la acción</label>
          {selected.showCta ? <label>Texto del llamado<input value={selected.ctaText} maxLength={120} onChange={event => edit({ ctaText: event.target.value })} /></label> : null}
          {selected.kind === "video-cover" ? <label>Enlace del video<input type="url" value={selected.videoUrl} maxLength={2048} onChange={event => edit({ videoUrl: event.target.value })} /></label> : null}
        </fieldset> : null}
        {selected.kind === "giveaway-winners" ? <fieldset className={styles.settings} disabled={disabled}><legend>Ganadores</legend>
          <label>Cantidad de ganadores<select aria-label="Cantidad de ganadores" value={selected.winners.length} onChange={event => edit({ winners: Array.from({ length: Number(event.target.value) }, (_, index) => selected.winners[index] ?? "") })}>{[1, 2, 3, 4, 5].map(count => <option key={count} value={count}>{count}</option>)}</select></label>
          {selected.winners.map((name, index) => <label key={index}>Ganador {index + 1}<input maxLength={70} value={name} onChange={event => edit({ winners: selected.winners.map((value, position) => position === index ? event.target.value : value) })} /></label>)}
        </fieldset> : null}
        {selected.kind === "trivia-cover" ? <fieldset className={styles.settings} disabled={disabled}><legend>Imagen principal</legend>
          <label className={styles.uploadButton}><ImagePlus size={17} />Subir imagen principal<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Subir imagen principal" onChange={event => { void upload(event.target.files?.[0], undefined, "foreground"); event.target.value = ""; }} /></label>
          {selected.foreground ? <>
            <button type="button" onClick={() => edit({ foreground: null })}><Trash2 size={15} />Quitar imagen principal</button>
            <details className={styles.cropPanel}><summary>Encuadre y tamaño de la imagen principal</summary><ImageLayerControls name="Imagen principal" layer={selected.foreground} minScale={25} maxScale={90} onChange={changes => edit({ foreground: { ...selected.foreground!, ...changes } })} /></details>
          </> : null}
        </fieldset> : null}
        {studioHasImage(selected.kind) ? <fieldset className={styles.settings} disabled={disabled}><legend>{selected.kind.startsWith("versus-") ? "Portadas" : selected.kind === "trivia-cover" ? "Imagen de fondo" : "Imagen"}</legend>
          {selected.kind !== "versus-prices" ? <>
          <label className={styles.uploadButton}><ImagePlus size={17} />{selected.kind === "trivia-cover" ? "Subir imagen de fondo" : "Subir imagen"}<input type="file" accept="image/png,image/jpeg,image/webp" aria-label={selected.kind === "trivia-cover" ? "Subir imagen de fondo" : "Subir imagen de la placa"} onChange={event => { void upload(event.target.files?.[0]); event.target.value = ""; }} /></label>
          {selected.image || selected.coverGameId ? <button onClick={() => edit({ image: null, coverGameId: "" })}><Trash2 size={15} />{selected.kind === "trivia-cover" ? "Quitar imagen de fondo" : "Quitar imagen personalizada"}</button> : null}
          </> : null}
          {series ? <label>Ajuste de imagen<select value={selected.imageFit} onChange={event => edit({ imageFit: event.target.value === "contain" ? "contain" : "cover" })}><option value="cover">Rellenar y recortar</option><option value="contain">Imagen completa</option></select></label> : null}
          {(selected.kind === "versus-cover" || selected.kind === "versus-prices" ? [0, 1] : [0]).map(slot => mode === "giveaway" || mode === "facebook"
            ? <div key={slot} className={styles.cropPanel}><h4>{mode === "facebook" ? "Encuadre de imagen de fondo" : "Encuadre de portada"}</h4><CoverCropInputs plate={selected} slot={slot} onChange={edit} /></div>
            : <details key={slot} className={styles.cropPanel}><summary>{selected.kind.startsWith("versus-") ? `Encuadre · ${games[draft.gameIds[slot]]?.title ?? `Juego ${slot + 1}`}` : "Encuadre de imagen"}</summary><CoverCropInputs plate={selected} slot={slot} onChange={edit} /></details>)}
        </fieldset> : null}
        {["game-offer", "versus-prices"].includes(selected.kind) ? <fieldset className={styles.settings} disabled={disabled}><legend>Precios</legend>
          <div className={styles.storeChoices}>{STORES.map(store => <label key={store}><input type="checkbox" checked={selected.stores.includes(store)} onChange={event => edit({ stores: event.target.checked ? [...selected.stores, store] : selected.stores.filter(item => item !== store) })} />{STORE_NAMES[store]}</label>)}</div>
          <label><input type="checkbox" checked={selected.discounts} onChange={event => edit({ discounts: event.target.checked })} />Mostrar descuentos</label>
          <label><input type="checkbox" checked={selected.lows} onChange={event => edit({ lows: event.target.checked })} />Mostrar mínimos históricos</label>
        </fieldset> : null}
        {selected.kind === "bar-chart" ? <fieldset className={styles.settings} disabled={disabled}><legend>Elementos del gráfico</legend>
          <label>Unidad<input value={selected.unit} maxLength={20} placeholder="FPS, %, GB..." onChange={event => edit({ unit: event.target.value })} /></label>
          {selected.rows.map((row, index) => <div className={styles.chartRowEditor} key={row.id}>
            <label>Nombre {index + 1}<input value={row.label} maxLength={70} onChange={event => edit({ rows: selected.rows.map(item => item.id === row.id ? { ...item, label: event.target.value } : item) })} /></label>
            <label>Valor<input inputMode="decimal" value={row.value} maxLength={30} onChange={event => edit({ rows: selected.rows.map(item => item.id === row.id ? { ...item, value: event.target.value } : item) })} /></label>
            <label><input type="checkbox" checked={row.showValue} onChange={event => edit({ rows: selected.rows.map(item => item.id === row.id ? { ...item, showValue: event.target.checked } : item) })} />Mostrar valor</label>
            <label className={styles.uploadButton}><ImagePlus size={15} />PNG / imagen<input type="file" accept="image/png,image/jpeg,image/webp" aria-label={`Imagen del elemento ${index + 1}`} onChange={event => { void upload(event.target.files?.[0], row.id); event.target.value = ""; }} /></label>
            <div className={styles.rowActions}>{row.image ? <button title="Quitar imagen" aria-label={`Quitar imagen del elemento ${index + 1}`} onClick={() => edit({ rows: selected.rows.map(item => item.id === row.id ? { ...item, image: null } : item) })}><ImagePlus size={15} /></button> : null}
              <button disabled={index === 0} title="Mover arriba" aria-label={`Mover elemento ${index + 1} arriba`} onClick={() => { const rows = [...selected.rows]; [rows[index], rows[index - 1]] = [rows[index - 1], rows[index]]; edit({ rows }); }}><ArrowUp size={15} /></button>
              <button disabled={index === selected.rows.length - 1} title="Mover abajo" aria-label={`Mover elemento ${index + 1} abajo`} onClick={() => { const rows = [...selected.rows]; [rows[index], rows[index + 1]] = [rows[index + 1], rows[index]]; edit({ rows }); }}><ArrowDown size={15} /></button>
              <button title="Quitar elemento" aria-label={`Quitar elemento ${index + 1}`} onClick={() => edit({ rows: selected.rows.filter(item => item.id !== row.id) })}><Trash2 size={15} /></button>
            </div>
          </div>)}
          <button disabled={selected.rows.length >= 12} onClick={() => edit({ rows: [...selected.rows, { id: crypto.randomUUID(), label: "", value: "", image: null, showValue: true }] })}><Plus size={17} />Agregar elemento ({selected.rows.length}/12)</button>
        </fieldset> : null}
      </> : null}
    </div><div className={styles.preview}>
      <div className={styles.previewBar}><span>{dimensions.width} × {dimensions.height}</span><span>{selected ? `${draft.plates.indexOf(selected) + 1} / ${draft.plates.length}` : ""}</span></div>
      {selected ? <div className={styles.viewport} ref={viewport} data-preview="true" style={{ aspectRatio: `${dimensions.width}/${dimensions.height}` }}><div style={{ height: dimensions.height, transform: `scale(${width / dimensions.width})`, transformOrigin: "top left" }}><PublicationStudioPoster key={`${selected.id}-${draft.format}`} draft={draft} plate={selected} games={games} index={draft.plates.indexOf(selected)} /></div></div> : <div className={styles.empty}><ImagePlus size={32} /><p>Sin placas</p></div>}
      <div className={styles.actions}><button disabled={disabled || !selected} onClick={() => void download(false)}><Download size={17} />PNG</button><button disabled={disabled || !selected} onClick={() => void download(true)}><Download size={17} />Todas las placas ZIP</button></div>
      <p className={styles.status} role="status">{busy ? <><LoaderCircle size={16} />{busy}</> : message || (ready ? "Borrador local" : "")}</p>
      {selected && studioPlateError(selected, draft.gameIds, games, draft) ? <p className={styles.status}>{studioPlateError(selected, draft.gameIds, games, draft)}</p> : null}
    </div></div>
    <div className={styles.exportRoot} ref={exports} aria-hidden="true">{draft.plates.map((plate, index) => <div key={`${plate.id}-${draft.format}`} data-publication-export={plate.id}><PublicationStudioPoster draft={draft} plate={plate} games={games} index={index} /></div>)}</div>
  </section>;
}
function ImageLayerControls({ name, layer, minScale, maxScale, onChange }: { name: string; layer: StudioImageLayer; minScale: number; maxScale: number; onChange: (changes: Partial<StudioImageLayer>) => void }) {
  return <>
    <label>Posición horizontal · {layer.x}%<input type="range" aria-label={`${name}: posición horizontal`} min={0} max={100} value={layer.x} onChange={event => onChange({ x: Number(event.target.value) })} /></label>
    <label>Posición vertical · {layer.y}%<input type="range" aria-label={`${name}: posición vertical`} min={0} max={100} value={layer.y} onChange={event => onChange({ y: Number(event.target.value) })} /></label>
    <label>Tamaño · {layer.scale}%<input type="range" aria-label={`${name}: tamaño`} min={minScale} max={maxScale} value={layer.scale} onChange={event => onChange({ scale: Number(event.target.value) })} /></label>
  </>;
}
function CoverCropInputs({ plate, slot, onChange }: { plate: StudioPlate; slot: number; onChange: (changes: Partial<StudioPlate>) => void }) {
  return <>
    <label>Centro horizontal · {slot + 1}<input aria-label={`Centro horizontal de portada ${slot + 1}`} type="range" min={0} max={100} value={slot === 0 ? plate.imageX : plate.secondX} onChange={event => onChange(slot === 0 ? { imageX: Number(event.target.value) } : { secondX: Number(event.target.value) })} /></label>
    <label>Centro vertical · {slot + 1}<input aria-label={`Centro vertical de portada ${slot + 1}`} type="range" min={0} max={100} value={slot === 0 ? plate.imageY : plate.secondY} onChange={event => onChange(slot === 0 ? { imageY: Number(event.target.value) } : { secondY: Number(event.target.value) })} /></label>
  </>;
}
function errorText(reason: unknown) { return reason instanceof Error ? reason.message : "No pudimos completar la operación."; }
