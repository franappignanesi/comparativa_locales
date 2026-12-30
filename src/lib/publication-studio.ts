import { STORES, type StoreId } from "./types";
import { REGIONS, type RegionId } from "./regions";
import { MAX_PUBLICATION_IMAGES, type PublicationGame } from "./social-publications";

export type StudioMode = "news" | "story" | "comparison" | "versus" | "giveaway" | "facebook" | "review" | "bargain" | "trivia" | "quote" | "video" | "timeline";
export type StudioFormat = "post" | "story" | "facebook-feed" | "facebook-square";
export type PlateKind = "headline-image" | "text-image" | "text" | "image-caption" | "cta" | "game-offer" | "versus-cover" | "game-feature" | "versus-prices" | "bar-chart" | "giveaway-announcement" | "giveaway-winners" | "image" | "review-cover" | "news-cover" | "bargain-cover" | "trivia-cover" | "quote-mystery" | "quote-reveal" | "video-cover" | "timeline-cover" | "timeline-event";
export const STUDIO_MODE_NAMES: Record<StudioMode, string> = { news: "Noticias", story: "Historia de juego", comparison: "Gráfico comparativo", versus: "Versus", giveaway: "Sorteo", facebook: "Post comunidad",
  review: "Reviews", bargain: "Ofertones", trivia: "Curiosidades y efemérides", quote: "¿Quién lo dijo?", video: "Video del domingo", timeline: "Línea de tiempo" };
export const SERIES_MODES: StudioMode[] = ["news", "review", "bargain", "trivia", "quote", "video", "timeline"];
export const SHARED_EXTRA_PLATES: PlateKind[] = ["text-image", "image", "text", "cta"];
export const SERIES_PLATES: PlateKind[] = ["review-cover", "news-cover", "bargain-cover", "trivia-cover", "quote-mystery", "quote-reveal", "video-cover", "timeline-cover", "timeline-event"];
export const PLATE_LABELS: Record<PlateKind, string> = {
  "headline-image": "Título + imagen", "text-image": "Texto + imagen", text: "Solo texto", "image-caption": "Foto con epígrafe",
  cta: "Cierre / CTA", "game-offer": "Oferta de juego", "versus-cover": "Portada versus", "game-feature": "Presentación de juego",
  "versus-prices": "Comparación de precios", "bar-chart": "Gráfico de barras",
  "giveaway-announcement": "Anuncio del sorteo", "giveaway-winners": "Ganadores del sorteo",
  image: "Solo imagen", "review-cover": "Portada de review", "news-cover": "Portada de noticia", "bargain-cover": "Ofertón de producto",
  "trivia-cover": "Curiosidad / efeméride", "quote-mystery": "Cita: incógnita", "quote-reveal": "Cita: revelación", "video-cover": "Estreno de video", "timeline-cover": "Portada biográfica", "timeline-event": "Hito de la línea de tiempo",
};
export const MODE_PLATES: Record<StudioMode, PlateKind[]> = {
  news: ["news-cover", ...SHARED_EXTRA_PLATES, "headline-image", "image-caption"],
  story: ["game-offer", "cta"], comparison: ["bar-chart"],
  versus: ["versus-cover", "game-feature", "versus-prices", "text-image", "text", "image-caption", "cta"],
  giveaway: ["giveaway-announcement", "giveaway-winners"],
  facebook: ["headline-image", "text-image", "text", "image-caption"],
  review: ["review-cover", ...SHARED_EXTRA_PLATES], bargain: ["bargain-cover", ...SHARED_EXTRA_PLATES],
  trivia: ["trivia-cover", ...SHARED_EXTRA_PLATES], quote: ["quote-mystery", "quote-reveal", ...SHARED_EXTRA_PLATES],
  video: ["video-cover", ...SHARED_EXTRA_PLATES], timeline: ["timeline-cover", "timeline-event", ...SHARED_EXTRA_PLATES],
};
export type ChartRow = { id: string; label: string; value: string; image: string | null; showValue: boolean };
export const STUDIO_TEXT_SIZES = { small: "Pequeño", medium: "Mediano", large: "Grande", xlarge: "Extra grande" } as const;
export type StudioTextSize = keyof typeof STUDIO_TEXT_SIZES;
export function studioHasTextSize(kind: PlateKind) {
  return ["headline-image", "text-image", "text", "image-caption", "cta", "game-feature", ...SERIES_PLATES].includes(kind);
}
export function studioHasImage(kind: PlateKind) {
  return ["headline-image", "text-image", "image-caption", "image", "game-offer", "game-feature", "versus-cover", "versus-prices", "giveaway-announcement", "giveaway-winners", ...SERIES_PLATES.filter(kind => !kind.startsWith("quote-"))].includes(kind);
}
export function studioTextSizes(kind: PlateKind, size: StudioTextSize = "medium") {
  const factor = { small: 0.8, medium: 1, large: 1.25, xlarge: 1.5 }[size];
  return { title: Math.round((kind === "cta" ? 96 : 88) * factor),
    body: Math.round((kind === "text" ? 58 : kind === "cta" ? 46 : 36) * factor) };
}
export type StudioImageLayer = { image: string; x: number; y: number; scale: number };
export type StudioPlate = {
  id: string; kind: PlateKind; title: string; body: string; eyebrow: string; showEyebrow: boolean;
  image: string | null; coverGameId: string; imageX: number; imageY: number; secondX: number; secondY: number;
  gameSlot: 0 | 1; stores: StoreId[]; discounts: boolean; lows: boolean; reserveLink: boolean;
  rows: ChartRow[]; unit: string; showMoreInfo: boolean; winners: string[]; textSize: StudioTextSize;
  facebookLayout: "full" | "framed"; facebookRounded: boolean; facebookShade: number;
  source: string; referenceDate: string; verdict: "up" | "down" | "none"; productLogo: string | null;
  currentPrice: string; previousPrice: string; priceCurrency: string; merchant: string; sponsored: boolean;
  quote: string; speaker: string; speakerRole: string; videoUrl: string; ctaText: string; showCta: boolean; imageFit: "cover" | "contain";
  foreground: StudioImageLayer | null;
};
export type StudioDraft = { version: 1; mode: StudioMode; format: StudioFormat; region: RegionId; gameIds: string[]; plates: StudioPlate[]; minimalBranding: boolean; roundedEdges: boolean; quoteSubject: StudioImageLayer | null };
export const publicationDimensions = (format: StudioFormat) => format.startsWith("facebook-")
  ? { width: 1440, height: format === "facebook-square" ? 1440 : 1800 }
  : { width: 1080, height: format === "story" ? 1920 : 1350 };
export function newStudioPlate(kind: PlateKind, id: string): StudioPlate {
  return { id, kind, title: kind === "giveaway-announcement" ? "¡SORTEO!" : kind === "giveaway-winners" ? "¡Tenemos ganadores!" : kind === "cta" ? "¿Qué opinás?" : kind === "bar-chart" ? "Comparativa" : kind === "versus-cover" ? "¿Con cuál te quedás?" : "",
    body: kind === "cta" ? "Compará precios, consultá históricos y creá tu wishlist en BARATEAM 🤙" : "", eyebrow: "LA SELECCIÓN DE SHUX", showEyebrow: false,
    image: null, coverGameId: "", imageX: 50, imageY: 50, secondX: 50, secondY: 50, gameSlot: 0, textSize: "medium", facebookLayout: "full", facebookRounded: true, facebookShade: 60,
    stores: [...STORES], discounts: true, lows: true, reserveLink: kind === "game-offer" || kind === "giveaway-announcement", rows: [], unit: "", showMoreInfo: true, winners: [""],
    source: "", referenceDate: "", verdict: "up", productLogo: null, currentPrice: "", previousPrice: "", priceCurrency: "ARS", merchant: "", sponsored: false, foreground: null,
    quote: "", speaker: "", speakerRole: "", videoUrl: "", ctaText: kind === "video-cover" ? "Link al video en la descripción" : kind === "timeline-cover" ? "Su historia" : "Deslizá para ver la respuesta", showCta: true, imageFit: "cover",
    ...(SERIES_PLATES.includes(kind) ? { showEyebrow: true, eyebrow: ({ "review-cover": "REVIEW", "news-cover": "ACTUALIDAD", "bargain-cover": "OFERTÓN", "trivia-cover": "¿SABÍAS QUE?", "quote-mystery": "¿QUIÉN LO DIJO?", "quote-reveal": "¿QUIÉN LO DIJO?", "video-cover": "NUEVO VIDEO", "timeline-cover": "SHUX ICONS", "timeline-event": "SHUX ICONS" } as Partial<Record<PlateKind, string>>)[kind]! } : {}) };
}
export function newStudioDraft(mode: StudioMode, region: RegionId, id: () => string): StudioDraft {
  const kinds = mode === "versus" ? ["versus-cover", "game-feature", "game-feature", "versus-prices", "cta"] as PlateKind[]
    : mode === "facebook" ? ["headline-image"] as PlateKind[] : mode === "giveaway" ? MODE_PLATES.giveaway : mode === "news" ? ["news-cover", "text-image", "text", "image", "cta"] as PlateKind[]
    : mode === "story" ? ["game-offer"] as PlateKind[] : mode === "quote" ? ["quote-mystery", "quote-reveal"] as PlateKind[]
    : mode === "timeline" ? ["timeline-cover", "timeline-event"] as PlateKind[] : SERIES_MODES.includes(mode) ? [MODE_PLATES[mode][0]] : ["bar-chart"] as PlateKind[];
  const plates = kinds.map(kind => newStudioPlate(kind, id()));
  if (mode === "versus") plates[2].gameSlot = 1;
  if (mode === "news") { plates[0].title = "Nueva noticia"; plates.at(-1)!.body = "Seguinos en @shuxteam"; }
  if (mode === "facebook") plates[0].title = "Nueva publicación";
  if (SERIES_MODES.includes(mode)) for (const plate of plates) if (plate.kind === "cta") plate.body = "Seguinos en @shuxteam";
  return { version: 1, mode, format: mode === "facebook" ? "facebook-feed" : mode === "story" ? "story" : "post", region, gameIds: [], plates, minimalBranding: mode === "facebook", roundedEdges: true, quoteSubject: null };
}

export function moveStudioPlate(plates: StudioPlate[], id: string, direction: -1 | 1) {
  const index = plates.findIndex(plate => plate.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= plates.length) return plates;
  const next = [...plates];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
export function duplicateStudioPlate(plates: StudioPlate[], id: string, newId: string) {
  const index = plates.findIndex(plate => plate.id === id);
  if (index < 0 || plates.length >= MAX_PUBLICATION_IMAGES) return plates;
  const copy = { ...plates[index], id: newId, foreground: plates[index].foreground ? { ...plates[index].foreground } : null, stores: [...plates[index].stores], winners: [...plates[index].winners], rows: plates[index].rows.map((row, i) => ({ ...row, id: `${newId}-${i}` })) };
  return [...plates.slice(0, index + 1), copy, ...plates.slice(index + 1)];
}
export function chartNumber(value: string): number | null {
  if (!/^\d+(?:[.,]\d+)?$/.test(value.trim())) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1e12 ? parsed : null;
}
export const STUDIO_PRICE_CURRENCIES = ["ARS", "USD", "EUR", "MXN", "CLP", "PEN"];
export function studioProductPrice(plate: StudioPlate) {
  const current = chartNumber(plate.currentPrice);
  const previous = chartNumber(plate.previousPrice);
  const currency = STUDIO_PRICE_CURRENCIES.includes(plate.priceCurrency) ? plate.priceCurrency : "ARS";
  const format = (value: number) => `${currency} ${new Intl.NumberFormat("es-AR", { minimumFractionDigits: currency === "ARS" || currency === "CLP" ? 0 : 2, maximumFractionDigits: 2 }).format(value)}`;
  return { current, previous, currentLabel: current == null ? "" : current === 0 ? "GRATIS" : format(current), previousLabel: previous == null ? "" : format(previous),
    discount: current != null && previous != null && previous > current ? Math.round((1 - current / previous) * 100) : null };
}
export function studioPrices(game: PublicationGame | undefined, stores: StoreId[]) {
  const prices = game?.prices.filter(price => stores.includes(price.store) && price.amount != null && !price.stale) ?? [];
  const comparable = prices.flatMap(price => price.comparisonAmount != null ? [price.comparisonAmount] : []);
  const cheapest = comparable.length ? Math.min(...comparable) : null;
  return prices.map(price => ({ ...price, cheapest: cheapest == null ? price.cheapest : price.comparisonAmount === cheapest }));
}
export function studioPlateError(plate: StudioPlate, gameIds: string[], games: Record<string, PublicationGame>, draft?: Pick<StudioDraft, "quoteSubject">): string | null {
  if (SERIES_PLATES.includes(plate.kind)) {
    if (plate.kind.startsWith("quote-")) {
      if (!plate.quote.trim()) return "Completá la cita.";
      if (!draft?.quoteSubject?.image) return "Subí un PNG sin fondo del sujeto para ambas placas.";
      if (plate.kind === "quote-reveal" && !plate.speaker.trim()) return "Completá el nombre de quien dijo la frase.";
    } else if (!plate.title.trim()) return "Completá el título de esta placa.";
    if (plate.kind === "timeline-event" && !plate.referenceDate.trim()) return "Completá el año o la fecha del hito.";
    if (plate.kind === "bargain-cover") {
      const price = studioProductPrice(plate);
      if (price.current == null) return "Completá un precio actual válido, sin separador de miles.";
      if (plate.previousPrice.trim() && (price.previous == null || price.previous <= price.current)) return "El precio anterior debe ser mayor que el actual.";
      if (!plate.merchant.trim() || !plate.referenceDate.trim()) return "Completá la tienda y la fecha de referencia del precio.";
    }
    if (plate.videoUrl && !safePublicationLink(plate.videoUrl)) return "El enlace del video debe ser una URL HTTPS válida.";
  }
  if ((SERIES_PLATES.includes(plate.kind) && !plate.kind.startsWith("quote-") || plate.kind === "image") && !plate.image && !(plate.kind === "trivia-cover" && plate.foreground?.image) && !games[plate.coverGameId]?.coverUrl && !games[gameIds[plate.gameSlot]]?.coverUrl) return "Elegí una imagen o una portada para esta placa.";
  if (plate.kind === "giveaway-announcement" || plate.kind === "giveaway-winners") {
    if (!games[gameIds[0]]) return "Elegí el juego del sorteo.";
    if (!plate.image && !games[plate.coverGameId]?.coverUrl && !games[gameIds[0]]?.coverUrl) return "Elegí una portada para el sorteo.";
    if (!plate.title.trim()) return "Completá el título del sorteo.";
    if (plate.kind === "giveaway-winners" && (plate.winners.length < 1 || plate.winners.length > 5 || plate.winners.some(name => !name.trim()))) return "Completá los nombres de los ganadores (de 1 a 5).";
  }
  if (["headline-image", "text-image", "image-caption"].includes(plate.kind) && !plate.image && !games[plate.coverGameId]?.coverUrl && !games[gameIds[plate.gameSlot]]?.coverUrl) return "Elegí una imagen o una portada para esta placa.";
  if ((plate.kind === "text" || plate.kind === "cta") && !plate.title.trim() && !plate.body.trim()) return "Completá el texto de esta placa.";
  if (plate.kind === "bar-chart") {
    if (!plate.rows.length) return "Agregá al menos un elemento al gráfico.";
    if (plate.rows.some(row => !row.label.trim() || chartNumber(row.value) == null)) return "Completá los nombres y valores del gráfico con números positivos o cero.";
  }
  if (plate.kind === "versus-cover" || plate.kind === "versus-prices") {
    if (!gameIds[0] || !gameIds[1] || gameIds[0] === gameIds[1] || !games[gameIds[0]] || !games[gameIds[1]]) return "Elegí dos juegos distintos.";
  }
  const slots = plate.kind === "versus-prices" ? [0, 1] : plate.kind === "game-offer" || plate.kind === "game-feature" ? [plate.gameSlot] : [];
  for (const slot of slots) {
    const game = games[gameIds[slot]];
    if (!game) return "Elegí el juego de esta placa.";
    if ((plate.kind === "game-offer" || plate.kind === "versus-prices") && !studioPrices(game, plate.stores).length) return "No hay precios recientes en las tiendas seleccionadas.";
  }
  return null;
}

function safeImage(value: unknown): string | null {
  return typeof value === "string" && value.length <= 5_000_000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : null;
}
function restoreImageLayer(value: unknown, subject = false): StudioImageLayer | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  const image = safeImage(data.image);
  if (!image || subject && !image.startsWith("data:image/png;base64,")) return null;
  const number = (value: unknown, min: number, max: number, fallback: number) => typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
  return { image, x: number(data.x, 0, 100, 50), y: number(data.y, 0, 100, subject ? 100 : 50), scale: number(data.scale, subject ? 50 : 25, subject ? 180 : 90, subject ? 100 : 70) };
}
function safePublicationLink(value: string): boolean {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}
export function restoreStudioDraft(value: unknown, mode: StudioMode): StudioDraft | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (data.version !== 1 || data.mode !== mode || !Array.isArray(data.plates) || !REGIONS.some(region => region.id === data.region)) return null;
  const text = (v: unknown, max: number) => typeof v === "string" ? v.slice(0, max) : "";
  const position = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 50;
  const ids = new Set<string>();
  const plates = data.plates.slice(0, MAX_PUBLICATION_IMAGES).flatMap((raw: unknown) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    const id = text(item.id, 100);
    if (!id || ids.has(id) || !MODE_PLATES[mode].includes(item.kind as PlateKind)) return [];
    ids.add(id);
    const plate = newStudioPlate(item.kind as PlateKind, id);
    if (typeof item.textSize === "string" && Object.hasOwn(STUDIO_TEXT_SIZES, item.textSize)) plate.textSize = item.textSize as StudioTextSize;
    plate.facebookLayout = item.facebookLayout === "framed" ? "framed" : "full";
    if (typeof item.facebookRounded === "boolean") plate.facebookRounded = item.facebookRounded;
    if (typeof item.facebookShade === "number" && Number.isFinite(item.facebookShade)) plate.facebookShade = Math.max(35, Math.min(85, item.facebookShade));
    Object.assign(plate, { title: text(item.title, 180), body: text(item.body, 1600), eyebrow: text(item.eyebrow, 80), image: safeImage(item.image),
      coverGameId: text(item.coverGameId, 200), imageX: position(item.imageX), imageY: position(item.imageY), secondX: position(item.secondX), secondY: position(item.secondY),
      gameSlot: item.gameSlot === 1 ? 1 : 0, unit: text(item.unit, 20) });
    Object.assign(plate, { source: text(item.source, 300), referenceDate: text(item.referenceDate, 80), verdict: item.verdict === "down" || item.verdict === "none" ? item.verdict : "up",
      productLogo: safeImage(item.productLogo), foreground: restoreImageLayer(item.foreground), currentPrice: text(item.currentPrice, 30), previousPrice: text(item.previousPrice, 30),
      priceCurrency: STUDIO_PRICE_CURRENCIES.includes(String(item.priceCurrency)) ? String(item.priceCurrency) : "ARS", merchant: text(item.merchant, 100), sponsored: item.sponsored === true,
      quote: text(item.quote, 700), speaker: text(item.speaker, 100), speakerRole: text(item.speakerRole, 140), videoUrl: typeof item.videoUrl === "string" && safePublicationLink(item.videoUrl) ? item.videoUrl.slice(0, 2048) : "",
      ctaText: typeof item.ctaText === "string" ? text(item.ctaText, 120) : plate.ctaText, showCta: item.showCta !== false, imageFit: item.imageFit === "contain" ? "contain" : "cover" });
    for (const key of ["showEyebrow", "discounts", "lows", "reserveLink", "showMoreInfo"] as const) if (typeof item[key] === "boolean") plate[key] = item[key];
    if (Array.isArray(item.winners) && item.winners.length) plate.winners = item.winners.slice(0, 5).map(name => text(name, 70));
    const requestedStores = item.stores;
    if (Array.isArray(requestedStores)) plate.stores = STORES.filter(store => requestedStores.includes(store));
    if (Array.isArray(item.rows)) plate.rows = item.rows.slice(0, 12).map((row: Record<string, unknown>, index: number) => ({ id: `${id}-${index}`, label: text(row?.label, 70), value: text(row?.value, 30), image: safeImage(row?.image), showValue: row?.showValue !== false }));
    return [plate];
  });
  return { version: 1, mode, format: mode === "facebook" ? data.format === "facebook-square" ? "facebook-square" : "facebook-feed" : data.format === "story" ? "story" : "post", region: data.region as RegionId,
    minimalBranding: mode === "facebook" || data.minimalBranding === true, roundedEdges: data.roundedEdges !== false,
    gameIds: Array.isArray(data.gameIds) ? data.gameIds.slice(0, 2).map(id => text(id, 200)) : [], plates, quoteSubject: restoreImageLayer(data.quoteSubject, true) };
}
