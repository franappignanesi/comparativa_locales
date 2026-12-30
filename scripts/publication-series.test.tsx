import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MODE_PLATES, SERIES_MODES, SHARED_EXTRA_PLATES, duplicateStudioPlate, moveStudioPlate, newStudioDraft, newStudioPlate, restoreStudioDraft, studioPlateError, studioProductPrice, type StudioMode } from "../src/lib/publication-studio";
import { PublicationStudioPoster } from "../src/app/components/PublicationStudioPoster";
import { hasTransparentBackground } from "../src/lib/publication-studio-storage";

const image = "data:image/png;base64,iVBORw0KGgo=";
let count = 0;
const id = () => `series-${count++}`;

test("six new series and existing news share exactly the same extra plates without new excluded generators", () => {
  assert.deepEqual(SERIES_MODES, ["news", "review", "bargain", "trivia", "quote", "video", "timeline"]);
  for (const mode of SERIES_MODES) {
    for (const kind of SHARED_EXTRA_PLATES) assert.ok(MODE_PLATES[mode].includes(kind));
    const draft = newStudioDraft(mode, "AR", id);
    assert.equal(draft.format, "post");
    assert.ok(draft.plates.length);
    assert.ok(!draft.plates.some(plate => /giveaway|versus/.test(plate.kind)));
  }
  assert.ok(!Object.keys(MODE_PLATES).some(mode => /legend|before|normal/.test(mode)));
  assert.equal(newStudioDraft("versus", "AR", id).plates.length, 5);
  assert.equal(newStudioDraft("giveaway", "AR", id).plates.length, 2);
});

test("review uses a selectable thumb and optional uploaded logo, never a numeric rating", () => {
  const draft = newStudioDraft("review", "AR", id);
  for (const verdict of ["up", "down", "none"] as const) {
    const plate = { ...draft.plates[0], title: "Producto", body: "Conclusión editorial", image, productLogo: image, verdict };
    const html = renderToStaticMarkup(<PublicationStudioPoster draft={draft} plate={plate} games={{}} index={0} />);
    assert.match(html, /studioProductLogo/);
    assert.doesNotMatch(html, /8\/10|hexagon|BARATEAM/);
    if (verdict === "none") assert.doesNotMatch(html, /studioReviewVerdict/);
    else assert.match(html, verdict === "up" ? /lucide-thumbs-up/ : /lucide-thumbs-down/);
    assert.equal(studioPlateError(plate, [], {}), null);
  }
});

test("product deals use manual native prices, compute discounts and require merchant and date", () => {
  const plate = { ...newStudioPlate("bargain-cover", id()), title: "Producto", image, currentPrice: "48299", previousPrice: "64000", merchant: "Tienda", referenceDate: "20/12/2026" };
  assert.equal(studioProductPrice(plate).discount, 25);
  assert.equal(studioProductPrice(plate).currentLabel, "ARS 48.299");
  assert.equal(studioPlateError(plate, [], {}), null);
  assert.match(studioPlateError({ ...plate, referenceDate: "" }, [], {})!, /fecha/);
  assert.match(studioPlateError({ ...plate, previousPrice: "10" }, [], {})!, /mayor/);
  assert.equal(studioProductPrice({ ...plate, currentPrice: "12,50", previousPrice: "25", priceCurrency: "USD" }).discount, 50);
  assert.equal(studioProductPrice({ ...plate, currentPrice: "0" }).currentLabel, "GRATIS");
});

test("both quote plates use the same transparent subject PNG; only the mystery darkens its colors", () => {
  const draft = newStudioDraft("quote", "AR", id);
  draft.quoteSubject = { image, x: 30, y: 80, scale: 120 };
  for (const original of draft.plates) {
    const plate = { ...original, quote: "Una frase para pensar.", image, speaker: "Autor reservado", speakerRole: "Cargo", body: "Contexto", source: "Fuente reservada" };
    const html = renderToStaticMarkup(<PublicationStudioPoster draft={draft} plate={plate} games={{}} index={0} />);
    if (plate.kind === "quote-mystery") {
      assert.match(html, /studioSubjectSilhouette/);
      assert.match(html, /brightness\(0\) invert\(0\.1\)/);
      assert.doesNotMatch(html, /Autor reservado|Fuente reservada/);
    } else {
      assert.match(html, /studioSubjectReveal/);
      assert.doesNotMatch(html, /brightness\(0\)/);
      assert.match(html, /Autor reservado/);
      assert.match(html, /Fuente reservada/);
      assert.match(html, /Cargo/);
    }
    assert.ok(html.includes(image));
    assert.match(html, /object-position:30% 80%/);
    assert.match(html, /scale\(1\.2\)/);
    assert.equal(studioPlateError(plate, [], {}, draft), null);
    assert.match(studioPlateError(plate, [], {}, { quoteSubject: null })!, /PNG sin fondo/);
  }
});

test("subject uploads need actual transparent pixels, not an opaque PNG or a token transparent pixel", () => {
  const pixels = new Uint8ClampedArray(40000).fill(255);
  assert.equal(hasTransparentBackground(pixels), false);
  pixels[3] = 0;
  assert.equal(hasTransparentBackground(pixels), false);
  for (let i = 3; i < 800; i += 4) pixels[i] = 0;
  assert.equal(hasTransparentBackground(pixels), true);
  assert.equal(hasTransparentBackground(new Uint8ClampedArray()), false);
});

test("trivia keeps background and smaller principal artwork independent, including duplication and saved drafts", () => {
  const draft = newStudioDraft("trivia", "AR", id);
  const plate = { ...draft.plates[0], title: "Un aniversario", image, imageX: 15, imageY: 90, foreground: { image, x: 80, y: 20, scale: 60 } };
  draft.plates = [plate];
  const html = renderToStaticMarkup(<PublicationStudioPoster draft={draft} plate={plate} games={{}} index={0} />);
  assert.match(html, /studioSeriesBackdrop/);
  assert.match(html, /studioTriviaVisual/);
  assert.match(html, /object-position:15% 90%/);
  assert.match(html, /width:60%/);
  assert.match(html, /left:32%/);
  assert.match(html, /object-position:80% 20%/);
  assert.deepEqual(restoreStudioDraft(draft, "trivia")!.plates[0].foreground, plate.foreground);
  const duplicated = duplicateStudioPlate(draft.plates, plate.id, id());
  duplicated[1].foreground!.x = 0;
  assert.equal(plate.foreground.x, 80);
  assert.equal(studioPlateError({ ...plate, image: null }, [], {}), null);
});

test("shared subject PNG and its framing restore safely, while missing legacy fields stay optional", () => {
  const draft = newStudioDraft("quote", "AR", id);
  draft.quoteSubject = { image, x: 20, y: 80, scale: 130 };
  assert.deepEqual(restoreStudioDraft(draft, "quote")!.quoteSubject, draft.quoteSubject);
  draft.quoteSubject.image = "data:image/webp;base64,AAAA";
  assert.equal(restoreStudioDraft(draft, "quote")!.quoteSubject, null);
  draft.quoteSubject.image = "https://example.invalid/image.png";
  assert.equal(restoreStudioDraft(draft, "quote")!.quoteSubject, null);
  const legacy = newStudioDraft("trivia", "AR", id) as unknown as Record<string, unknown>;
  delete legacy.quoteSubject;
  assert.equal(restoreStudioDraft(legacy, "trivia")!.quoteSubject, null);
  assert.equal(restoreStudioDraft(legacy, "trivia")!.plates[0].foreground, null);
});

test("video CTA is editable and optional; timeline events can be generated, reordered and duplicated", () => {
  const video = newStudioDraft("video", "AR", id);
  const plate = { ...video.plates[0], title: "Nuevo video", image, ctaText: "Mirá el estreno", showCta: false };
  const html = renderToStaticMarkup(<PublicationStudioPoster draft={video} plate={plate} games={{}} index={0} />);
  assert.match(html, /studioVideoThumbnail/);
  assert.doesNotMatch(html, /Mirá el estreno/);
  assert.match(studioPlateError({ ...plate, videoUrl: "javascript:alert(1)" }, [], {})!, /HTTPS/);
  const timeline = newStudioDraft("timeline", "AR", id);
  const event = { ...newStudioPlate("timeline-event", id()), title: "Un hito", image, referenceDate: "1998" };
  const plates = duplicateStudioPlate([...timeline.plates, event], event.id, id());
  assert.equal(plates.at(-1)!.referenceDate, "1998");
  assert.equal(moveStudioPlate(plates, plates.at(-1)!.id, -1).at(-2)!.id, plates.at(-1)!.id);
  assert.equal(studioPlateError(event, [], {}), null);
  assert.match(studioPlateError({ ...event, referenceDate: "" }, [], {})!, /fecha/);
});

test("new fields round-trip safely, legacy news drafts survive and pure image needs no text", () => {
  const draft = newStudioDraft("review", "AR", id);
  Object.assign(draft.plates[0], { productLogo: image, image, source: "Equipo SHUX", referenceDate: "2027", verdict: "down", imageX: 10, imageY: 80, imageFit: "contain" });
  const restored = restoreStudioDraft(draft, "review")!;
  assert.equal(restored.plates[0].productLogo, image);
  assert.equal(restored.plates[0].verdict, "down");
  assert.equal(restored.plates[0].imageFit, "contain");
  const unsafe = structuredClone(draft);
  unsafe.plates[0].productLogo = "https://example.invalid/file.svg";
  assert.equal(restoreStudioDraft(unsafe, "review")!.plates[0].productLogo, null);
  const old = newStudioDraft("news", "AR", id);
  old.plates[0] = newStudioPlate("headline-image", id());
  assert.equal(restoreStudioDraft(old, "news")!.plates[0].kind, "headline-image");
  for (const mode of SERIES_MODES) {
    const plate = { ...newStudioPlate("image", id()), image };
    assert.equal(studioPlateError(plate, [], {}), null);
    const html = renderToStaticMarkup(<PublicationStudioPoster draft={newStudioDraft(mode, "AR", id)} plate={plate} games={{}} index={0} />);
    assert.match(html, /studioOnlyImage/);
    assert.doesNotMatch(html, /studioAdaptiveCopy/);
  }
});
