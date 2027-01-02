#!/usr/bin/env python3
"""Noindex non-trade stub business pages and drop them from sitemap.xml.

Adds `<meta name="robots" content="noindex, follow"/>` to the listed stub
pages only. Does not rewrite About copy, categories, claim banners, or
index.html. Pages stay live at their URLs.

Run:  python3 scripts/noindex_nontrade_businesses.py
      python3 scripts/noindex_nontrade_businesses.py --dry-run
"""
from __future__ import annotations

import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUSINESS = ROOT / "business"
SITEMAP = ROOT / "sitemap.xml"
SITE = "https://grandtraversebuilders.com"

ROBOTS_NOINDEX = '<meta name="robots" content="noindex, follow"/>'
ROBOTS_RE = re.compile(
    r'[ \t]*<meta\s+name=["\']robots["\']\s+content=["\'][^"\']*["\']\s*/?>\s*\n?',
    re.I,
)

# Explicit non-trade stubs (utilities, waste/recycling, insurance offices,
# title, health care, advertising/marketing, financial advisors, legal,
# staffing that isn't a construction contractor).
NOINDEX_SLUGS = frozenset(
    {
        "padnos",
        "gfl-environmental",
        "consumers-energy",
        "acrisure",
        "dte-energy",
        "cherryland-electric-cooperative",
        "45th-parallel-rehabilitation",
        "attorneys-title-agency",
        "the-talon-group-title-escrow-agency",
        "true-north-legal-group",
        "whims-legal-group-plc",
        "tradesmen-international",
        "feike-agency-farm-bureau-insurance",
        "fischer-insurance-agency",
        "fitzmaurice-garvin-insurance",
        "ford-insurance-agency-inc",
        "highstreet-insurance-financial-services",
        "randles-insurance-agency",
        "susan-rauser-state-farm-insurance-agency",
        "traverse-benefits",
        "stifel",
        "northwestern-mutual",
        "moneyfit",
        "strategic-navigators-inc",
        "allegra-marketing-print-mail-traverse-city",
        "flight-path-creative",
        "idea-stream",
        "marsha-stratton",
        "ventured-skies",
        "wtcm-wklt-radio",
        "image360",
        "mitchell-graphics",
        "kraft-business-systems",
        "censeoai",
        "acme-institute-inc",
        "better-business-bureau",
        "northwestern-michigan-college",
        "vital-hands-llc",
        "traverse-reproduction-supply",
        "wm",
        "bay-area-disposal",
        "krista-esckilsen",
    }
)


def ensure_robots_meta(html: str) -> str:
    html = ROBOTS_RE.sub("", html)
    # Prefer inserting after the first description meta, else after <head>.
    desc = re.search(
        r'<meta\s+(?:name=["\']description["\'][^>]*|content=["\'][^"\']*["\'][^>]*name=["\']description["\'])[^>]*/?>\s*\n?',
        html,
        re.I,
    )
    if desc:
        return html[: desc.end()] + ROBOTS_NOINDEX + "\n" + html[desc.end() :]
    head = re.search(r"<head[^>]*>\s*\n?", html, re.I)
    if head:
        return html[: head.end()] + ROBOTS_NOINDEX + "\n" + html[head.end() :]
    return ROBOTS_NOINDEX + "\n" + html


def apply_noindex_pages(slugs: set[str], *, dry_run: bool) -> list[str]:
    touched: list[str] = []
    missing: list[str] = []
    for slug in sorted(slugs):
        path = BUSINESS / f"{slug}.html"
        if not path.exists():
            missing.append(slug)
            continue
        old = path.read_text(encoding="utf-8")
        if 'name="robots" content="noindex, follow"' in old or "name='robots' content='noindex, follow'" in old:
            # Already present; leave page alone
            touched.append(slug)
            continue
        new = ensure_robots_meta(old)
        if new != old:
            touched.append(slug)
            if not dry_run:
                path.write_text(new, encoding="utf-8")
    if missing:
        raise SystemExit(f"Missing business pages: {', '.join(missing)}")
    return touched


def sync_sitemap(noindex_slugs: set[str], *, dry_run: bool) -> tuple[int, int]:
    text = SITEMAP.read_text(encoding="utf-8")
    removed = 0
    for slug in sorted(noindex_slugs):
        pat = re.compile(
            rf"<url><loc>{re.escape(SITE)}/business/{re.escape(slug)}</loc>.*?</url>\n?",
            re.S,
        )
        new_text, n = pat.subn("", text)
        if n:
            removed += n
            text = new_text
    remaining = len(re.findall(r"<url>", text))
    if not dry_run:
        SITEMAP.write_text(text, encoding="utf-8")
    return removed, remaining


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if len(NOINDEX_SLUGS) != 42:
        raise SystemExit(f"Expected 42 stub slugs, found {len(NOINDEX_SLUGS)}")

    print(f"{'Would mark' if args.dry_run else 'Marking'} {len(NOINDEX_SLUGS)} stub pages noindex:")
    for s in sorted(NOINDEX_SLUGS):
        print(f"  /business/{s}")

    touched = apply_noindex_pages(set(NOINDEX_SLUGS), dry_run=args.dry_run)
    removed, remaining = sync_sitemap(set(NOINDEX_SLUGS), dry_run=args.dry_run)
    print(f"Stub pages with robots meta: {len(touched)}")
    print(f"Removed {removed} business URL(s) from sitemap; {remaining} <url> remain")
    if remaining != 442 and not args.dry_run:
        raise SystemExit(f"Expected 442 sitemap URLs after prune, got {remaining}")


if __name__ == "__main__":
    main()
