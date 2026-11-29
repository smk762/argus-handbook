"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import type { CompareImage } from "@/lib/packageDocsRender";

/**
 * A before/after slider over a package doc's image group (see `compareGroups` in
 * packageDocsRender.ts): the before image on the left of the bar, the chosen variant on the right.
 * The bar is a native range input stretched over the picture, invisible but for its focus ring,
 * so pointer, touch and arrow keys all work as they do on any slider. The thumbnails under it pick
 * the variant, and Enlarge opens the same slider in a modal `<dialog>` at the size of the screen.
 */
export function ImageCompare({ before, after }: { before: CompareImage; after: CompareImage[] }) {
  const [chosen, setChosen] = useState(0);
  const [pos, setPos] = useState(50);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const variant = after[chosen];

  // Safari has no `closedby`: close on a press and release on the backdrop instead.
  useEffect(() => {
    const el = dialog.current;
    if (!el || "closedBy" in HTMLDialogElement.prototype) return;
    const outside = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const down = (e: PointerEvent) => (pressedOutside = outside(e));
    const up = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) el.close();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
    };
  }, []);

  const stage = (large: boolean) => (
    <Stage before={before} variant={variant} pos={pos} onPos={setPos} large={large} />
  );

  return (
    <figure className="my-6">
      {stage(false)}
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {after.map((image, i) => (
          <button
            key={image.src}
            type="button"
            aria-pressed={i === chosen}
            onClick={() => setChosen(i)}
            className="flex w-20 shrink-0 flex-col items-center gap-1 rounded-md border border-border p-1 text-xs text-muted transition-colors hover:border-accent-purple hover:text-foreground aria-pressed:border-accent-purple aria-pressed:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:w-24"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a vendored doc image, same origin */}
            <img src={image.src} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full rounded object-cover" />
            <span className="max-w-full truncate">{image.label}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-start justify-between gap-4">
        <figcaption className="text-xs text-muted">
          <span className="font-medium text-foreground/80">{variant.label}</span>
          {variant.caption ? `: ${variant.caption}` : null}. Drag the bar to compare it with {before.caption || before.label}.
        </figcaption>
        <button
          type="button"
          onClick={() => dialog.current?.showModal()}
          className="shrink-0 rounded-md border border-border px-3 py-1.5 text-xs text-foreground/80 transition-colors hover:border-accent-purple hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Enlarge
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        {...({ closedby: "any" } as object)}
        className="m-auto max-h-[96dvh] max-w-[96vw] overscroll-contain rounded-lg border border-border bg-background p-3 text-foreground backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-black/75"
      >
        <div className="mb-2 flex items-center justify-between gap-4">
          <p id={titleId} className="text-sm font-medium">
            {before.label} / {variant.label}
          </p>
          <form method="dialog">
            <button
              type="submit"
              autoFocus
              className="rounded-md border border-border px-3 py-1 text-xs hover:border-accent-purple focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Close
            </button>
          </form>
        </div>
        {stage(true)}
      </dialog>
    </figure>
  );
}

function Stage({
  before,
  variant,
  pos,
  onPos,
  large,
}: {
  before: CompareImage;
  variant: CompareImage;
  pos: number;
  onPos: (pos: number) => void;
  large: boolean;
}) {
  // The bar's position is a custom property set through the CSSOM, never a `style` attribute in the
  // prerendered HTML (the imported pages carry none: the tests hold them to it). 50% is the CSS default.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    box.current?.style.setProperty("--pos", `${pos}%`);
  }, [pos]);
  const img = large ? "block h-auto max-h-[calc(96dvh-4.5rem)] w-auto max-w-full" : "block h-auto w-full";
  return (
    <div ref={box} className="relative isolate mx-auto w-fit max-w-full overflow-hidden rounded-lg border border-border has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus">
      {/* eslint-disable-next-line @next/next/no-img-element -- a vendored doc image, same origin, any size */}
      <img src={before.src} alt={before.caption || before.label} loading="lazy" decoding="async" className={img} />
      {/* eslint-disable-next-line @next/next/no-img-element -- a vendored doc image, same origin, any size */}
      <img
        src={variant.src}
        alt={variant.caption || variant.label}
        decoding="async"
        className="absolute inset-0 h-full w-full [clip-path:inset(0_0_0_var(--pos,50%))]"
      />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_rgb(0_0_0/0.6)] left-[var(--pos,50%)]">
        <span className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-xs text-black shadow">
          ⇔
        </span>
      </div>
      <span aria-hidden className="pointer-events-none absolute top-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">
        {before.label}
      </span>
      <span aria-hidden className="pointer-events-none absolute top-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">
        {variant.label}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(event) => onPos(Number(event.target.value))}
        aria-label={`Compare ${before.label.toLowerCase()} and ${variant.label}`}
        aria-valuetext={`${pos}% ${before.label.toLowerCase()}, ${100 - pos}% ${variant.label}`}
        className="absolute inset-0 m-0 h-full w-full cursor-ew-resize appearance-none bg-transparent opacity-0"
      />
    </div>
  );
}
