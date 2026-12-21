"use client";

import { usePathname } from "next/navigation";

import { pageJsonLd, serializeJsonLd } from "@/lib/jsonLd";

/** Structured data (JSON-LD) for the current docs route: WebSite on home, TechArticle + BreadcrumbList elsewhere. */
export function DocsJsonLd() {
  const pathname = usePathname();
  const data = pageJsonLd(pathname);
  if (!data) return null;
  return <script type="application/ld+json">{serializeJsonLd(data)}</script>;
}
