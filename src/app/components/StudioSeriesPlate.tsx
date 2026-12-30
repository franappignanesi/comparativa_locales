"use client";

import type { ReactNode } from "react";
import { ArrowRight, CircleHelp, Play, Quote, ThumbsDown, ThumbsUp } from "lucide-react";
import { studioProductPrice, type StudioPlate, type StudioImageLayer } from "@/lib/publication-studio";
import { FittedText } from "./PublicationPoster";

export function StudioSourceLine({ plate }: { plate: StudioPlate }) {
  const date = !["trivia-cover", "bargain-cover", "timeline-event"].includes(plate.kind) ? plate.referenceDate.trim() : "";
  return plate.source.trim() || date ? <div className="studioSourceLine" data-publication-text>{date ? <span>{date}</span> : null}{plate.source.trim() ? <span><b>Fuente:</b> {plate.source}</span> : null}</div> : null;
}

export function StudioSeriesPlate({ plate, image, title, subject, renderCopy }: {
  plate: StudioPlate; image?: string | null; title: string; subject?: StudioImageLayer | null; renderCopy: (plate: StudioPlate, title: string) => ReactNode;
}) {
  const badge = plate.showEyebrow && plate.eyebrow.trim() ? <span className="studioSeriesBadge" data-publication-text>{plate.eyebrow}</span> : null;
  const picture = image ? <img src={image} alt="" style={{ objectFit: plate.imageFit, objectPosition: `${plate.imageX}% ${plate.imageY}%` }} /> : null;
  const copy = (heading = title, body = plate.body) => renderCopy({ ...plate, showEyebrow: false, body }, heading);
  const cta = plate.showCta && plate.ctaText.trim() ? <div className="studioSeriesCta" data-publication-text><span>{plate.ctaText}</span><ArrowRight size={38} aria-hidden="true" /></div> : null;
  const mystery = plate.kind === "quote-mystery";
  const quote = mystery || plate.kind === "quote-reveal";
  const video = plate.kind === "video-cover";
  const event = plate.kind === "timeline-event";
  const bargain = plate.kind === "bargain-cover";
  const review = plate.kind === "review-cover";
  const price = studioProductPrice(plate);
  return <>
    <div className={`studioSeriesStage series-${plate.kind}`} data-layered={plate.kind === "trivia-cover" && !!plate.foreground}>
      {quote ? <>
        <div className={`studioQuotePortrait${mystery ? " isMystery" : ""}`}>
          {subject ? <img className={mystery ? "studioSubjectSilhouette" : "studioSubjectReveal"} src={subject.image} alt="" style={{ objectFit: "contain", objectPosition: `${subject.x}% ${subject.y}%`, transform: `scale(${subject.scale / 100})`, transformOrigin: `${subject.x}% ${subject.y}%`, filter: mystery ? "brightness(0) invert(0.1)" : undefined }} /> : <CircleHelp size={90} className="studioAnonymousQuestion" aria-hidden="true" />}
        </div>
        <div className="studioQuoteCopy">
          {badge}<Quote size={62} className="studioQuoteMark" aria-hidden="true" />
          {copy(plate.quote, "")}
          {mystery ? cta : <div className="studioQuoteIdentity">
            <FittedText as="strong" text={plate.speaker} max={48} min={24} />
            {plate.speakerRole ? <FittedText as="p" text={plate.speakerRole} max={28} min={20} /> : null}
            {plate.body ? <FittedText as="p" text={plate.body} max={30} min={18} /> : null}
          </div>}
        </div>
      </> : video ? <>
        <div className="studioSeriesTopline">{badge}<Play size={36} aria-hidden="true" /></div>
        <div className="studioVideoThumbnail">{picture}</div>
        <div className="studioVideoCopy">{copy()}</div>{cta}
      </> : event ? <>
        <div className="studioTimelineArtwork">{picture}</div>
        <div className="studioTimelineCopy">{badge}{copy()}</div>
        <div className="studioTimelineYear"><span /><FittedText as="strong" text={plate.referenceDate} max={110} min={36} /></div>
      </> : <>
        <div className="studioSeriesBackdrop">{picture}</div><div className="studioSeriesShade" />
        <div className="studioSeriesTopline">{badge}{plate.sponsored ? <span className="studioSponsored" data-publication-text>Contenido patrocinado</span> : null}</div>
        {plate.kind === "trivia-cover" && plate.foreground ? <div className="studioTriviaVisual"><img src={plate.foreground.image} alt="" style={{ width: `${plate.foreground.scale}%`, left: `${(100 - plate.foreground.scale) * plate.foreground.x / 100}%`, top: `${10 * plate.foreground.y / 100}%`, objectPosition: `${plate.foreground.x}% ${plate.foreground.y}%` }} /></div> : null}
        <div className="studioSeriesBottom">
          {plate.kind === "trivia-cover" && plate.referenceDate ? <strong className="studioSeriesDate" data-publication-text>{plate.referenceDate}</strong> : null}
          {review && plate.productLogo ? <img className="studioProductLogo" src={plate.productLogo} alt={title} /> : null}
          <div className="studioReviewRow">{copy(review && plate.productLogo ? "" : title)}
            {review && plate.verdict !== "none" ? <div className="studioReviewVerdict" aria-label={plate.verdict === "up" ? "Recomendado" : "No recomendado"}>
              {plate.verdict === "up" ? <ThumbsUp size={88} strokeWidth={2} /> : <ThumbsDown size={88} strokeWidth={2} />}
            </div> : null}
          </div>
          {plate.kind === "timeline-cover" ? cta : null}
        </div>
        {bargain ? <div className="studioBargainPrice">
          <div className="studioBargainAmounts"><FittedText as="strong" text={price.currentLabel} max={112} min={40} />
            {price.previousLabel ? <div className="studioPreviousPrice"><span>ANTES</span><s data-publication-text>{price.previousLabel}</s></div> : null}
          </div>
          {plate.discounts && price.discount != null ? <strong className="studioProductDiscount" data-publication-text>{price.discount}% OFF</strong> : null}
          {plate.merchant ? <strong className="studioMerchant" data-publication-text>{plate.merchant}</strong> : null}
          {plate.referenceDate ? <span className="studioPriceDate" data-publication-text>Precio de referencia: {plate.referenceDate}</span> : null}
        </div> : null}
      </>}
    </div>
    {!mystery ? <StudioSourceLine plate={plate} /> : null}
  </>;
}
