#!/usr/bin/env python3
"""Upgrade every business listing page template from directory data.

Idempotent. Reads `const businesses=[...]` from index.html and rewrites SEO,
JSON-LD, intro, CTAs, breadcrumbs, badges, and related-business sections on
each business/*.html page. Uses only fields that exist in the data — never
invents reviews, ratings, licenses, or towns.

Optional listing fields (all default off / empty):
  claimed (bool) — claimed listing UI: Verified & Claimed badges, no claim CTA,
                   hide empty photo gallery wireframe
  d (str)        — custom About paragraph (replaces boilerplate intro)
  areas (list)   — service-area labels for hero subtitle + Service Areas callout
  photos (list)  — when present and non-empty, empty-gallery hide is skipped
  logo (str)     — site-relative path to a self-hosted logo image
  hero_image (str) — site-relative path to a self-hosted hero/cover photo
  noindex (bool) — set robots noindex,follow (preserved across regenerations)

Run:  python3 scripts/upgrade_business_pages.py
      python3 scripts/upgrade_business_pages.py --only the-versatile-electrician
"""
from __future__ import annotations

import html as htmlmod
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote, urlparse

ROOT = Path(__file__).resolve().parents[1]
BIZ_DIR = ROOT / "business"
INDEX = ROOT / "index.html"
SITE = "https://grandtraversebuilders.com"

SKIP_WORDS = {"LLC", "Inc", "Inc.", "Co", "Co.", "of", "the", "and", "The", "LLP"}

ROBOTS_NOINDEX = '<meta name="robots" content="noindex, follow"/>'
ROBOTS_RE = re.compile(
    r'[ \t]*<meta\s+name=["\']robots["\']\s+content=["\'][^"\']*["\']\s*/?>\s*\n?',
    re.I,
)


def _svg(paths: str, size: int = 16) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
        f'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
        f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{paths}</svg>'
    )


ICON_PHONE = _svg(
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 '
    "19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 "
    "2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6"
    'l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>'
)
ICON_GLOBE = _svg(
    '<circle cx="12" cy="12" r="10"/>'
    '<path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>'
    '<path d="M2 12h20"/>'
)
ICON_MAP_PIN = _svg(
    '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0'
    'C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/>'
    '<circle cx="12" cy="10" r="3"/>'
)
ICON_CHECK = _svg(
    '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>'
    '<path d="m9 11 3 3L22 4"/>',
    14,
)

# schema.org subtypes when the primary category clearly maps
SCHEMA_SPECIFIC = {
    "Roofing": "RoofingContractor",
    "Electrical Contractors": "Electrician",
    "Plumbing Contractors": "Plumber",
    "HVAC Contractors": "HVACBusiness",
    "Building Contractors": "GeneralContractor",
}

# Broader HomeAndConstructionBusiness for construction / trade categories
SCHEMA_HOME_CONSTRUCTION = {
    "Remodeling Contractors",
    "Siding Contractors",
    "Drywall Contractors",
    "Painting & Wallpaper Contractors",
    "Framing Contractors",
    "Decks",
    "Gutters",
    "Windows & Doors",
    "Insulation Contractors & Installers",
    "Concrete - Foundations, Poured Walls, & Precast",
    "Concrete Floors - Epoxy, Resurfacing, & Polishing",
    "Masonry Contractors",
    "Excavating",
    "Demolition Contractors",
    "Handyman Services",
    "Kitchen & Bath",
    "Floor Coverings & Hardwood Floors",
    "Tile",
    "Cabinetry - Whole House",
    "Countertops",
    "Trim & Finish Carpentry",
    "Glass Contractors & Installers",
    "Garage Doors",
    "Pole Buildings & Garages",
    "Log Home Builders",
    "Timber Frame Manufacturer",
    "Architectural  & Design Services",
    "Landscaping & Gardening Contractors",
    "Hardscape Installation & Suppliers",
    "Roofing",
    "Electrical Contractors",
    "Plumbing Contractors",
    "HVAC Contractors",
    "Building Contractors",
    "Sewer & Water Installation",
    "Well Drilling",
    "Irrigation",
    "Fencing",
    "Retaining Walls",
    "Seawalls",
    "Asphalt Paving & Repairs",
    "Restoration - Fire & Water",
    "Insurance Restoration & Mitigation",
    "Millwork Contractors",
    "Skylights",
    "Water Heaters",
    "Water Treatment",
    "Fireplaces",
    "Swimming Pools",
    "Hot Tubs / Spas",
    "Acoustic Ceilings",
    "Closet Systems, Organizers & Shelving",
    "Structural Wall Panels",
    "Trusses",
    "Welding & Fabrication",
    "Modular and Manufactured Homes",
}

PHONE_SVG = (
    '<svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5">'
    '<path d="M2 3.5C2 8.5 3.5 10 8.5 10l1-2.2-2.3-1L6 8c-1.2-.5-2.5-1.8-3-3l1.2-1.2-1-2.3z"/>'
    "</svg>"
)

HUB_BLOCK = (
    "<!-- gtb-hub-link -->\n"
    '<p class="biz-hub-context">'
    "Exploring the local market? See our "
    '<a href="../traverse-city-home-builders">'
    "Traverse City home builders</a> hub for an overview, then compare listings "
    "in the full directory."
    "</p>\n"
)

# Modern business-page presentation CSS injected into embedded <style> blocks
BIZ_MODERN_CSS = """
/* === Modern business listing presentation === */
body.biz-page{background:#F8F9FA;}
body.biz-page .top-bar{display:none!important;}
.biz-hub-context{max-width:1340px;margin:0 auto;padding:8px 40px 28px;font-size:.9rem;line-height:1.7;color:var(--text-light);}
.biz-hub-context a{color:var(--copper-warm);font-weight:600;text-decoration:none;}
.biz-hub-context a:hover{text-decoration:underline;}
.page-hero.biz-hero{padding:56px 40px 52px;}
.page-hero.biz-hero--has-photo{padding:72px 40px 64px;min-height:320px;display:flex;align-items:flex-end;}
.biz-hero-photo-bg{background-size:cover;background-position:center;background-repeat:no-repeat;}
.biz-hero-photo-bg::before{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(14,25,32,0.55) 0%,rgba(14,25,32,0.78) 55%,rgba(14,25,32,0.92) 100%);opacity:1;}
.biz-hero-photo-bg::after{display:none;}
.biz-hero-content{display:flex;align-items:center;gap:28px;flex-wrap:wrap;width:100%;}
.biz-logo-wrap{width:88px;height:88px;border-radius:16px;background:#fff;padding:8px;box-shadow:0 8px 28px rgba(0,0,0,0.22);flex-shrink:0;display:flex;align-items:center;justify-content:center;overflow:hidden;}
.biz-logo-wrap img{width:100%;height:100%;object-fit:contain;display:block;border-radius:10px;}
.biz-hero-avatar{width:88px;height:88px;font-size:1.65rem;border-radius:16px;flex-shrink:0;}
.biz-hero-meta{flex:1;min-width:220px;}
.biz-hero-chips{display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap;align-items:center;}
.biz-cat-chip{display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;font-size:.72rem;font-weight:600;letter-spacing:.04em;text-transform:uppercase;background:rgba(255,255,255,0.1);color:rgba(244,241,236,0.85);border:1px solid rgba(255,255,255,0.14);}
.claimed-badge,.claimed-badge--hero{display:inline-flex;align-items:center;gap:7px;padding:7px 14px;border-radius:999px;font-size:.875rem;font-weight:700;letter-spacing:0;text-transform:none;background:#10B981;color:#fff;border:none;line-height:1.2;box-shadow:0 2px 10px rgba(16,185,129,0.35);}
.claimed-badge svg,.claimed-badge--hero svg{width:15px;height:15px;flex-shrink:0;display:block;stroke:#fff;}
.biz-hero h1,.page-hero.biz-hero h1{font-size:clamp(2.1rem,4.2vw,3rem)!important;font-weight:800;line-height:1.1;max-width:820px;color:var(--stone);}
.biz-verified-sub{margin-top:10px;font-size:.92rem;color:rgba(244,241,236,0.62);font-weight:500;}
.page-hero.biz-hero .page-hero-desc{margin-top:8px;font-size:1.05rem;line-height:1.65;color:rgba(244,241,236,0.62);max-width:640px;}
.detail-wrap{padding:48px 40px 72px;gap:40px;background:#F8F9FA;}
.detail-main .section-label{font-size:.72rem;letter-spacing:.14em;margin-bottom:10px;}
.about-section{margin-bottom:48px;background:#fff;border:1px solid rgba(28,43,54,0.06);border-radius:14px;padding:32px 36px;}
.about-section h2{font-size:clamp(1.45rem,2.2vw,1.75rem);font-weight:700;margin-bottom:16px;}
.about-text{font-size:1.05rem;line-height:1.7;color:var(--text);}
.about-text p{margin-bottom:14px;}
.service-areas{margin:0 0 36px;background:#fff;border:1px solid rgba(28,43,54,0.06);border-radius:14px;padding:28px 32px;}
.service-areas h2{font-size:clamp(1.35rem,2vw,1.6rem);font-weight:700;margin:0 0 4px;}
.area-pills{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px;}
.area-pill{display:inline-flex;align-items:center;padding:8px 16px;border-radius:999px;font-size:.9rem;font-weight:600;color:var(--slate);background:#F1F3F5;border:1px solid rgba(28,43,54,0.06);}
.biz-services-block{background:#fff;border:1px solid rgba(28,43,54,0.06);border-radius:14px;padding:28px 32px;margin-bottom:8px;}
.biz-services-block .section-label{margin-bottom:8px;}
.biz-services-block > h2,.services-heading{font-family:'DM Sans',sans-serif;font-size:clamp(1.35rem,2vw,1.6rem);font-weight:700;color:var(--slate);margin:0 0 16px;}
.services-grid{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:0;}
.service-card{padding:12px 16px;background:#F8F9FA;border-radius:10px;border:1px solid rgba(28,43,54,0.06);display:inline-flex;align-items:center;gap:10px;min-width:0;}
.service-card:nth-child(even){background:#F8F9FA;}
.service-card:hover{transform:none;box-shadow:none;border-color:rgba(28,43,54,0.14);background:#fff;}
.service-card-icon{width:auto;height:auto;background:transparent;margin:0;color:var(--slate);}
.service-card-icon svg{width:18px;height:18px;}
.service-card-name{font-size:.92rem;font-weight:600;}
.service-card-desc{display:none;}
.detail-sidebar{position:sticky;top:92px;}
.sidebar-card.sidebar-card--action{padding:0;overflow:hidden;border-radius:14px;border:1px solid rgba(28,43,54,0.08);box-shadow:0 8px 28px rgba(14,25,32,0.05);background:#fff;}
.sidebar-action-body{padding:24px 24px 20px;}
.sidebar-status{display:flex;align-items:center;gap:8px;margin-bottom:16px;font-size:.9rem;font-weight:700;color:#059669;}
.sidebar-status .claimed-badge{font-size:.8125rem;padding:6px 12px;}
.sidebar-actions{display:flex;flex-direction:column;gap:10px;margin-bottom:18px;}
.sidebar-btn{display:flex;align-items:center;justify-content:center;gap:8px;padding:13px 18px;border-radius:8px;font-size:.9rem;font-weight:700;letter-spacing:0;text-transform:none;}
.sidebar-info{list-style:none;font-size:.92rem;margin:0;padding:0;border-top:1px solid rgba(28,43,54,0.06);}
.sidebar-info li{padding:12px 0;border-bottom:1px solid rgba(28,43,54,0.05);display:flex;align-items:flex-start;gap:12px;color:var(--text);line-height:1.45;}
.sidebar-info li:last-child{border-bottom:none;}
.sidebar-info .si-label{font-size:.68rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text-soft);min-width:72px;padding-top:2px;}
.sidebar-map{border-top:1px solid rgba(28,43,54,0.06);}
.sidebar-map iframe{width:100%;height:168px;border:0;display:block;}
.sidebar-map-footer{padding:14px 24px 18px;display:flex;flex-direction:column;gap:10px;}
.sidebar-map-footer .directions-link{font-size:.9rem;font-weight:700;color:var(--copper-warm);text-decoration:none;}
.sidebar-map-footer .directions-link:hover{text-decoration:underline;}
.sidebar-owner-link{font-size:.8rem;color:var(--text-soft);text-decoration:underline;text-underline-offset:2px;}
.sidebar-owner-link:hover{color:var(--text);}
.cred-badge.claimed-badge{background:#10B981;border:none;color:#fff;text-transform:none;letter-spacing:0;font-size:.8125rem;padding:6px 12px;border-radius:999px;gap:6px;}
.cred-badge.claimed-badge svg{stroke:#fff;width:14px;height:14px;}
.similar-section{background:#F8F9FA;padding:24px 40px 72px;}
@media(max-width:900px){
  .page-hero.biz-hero,.page-hero.biz-hero--has-photo{padding:44px 20px 40px;min-height:0;}
  .biz-logo-wrap,.biz-hero-avatar{width:72px;height:72px;}
  .detail-wrap{padding:28px 20px 56px;gap:28px;}
  .about-section,.service-areas,.biz-services-block{padding:24px 20px;border-radius:12px;}
  .biz-hub-context{padding:4px 20px 22px;}
  .similar-section{padding:12px 20px 56px;}
  .detail-sidebar{position:static;}
}
"""


def esc(s: str) -> str:
    return htmlmod.escape(s or "", quote=True)


def esc_text(s: str) -> str:
    return htmlmod.escape(s or "", quote=False)


def extract_businesses() -> list[dict]:
    text = INDEX.read_text(encoding="utf-8")
    m = re.search(r"const businesses=(\[.*?\]);", text, re.S)
    if not m:
        raise SystemExit("Could not find businesses array in index.html")
    return json.loads(m.group(1))


def build_cat_slug_map() -> dict[str, str]:
    """Prefer live hrefs on existing pages so odd slugs stay correct."""
    mapping: dict[str, str] = {}
    for path in BIZ_DIR.glob("*.html"):
        text = path.read_text(encoding="utf-8")
        for m in re.finditer(
            r'href="\.\./category/([^"]+)"[^>]*>.*?service-card-name">([^<]+)',
            text,
            re.S,
        ):
            slug, name = m.group(1), m.group(2).replace("&amp;", "&")
            mapping[name] = slug
        for m in re.finditer(
            r'<a href="\.\./category/([^"]+)">([^<]+)</a>',
            text,
        ):
            slug, name = m.group(1), m.group(2).replace("&amp;", "&")
            if name not in ("Home",) and name not in mapping:
                mapping[name] = slug
    # Fallbacks for categories that may only appear in breadcrumbs
    if "Auto/Truck/Equipment Sales & Leasing" not in mapping:
        mapping["Auto/Truck/Equipment Sales & Leasing"] = (
            "autotruckequipment-sales-leasing"
        )
    return mapping


def build_icon_map() -> dict[str, str]:
    icons: dict[str, str] = {}
    for path in BIZ_DIR.glob("*.html"):
        text = path.read_text(encoding="utf-8")
        for m in re.finditer(
            r'service-card-icon">([^<]+)</div><div class="service-card-name">([^<]+)',
            text,
        ):
            icon, name = m.group(1), m.group(2).replace("&amp;", "&")
            icons[name] = icon
    return icons


def get_initials(n: str) -> str:
    parts = re.split(r"[\s&,]+", n)
    words = [w for w in parts if len(w) > 1 and w not in SKIP_WORDS]
    if not words:
        words = [w for w in parts if w]
    return "".join(w[0].upper() for w in words[:2]) or "?"


def get_city(address: str | None) -> str | None:
    if not address:
        return None
    parts = [p.strip() for p in address.split(",")]
    if len(parts) < 2:
        return None
    city = parts[-2].strip()
    if city.startswith("MI") or re.match(r"^\d+$", city):
        return parts[-3].strip() if len(parts) >= 3 else None
    # Normalize odd casing like "traverse City"
    if city:
        return city.title() if city.lower() != city else city
    return None


def parse_address(address: str) -> dict:
    """Split a freeform MI address into PostalAddress fields when possible."""
    parts = [p.strip() for p in address.split(",") if p.strip()]
    out: dict = {"addressCountry": "US"}
    if not parts:
        return out
    # Find MI / ZIP segment
    region_idx = None
    for i, p in enumerate(parts):
        if re.match(r"^MI\b", p, re.I) or re.search(r"\bMI\s+\d{5}", p, re.I):
            region_idx = i
            break
    if region_idx is None and len(parts) >= 2:
        # last looks like state
        region_idx = len(parts) - 1
    if region_idx is not None and region_idx >= 1:
        city = parts[region_idx - 1]
        street = ", ".join(parts[: region_idx - 1]) if region_idx >= 2 else ""
        region_part = parts[region_idx]
        out["addressLocality"] = city.title() if city.islower() else city
        out["addressRegion"] = "MI"
        zip_m = re.search(r"(\d{5}(?:-\d{4})?)", region_part)
        if zip_m:
            out["postalCode"] = zip_m.group(1)
        if street:
            out["streetAddress"] = street
        elif len(parts) == 2:
            # "Street, City MI ZIP" rare; keep full as street if needed
            pass
    else:
        out["streetAddress"] = address
    return out


def location_label(biz: dict) -> str:
    city = get_city(biz.get("a"))
    if city:
        return f"{city}, Michigan"
    return "Northwest Michigan"


def location_short(biz: dict) -> str:
    city = get_city(biz.get("a"))
    return city if city else "Northwest Michigan"


# Prefer core trade labels over supply/accessory categories when both exist.
_TRADE_PRIMARY_RANK = {
    "Building Contractors": 100,
    "Electrical Contractors": 100,
    "Plumbing Contractors": 100,
    "HVAC Contractors": 100,
    "Roofing": 95,
    "Excavating": 95,
    "Remodeling Contractors": 90,
    "Concrete - Foundations, Poured Walls, & Precast": 90,
    "Siding Contractors": 85,
    "Decks": 85,
    "Well Drilling": 85,
    "Insulation Contractors & Installers": 80,
    "Framing Contractors": 80,
    "Masonry Contractors": 80,
    "Painting & Wallpaper Contractors": 75,
    "Drywall Contractors": 75,
    "Kitchen & Bath": 70,
    "Windows & Doors": 70,
    "Cabinetry - Whole House": 65,
    "Gutters": 40,
    "Lighting": 35,
}


def primary_trade(biz: dict) -> str | None:
    cats = biz.get("c") or []
    if not cats:
        return None
    return max(cats, key=lambda c: (_TRADE_PRIMARY_RANK.get(c, 10), -cats.index(c)))


def schema_type(biz: dict) -> str:
    """Map from primary category; only fall back across cats when primary is vague."""
    cats = biz.get("c") or []
    trade = primary_trade(biz)
    if trade and trade in SCHEMA_SPECIFIC:
        return SCHEMA_SPECIFIC[trade]
    if trade and trade in SCHEMA_HOME_CONSTRUCTION:
        return "HomeAndConstructionBusiness"
    for c in cats[1:]:
        if c in SCHEMA_SPECIFIC:
            return SCHEMA_SPECIFIC[c]
    if any(c in SCHEMA_HOME_CONSTRUCTION for c in cats):
        return "HomeAndConstructionBusiness"
    return "LocalBusiness"


def trade_for_prose(trade: str) -> str:
    """Readable trade phrase without forced a/an + plural category names."""
    special = {
        "Decks": "deck construction",
        "Gutters": "gutter installation",
        "Roofing": "roofing",
        "Excavating": "excavating",
        "Lighting": "lighting",
        "Tile": "tile work",
        "Trusses": "truss supply",
        "Skylights": "skylight installation",
        "Fencing": "fencing",
        "Fireplaces": "fireplace services",
        "Appliances": "appliance services",
        "Cleaning": "cleaning services",
        "Insurance": "insurance",
        "Utilities": "utilities",
        "Countertops": "countertops",
        "Furniture": "furniture",
        "Blueprints": "blueprint services",
        "Signs": "signage",
        "Printing": "printing",
        "Irrigation": "irrigation",
        "Seawalls": "seawall construction",
        "Retaining Walls": "retaining wall construction",
        "Water Heaters": "water heater services",
        "Water Treatment": "water treatment",
        "Well Drilling": "well drilling",
        "Construction Waste Removal": "construction waste removal",
        "Waste Disposal": "waste disposal",
        "Health Care": "health care",
        "HVAC Contractors": "HVAC contractor",
    }
    if trade in special:
        return special[trade]
    if trade.endswith(" Contractors"):
        base = trade[: -len(" Contractors")]
        return f"{base.lower()} contractor"
    if trade.endswith(" Services"):
        return trade.lower()
    return trade.lower()


def cat_slug(name: str, mapping: dict[str, str]) -> str:
    if name in mapping:
        return mapping[name]
    s = name.lower().replace("&", "")
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return re.sub(r"-+", "-", s).strip("-")


def display_host(url: str) -> str:
    try:
        host = urlparse(url).netloc or url
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return url


def tel_href(phone: str) -> str:
    """Build a dialable tel: target (E.164 for US 10-digit numbers)."""
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 10:
        return f"+1{digits}"
    if len(digits) == 11 and digits.startswith("1"):
        return f"+{digits}"
    return digits or phone


def format_phone(phone: str) -> str:
    """Display phone as (XXX) XXX-XXXX when digits allow; else original."""
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 10:
        return f"({digits[:3]}) {digits[3:6]}-{digits[6:]}"
    if len(digits) == 11 and digits.startswith("1"):
        return f"({digits[1:4]}) {digits[4:7]}-{digits[7:]}"
    return phone or ""


def is_claimed(biz: dict) -> bool:
    return bool(biz.get("claimed"))


def is_noindex(biz: dict) -> bool:
    return bool(biz.get("noindex"))


def set_robots_meta(html: str, *, noindex: bool) -> str:
    """Ensure robots meta matches noindex flag; strip when indexable."""
    html = ROBOTS_RE.sub("", html)
    if not noindex:
        return html
    canon = re.search(r'<link\s+rel="canonical"[^>]*>\s*\n?', html, re.I)
    if canon:
        return html[: canon.end()] + ROBOTS_NOINDEX + "\n" + html[canon.end() :]
    desc = re.search(
        r'<meta\s+content="[^"]*"\s+name="description"\s*/?>\s*\n?', html, re.I
    )
    if desc:
        return html[: desc.end()] + ROBOTS_NOINDEX + "\n" + html[desc.end() :]
    head = html.find("<head>")
    if head == -1:
        return html
    insert_at = head + len("<head>")
    return html[:insert_at] + "\n" + ROBOTS_NOINDEX + html[insert_at:]


def has_photos(biz: dict) -> bool:
    photos = biz.get("photos")
    return bool(photos)


def format_areas_list(areas: list[str]) -> str:
    """Oxford-comma style list for 1–n area labels."""
    clean = [a.strip() for a in areas if a and str(a).strip()]
    if not clean:
        return ""
    if len(clean) == 1:
        return clean[0]
    if len(clean) == 2:
        return f"{clean[0]} and {clean[1]}"
    return f"{', '.join(clean[:-1])}, and {clean[-1]}"


def claimed_badge_html(size: str = "hero") -> str:
    """High-contrast Verified & Claimed pill with checkmark SVG."""
    label = "Verified &amp; Claimed"
    if size == "sidebar":
        return f'<span class="cred-badge claimed-badge">{ICON_CHECK} {label}</span>'
    return (
        f'<span class="claimed-badge claimed-badge--hero">{ICON_CHECK} {label}</span>'
    )


def asset_href(path: str | None) -> str | None:
    """Convert site-relative asset path to page-relative ../ path."""
    if not path:
        return None
    p = str(path).lstrip("/")
    if p.startswith("../"):
        return p
    if p.startswith("assets/"):
        return f"../{p}"
    return f"../{p}"


def logo_html(biz: dict, initials: str, color: str) -> str:
    logo = asset_href(biz.get("logo"))
    if logo:
        return (
            f'<div class="biz-logo-wrap">'
            f'<img src="{esc(logo)}" alt="{esc(biz["n"])} logo" width="88" height="88" '
            f'loading="eager" decoding="async"/></div>'
        )
    return (
        f'<div class="card-avatar biz-hero-avatar" style="background:{color};">'
        f"{esc_text(initials)}</div>"
    )


def make_title(biz: dict) -> str:
    name = biz["n"]
    trade = primary_trade(biz)
    city = get_city(biz.get("a"))
    if trade and city:
        return f"{name} | {trade} in {city}, MI | Grand Traverse Builders"
    if trade:
        return f"{name} | {trade} in Northwest Michigan | Grand Traverse Builders"
    if city:
        return f"{name} | Contractor in {city}, MI | Grand Traverse Builders"
    return f"{name} | Northwest Michigan Directory | Grand Traverse Builders"


def first_about_paragraph(biz: dict) -> str:
    """First paragraph of custom about text, normalized for meta use."""
    raw = str(biz.get("d") or "").strip()
    if not raw:
        return ""
    first = raw.split("\n\n", 1)[0]
    first = re.sub(r"\s+", " ", first).strip()
    return first


def make_description(biz: dict) -> str:
    name = biz["n"]
    trade = primary_trade(biz)
    areas = biz.get("areas") or []
    loc = location_short(biz)
    bits = []
    if biz.get("d"):
        # Prefer a shortened custom about for meta description (no "word ." bug)
        first = first_about_paragraph(biz).rstrip(".")
        bits.append(f"{first}.")
    elif trade and areas:
        bits.append(
            f"{name} — {trade} serving {format_areas_list(areas)}."
        )
    elif trade and loc != "Northwest Michigan":
        bits.append(
            f"{name} — {trade} in {loc}, Michigan, listed for "
            f"{trade_for_prose(trade)}."
        )
    elif trade:
        bits.append(
            f"{name} — {trade} in Northwest Michigan, listed for "
            f"{trade_for_prose(trade)}."
        )
    elif loc != "Northwest Michigan":
        bits.append(f"{name} — local professional in {loc}, Michigan.")
    else:
        bits.append(f"{name} — Northwest Michigan builders directory listing.")
    if biz.get("p"):
        bits.append(f"Call {format_phone(biz['p'])}.")
    cats = biz.get("c") or []
    if len(cats) > 1 and not biz.get("d"):
        extra = ", ".join(cats[1:3])
        bits.append(f"Also listed under {extra}.")
    if not biz.get("d"):
        bits.append("Contact info and related contractors on Grand Traverse Builders.")
    desc = " ".join(bits)
    # Guard against accidental whitespace before punctuation from joins
    desc = re.sub(r"\s+([.,;:])", r"\1", desc)
    if len(desc) > 165:
        desc = desc[:162].rsplit(" ", 1)[0] + "…"
    return desc


def make_intro(biz: dict) -> str:
    # Custom owner-provided about text wins over boilerplate
    if biz.get("d"):
        return str(biz["d"]).strip()
    name = biz["n"]
    trade = primary_trade(biz)
    loc = location_label(biz)
    cats = biz.get("c") or []
    parts = []
    if trade:
        phrase = trade_for_prose(trade)
        if len(cats) > 1:
            others = ", ".join(cats[1:3])
            parts.append(
                f"{name} is listed under {trade} ({phrase}) serving {loc}, "
                f"and also under {others}."
            )
        else:
            parts.append(
                f"{name} is listed under {trade} ({phrase}) serving {loc}."
            )
    else:
        parts.append(
            f"{name} is listed in the Grand Traverse Builders directory serving {loc}."
        )
    if biz.get("p"):
        parts.append(f"Reach them at {format_phone(biz['p'])}.")
    if biz.get("a"):
        parts.append(f"Address on file: {biz['a']}.")
    elif biz.get("w"):
        parts.append("Visit their website from the contact options on this page.")
    return " ".join(parts)


def area_schema_type(label: str) -> str:
    """Cities use City; counties/regions/states use AdministrativeArea; lakes use Place."""
    n = label.strip().lower()
    if not n:
        return "Place"
    # Whole-state or multi-state market labels are not cities.
    if n in {"michigan", "indiana", "ohio", "wisconsin"}:
        return "AdministrativeArea"
    if any(
        token in n
        for token in (
            "county",
            "region",
            "township",
            "peninsula",
            "northern michigan",
            "northwest michigan",
            "northwestern michigan",
            "bay area",
            "grand traverse bay",
            "lakeshore",
            "sleeping bear",
        )
    ):
        return "AdministrativeArea"
    # Named lakes / inland water bodies are places, not municipalities.
    # Keep "… Township" (handled above) as AdministrativeArea.
    if (
        n.startswith("lake ")
        or n.endswith(" lake")
        or n in {"lake skegemog", "skegemog"}
        or re.search(r"\blake\b", n)
    ):
        return "Place"
    return "City"


def build_schema(biz: dict) -> tuple[dict, dict]:
    slug = biz["s"]
    name = biz["n"]
    trade = primary_trade(biz)
    city = get_city(biz.get("a"))
    page_url = f"{SITE}/business/{slug}"
    stype = schema_type(biz)

    crumbs = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": 1,
                "name": "Home",
                "item": SITE,
            }
        ],
    }
    pos = 2
    if trade:
        crumbs["itemListElement"].append(
            {
                "@type": "ListItem",
                "position": pos,
                "name": trade,
                "item": f"{SITE}/category/{cat_slug(trade, CAT_SLUGS)}",
            }
        )
        pos += 1
    crumbs["itemListElement"].append(
        {
            "@type": "ListItem",
            "position": pos,
            "name": name,
            "item": page_url,
        }
    )

    lb: dict = {
        "@context": "https://schema.org",
        "@type": stype,
        "name": name,
        "url": page_url,
        "description": make_intro(biz),
    }
    areas = [a.strip() for a in (biz.get("areas") or []) if a and str(a).strip()]
    if areas:
        lb["areaServed"] = [
            {
                "@type": area_schema_type(a),
                "name": a,
                "containedInPlace": {"@type": "State", "name": "Michigan"},
            }
            for a in areas
        ]
    elif city:
        lb["areaServed"] = {
            "@type": "City",
            "name": city,
            "containedInPlace": {"@type": "State", "name": "Michigan"},
        }
    else:
        lb["areaServed"] = {
            "@type": "AdministrativeArea",
            "name": "Northwest Michigan",
            "containedInPlace": {"@type": "State", "name": "Michigan"},
        }
    if biz.get("p"):
        lb["telephone"] = format_phone(biz["p"])
    if biz.get("w"):
        lb["sameAs"] = biz["w"]
    if biz.get("a"):
        addr = parse_address(biz["a"])
        # Only emit address if we have locality or street
        if addr.get("addressLocality") or addr.get("streetAddress"):
            lb["address"] = {"@type": "PostalAddress", **addr}
    logo = biz.get("logo")
    hero_img = biz.get("hero_image")
    if logo:
        lb["logo"] = f"{SITE}/{str(logo).lstrip('/')}"
    if hero_img:
        lb["image"] = f"{SITE}/{str(hero_img).lstrip('/')}"
    elif logo:
        lb["image"] = f"{SITE}/{str(logo).lstrip('/')}"
    cats = biz.get("c") or []
    knows = list(cats)
    for spec in biz.get("specialties") or []:
        s = str(spec).strip()
        if s and s not in knows:
            knows.append(s)
    if knows:
        lb["knowsAbout"] = knows
    lic = biz.get("license")
    if isinstance(lic, dict) and lic.get("type"):
        # Only emit facts supplied from a verified public/business source.
        cred: dict = {
            "@type": "EducationalOccupationalCredential",
            "credentialCategory": "license",
            "name": str(lic["type"]),
        }
        if lic.get("status"):
            cred["competencyRequired"] = str(lic["status"])
        if lic.get("number"):
            cred["identifier"] = str(lic["number"])
        if lic.get("source"):
            cred["url"] = str(lic["source"])
        lb["hasCredential"] = cred
    # Schema description should be a single readable summary, not multi-para dump
    if biz.get("d"):
        lb["description"] = first_about_paragraph(biz)
    return crumbs, lb


def breadcrumbs_html(biz: dict) -> str:
    name = biz["n"]
    trade = primary_trade(biz)
    parts = [
        '<div class="breadcrumbs">',
        '  <a href="../">Home</a><span class="sep">/</span>',
    ]
    if trade:
        slug = cat_slug(trade, CAT_SLUGS)
        parts.append(
            f'  <a href="../category/{esc(slug)}">{esc_text(trade)}</a>'
            f'<span class="sep">/</span>'
        )
    parts.append(f'  <span class="current">{esc_text(name)}</span>')
    parts.append("</div>")
    return "\n".join(parts) + "\n"


def specialties_html(biz: dict) -> str:
    """Render verified website specialties as a plain list (not category cards)."""
    specs = [str(s).strip() for s in (biz.get("specialties") or []) if str(s).strip()]
    if not specs:
        return ""
    items = "\n".join(f"        <li>{esc_text(s)}</li>" for s in specs)
    return (
        '<div class="biz-services-block">\n'
        '      <div class="section-label">Services &amp; Specialties</div>\n'
        '      <h2 class="services-heading">What They Offer</h2>\n'
        f'      <ul class="specialty-list" style="margin:12px 0 0;padding-left:1.2em;'
        f'line-height:1.7;color:var(--text);font-size:1rem;">\n{items}\n      </ul>\n'
        "    </div>"
    )


def services_html(biz: dict, icons: dict[str, str]) -> str:
    # Prefer verified specialty list from the business website when present
    specs_block = specialties_html(biz)
    if specs_block:
        return specs_block
    cats = biz.get("c") or []
    if not cats:
        return ""
    cards = []
    for c in cats:
        slug = cat_slug(c, CAT_SLUGS)
        icon = icons.get(c, ICON_CHECK)
        cards.append(
            f'<a href="../category/{esc(slug)}" class="service-card" '
            f'style="text-decoration:none;color:inherit;">'
            f'<div class="service-card-icon">{icon}</div>'
            f'<div class="service-card-name">{esc_text(c)}</div>'
            f'<div class="service-card-desc">View category</div></a>'
        )
    return (
        '<div class="biz-services-block">\n'
        '      <div class="section-label">Services &amp; Specialties</div>\n'
        "      <h2 class=\"services-heading\">Trades &amp; Categories</h2>\n"
        f'      <div class="services-grid">{"".join(cards)}</div>\n'
        "    </div>"
    )


def sidebar_html(biz: dict) -> str:
    """Single sticky action card: CTAs + facts (once) + compact map."""
    buttons = []
    if biz.get("p"):
        phone_disp = format_phone(biz["p"])
        buttons.append(
            f'<a href="tel:{esc(tel_href(biz["p"]))}" class="sidebar-btn primary">'
            f"{ICON_PHONE} Call {esc_text(phone_disp)}</a>"
        )
    if biz.get("w"):
        buttons.append(
            f'<a href="{esc(biz["w"])}" target="_blank" rel="noopener" '
            f'class="sidebar-btn secondary">{ICON_GLOBE} Visit Website</a>'
        )

    items = []
    if biz.get("a"):
        items.append(
            f'<li><span class="si-label">Address</span>'
            f'<span>{esc_text(biz["a"])}</span></li>'
        )
    if biz.get("p"):
        phone_disp = format_phone(biz["p"])
        items.append(
            f'<li><span class="si-label">Phone</span>'
            f'<a href="tel:{esc(tel_href(biz["p"]))}">'
            f"{esc_text(phone_disp)}</a></li>"
        )
    if biz.get("w"):
        items.append(
            f'<li><span class="si-label">Website</span>'
            f'<a href="{esc(biz["w"])}" target="_blank" rel="noopener">'
            f"{esc_text(display_host(biz['w']))}</a></li>"
        )
    trade = primary_trade(biz)
    if trade:
        slug = cat_slug(trade, CAT_SLUGS)
        items.append(
            f'<li><span class="si-label">Primary Trade</span>'
            f'<span><a href="../category/{esc(slug)}" '
            f'style="color:var(--copper-warm);text-decoration:none;">'
            f"{esc_text(trade)}</a></span></li>"
        )

    status = ""
    if is_claimed(biz):
        status = (
            f'<div class="sidebar-status">{claimed_badge_html("sidebar")}</div>\n'
            "      "
        )
    else:
        status = (
            '<div class="sidebar-status" style="color:var(--text-soft);'
            'font-weight:600;">'
            '<span class="cred-badge">Directory Listing</span></div>\n      '
        )

    actions = ""
    if buttons:
        actions = (
            f'<div class="sidebar-actions">\n        {" ".join(buttons)}\n'
            "      </div>\n      "
        )

    info = ""
    if items:
        info = f'<ul class="sidebar-info">{"".join(items)}</ul>\n      '

    map_block = ""
    if biz.get("a"):
        q = quote(biz["a"])
        owner = ""
        if is_claimed(biz):
            owner = (
                f'<a class="sidebar-owner-link" '
                f'href="../claim?business={quote(biz["n"])}">'
                "Owner? Request an update</a>"
            )
        map_block = (
            '<div class="sidebar-map">'
            f'<iframe src="https://www.google.com/maps?q={q}&amp;output=embed" '
            'title="Map" allowfullscreen="" loading="lazy" '
            'referrerpolicy="no-referrer-when-downgrade"></iframe>'
            '<div class="sidebar-map-footer">'
            f'<a class="directions-link" href="https://www.google.com/maps/search/'
            f'?api=1&amp;query={q}" target="_blank" rel="noopener">'
            f"{ICON_MAP_PIN} Get Directions</a>"
            f"{owner}"
            "</div></div>"
        )
    elif is_claimed(biz):
        map_block = (
            '<div class="sidebar-map-footer" style="border-top:1px solid '
            'rgba(28,43,54,0.06);">'
            f'<a class="sidebar-owner-link" '
            f'href="../claim?business={quote(biz["n"])}">'
            "Owner? Request an update</a></div>"
        )

    if not (buttons or items or map_block):
        return ""

    return (
        '<div class="sidebar-card sidebar-card--action">\n'
        '      <div class="sidebar-action-body">\n'
        f"      {status}{actions}{info}"
        "      </div>\n"
        f"      {map_block}\n"
        "    </div>"
    )


def service_areas_html(biz: dict) -> str:
    areas = [a.strip() for a in (biz.get("areas") or []) if a and str(a).strip()]
    if not areas:
        return ""
    pills = "".join(
        f'<span class="area-pill">{esc_text(a)}</span>' for a in areas
    )
    return (
        '<div class="service-areas">\n'
        '      <div class="section-label">Service Areas</div>\n'
        "      <h2>Where They Work</h2>\n"
        f'      <div class="area-pills">{pills}</div>\n'
        "    </div>"
    )


def avatar_color(html: str) -> str:
    m = re.search(
        r'page-hero[\s\S]*?card-avatar" style="background:(#[A-Fa-f0-9]+)',
        html,
    )
    return m.group(1) if m else "#1C2B36"


def related_businesses(biz: dict, all_biz: list[dict], limit: int = 4) -> list[dict]:
    trade = primary_trade(biz)
    city = get_city(biz.get("a"))
    others = [b for b in all_biz if b["s"] != biz["s"]]

    def score(b: dict) -> tuple:
        same_trade = 1 if trade and trade in (b.get("c") or []) else 0
        same_city = 1 if city and get_city(b.get("a")) == city else 0
        # Prefer same trade first, then same city
        return (same_trade, same_city)

    ranked = sorted(others, key=score, reverse=True)
    # Keep only those with at least one match when possible
    matched = [b for b in ranked if score(b) != (0, 0)]
    pool = matched if matched else ranked
    return pool[:limit]


def card_html(b: dict) -> str:
    initials = esc(get_initials(b["n"]))
    name = esc_text(b["n"])
    city = get_city(b.get("a"))
    loc = f'<div class="card-location">{esc_text(city)}, MI</div>' if city else ""
    cats = b.get("c") or []
    primary = ""
    if cats:
        primary = cats[0].replace(" Contractors", "").replace(" & Design Services", "")
    trade = f'<span class="card-trade">{esc_text(primary)}</span>' if primary else ""
    cat_tags = "".join(
        f'<span class="card-cat-tag">{esc_text(c)}</span>' for c in cats[:3]
    )
    phone = ""
    if b.get("p"):
        phone = f'<span class="card-phone">{PHONE_SVG}{esc_text(b["p"])}</span>'
    return (
        f'<a class="builder-card" href="../business/{esc(b["s"])}">'
        f'<div class="card-header">'
        f'<div class="card-avatar" style="background:#1C2B36">{initials}</div>'
        f'<div class="card-info">'
        f'<div class="card-name">{name}</div>'
        f"{loc}"
        f"</div></div>"
        f'<div class="card-body">{trade}'
        f'<div class="card-cats">{cat_tags}</div></div>'
        f'<div class="card-footer"><div class="card-footer-left">{phone}'
        f'<span class="card-link">View Details <span>&rarr;</span></span>'
        f"</div></div></a>"
    )


def similar_html(biz: dict, related: list[dict]) -> str:
    if not related:
        return ""
    trade = primary_trade(biz)
    if trade:
        heading = f"More {esc_text(trade)}"
        tag = "Related Listings"
    else:
        city = get_city(biz.get("a"))
        heading = f"More in {esc_text(city)}" if city else "Related Listings"
        tag = "Similar Businesses"
    cards = "".join(card_html(b) for b in related)
    return (
        '<section class="similar-section">\n'
        '<div class="similar-inner">\n'
        '  <div class="section-header">\n'
        f'    <div class="section-tag">{tag}</div>\n'
        f'    <h2 class="section-title">{heading}</h2>\n'
        "  </div>\n"
        f'  <div class="builder-grid">{cards}</div>\n'
        "</div>\n"
        "</section>\n"
    )


def hero_location_line(biz: dict) -> str:
    trade = primary_trade(biz)
    areas = [a.strip() for a in (biz.get("areas") or []) if a and str(a).strip()]
    if areas:
        loc = f"Serving {format_areas_list(areas)}"
    else:
        loc = location_label(biz)
    if trade:
        return f"{esc_text(trade)} · {esc_text(loc)}"
    return esc_text(loc)


def upgrade_page(
    path: Path,
    biz: dict,
    all_biz: list[dict],
    icons: dict[str, str],
) -> bool:
    html = path.read_text(encoding="utf-8")
    original = html
    name = biz["n"]
    slug = biz["s"]
    title = make_title(biz)
    desc = make_description(biz)
    intro = make_intro(biz)
    stype = schema_type(biz)
    crumbs, lb = build_schema(biz)
    color = avatar_color(html)
    initials = get_initials(name)
    claim_q = quote(name)

    # --- Head SEO ---
    html = re.sub(
        r"<title>.*?</title>",
        f"<title>{esc_text(title)}</title>",
        html,
        count=1,
        flags=re.S,
    )
    html = re.sub(
        r'<meta content="[^"]*" name="description"/>',
        f'<meta content="{esc(desc)}" name="description"/>',
        html,
        count=1,
    )
    html = re.sub(
        r'<meta property="og:title" content="[^"]*"/>',
        f'<meta property="og:title" content="{esc(title)}"/>',
        html,
        count=1,
    )
    html = re.sub(
        r'<meta property="og:description" content="[^"]*"/>',
        f'<meta property="og:description" content="{esc(desc)}"/>',
        html,
        count=1,
    )
    html = re.sub(
        r'<meta name="twitter:title" content="[^"]*"/>',
        f'<meta name="twitter:title" content="{esc(title)}"/>',
        html,
        count=1,
    )
    html = re.sub(
        r'<meta name="twitter:description" content="[^"]*"/>',
        f'<meta name="twitter:description" content="{esc(desc)}"/>',
        html,
        count=1,
    )
    # Geo placename from real town when known
    city = get_city(biz.get("a"))
    geo = f"{city}, Michigan" if city else "Northwest Michigan"
    html = re.sub(
        r'<meta name="geo.placename" content="[^"]*"/>',
        f'<meta name="geo.placename" content="{esc(geo)}"/>',
        html,
        count=1,
    )

    # Preserve/apply noindex from listing data across regenerations
    html = set_robots_meta(html, noindex=is_noindex(biz))

    schema_html = (
        f'<script type="application/ld+json">{json.dumps(crumbs, ensure_ascii=False, separators=(",", ":"))}</script>'
        f'<script type="application/ld+json">{json.dumps(lb, ensure_ascii=False, separators=(",", ":"))}</script>'
    )
    html = re.sub(
        r"(<!-- Schema -->\s*)(?:<script type=\"application/ld\+json\">.*?</script>\s*)+",
        r"\1" + schema_html + "\n",
        html,
        count=1,
        flags=re.S,
    )

    # --- Remove stats ticker from business pages (open cleanly on main nav) ---
    html = re.sub(
        r'<div class="top-bar">.*?</div>\s*',
        "",
        html,
        count=1,
        flags=re.S,
    )

    # Mark body for page-scoped modern styles
    if 'class="biz-page"' not in html and "class='biz-page'" not in html:
        html = re.sub(
            r"<body([^>]*)>",
            lambda m: (
                m.group(0)
                if "biz-page" in m.group(1)
                else f'<body class="biz-page"{m.group(1)}>'
                if m.group(1).startswith(" ")
                else f'<body class="biz-page" {m.group(1).lstrip()}>'
                if m.group(1)
                else '<body class="biz-page">'
            ),
            html,
            count=1,
        )

    # --- Breadcrumbs only (hub link moved below profile content) ---
    html = re.sub(
        r'<div class="breadcrumbs">.*?</div>\s*(?:<!-- gtb-hub-link -->\s*'
        r'<p class="biz-hub-context"[^>]*>.*?</p>\s*)?',
        breadcrumbs_html(biz) + "\n",
        html,
        count=1,
        flags=re.S,
    )
    # Strip any leftover hub blocks near the top chrome
    html = re.sub(
        r'<!-- gtb-hub-link -->\s*<p class="biz-hub-context"[^>]*>.*?</p>\s*',
        "",
        html,
        flags=re.S,
    )

    # --- Hero: logo / photo backdrop / verified badge ---
    cats = biz.get("c") or []
    chip_bits = []
    for c in cats[:4]:
        chip_bits.append(f'<span class="biz-cat-chip">{esc_text(c)}</span>')
    if is_claimed(biz):
        chip_bits.append(claimed_badge_html("hero"))
    chips = ""
    if chip_bits:
        chips = f'<div class="biz-hero-chips">{"".join(chip_bits)}</div>'
    verified_sub = ""
    if is_claimed(biz):
        verified_sub = (
            '<p class="biz-verified-sub">Owner-verified business profile</p>'
        )
    hero_href = asset_href(biz.get("hero_image")) if is_claimed(biz) else None
    hero_classes = "page-hero biz-hero"
    bg_classes = "page-hero-bg"
    bg_style = ""
    if hero_href:
        hero_classes += " biz-hero--has-photo"
        bg_classes += " biz-hero-photo-bg"
        bg_style = f' style="background-image:url(\'{esc(hero_href)}\');"'
    hero_inner = (
        f"{logo_html(biz, initials, color)}\n"
        f'  <div class="biz-hero-meta">\n'
        f"    {chips}\n"
        f"    <h1>{esc_text(name)}</h1>\n"
        f"    {verified_sub}\n"
        f'    <p class="page-hero-desc">{hero_location_line(biz)}</p>\n'
        f"  </div>"
    )
    # Replace entire hero section for clean class/structure control
    html = re.sub(
        r'<section class="page-hero"[^>]*>\s*'
        r'<div class="page-hero-bg"[^>]*>\s*</div>\s*'
        r'<div class="page-hero-content"[^>]*>\s*.*?'
        r"</div>\s*</section>",
        (
            f'<section class="{hero_classes}">\n'
            f'<div class="{bg_classes}"{bg_style}></div>\n'
            f'<div class="page-hero-content biz-hero-content">\n'
            f"  {hero_inner}\n"
            f"</div>\n"
            f"</section>"
        ),
        html,
        count=1,
        flags=re.S,
    )

    # --- Article microdata type + props ---
    html = re.sub(
        r'<article itemscope itemtype="https://schema\.org/[^"]+">\s*'
        r'(?:<meta itemprop="[^"]+" content="[^"]*"/>\s*)*',
        f'<article itemscope itemtype="https://schema.org/{stype}">\n'
        f'<meta itemprop="name" content="{esc(name)}"/>\n'
        + (
            f'<meta itemprop="telephone" content="{esc(format_phone(biz["p"]))}"/>\n'
            if biz.get("p")
            else ""
        )
        + (f'<meta itemprop="url" content="{esc(biz["w"])}"/>\n' if biz.get("w") else "")
        + "\n",
        html,
        count=1,
    )

    # --- Rebuild detail-main column (about / areas / services / optional CTAs) ---
    if biz.get("d"):
        # Multi-paragraph unique about; keep phone/address visible in the body
        paras = [p.strip() for p in str(intro).split("\n\n") if p.strip()]
        about_parts = [f"        <p>{esc_text(p)}</p>" for p in paras]
        contact_bits = []
        if biz.get("p"):
            contact_bits.append(f"Call {format_phone(biz['p'])}")
        if biz.get("a"):
            contact_bits.append(f"Address on file: {biz['a']}")
        if contact_bits:
            contact_line = "; ".join(contact_bits) + "."
            body_blob = "\n\n".join(paras)
            # Skip when `d` already ends with / includes this Call + Address closer
            already = contact_line.lower() in body_blob.lower() or (
                bool(biz.get("p"))
                and format_phone(biz["p"]) in body_blob
                and re.search(r"(?i)\bcall\b", body_blob)
                and (not biz.get("a") or biz["a"] in body_blob)
            )
            if not already:
                about_parts.append(f"        <p>{esc_text(contact_line)}</p>")
        lic = biz.get("license")
        if isinstance(lic, dict) and lic.get("type"):
            lic_bits = [str(lic["type"])]
            if lic.get("status"):
                lic_bits.append(f"status: {lic['status']}")
            if lic.get("number"):
                lic_bits.append(f"license #{lic['number']}")
            src = f" (source: {lic['source']})" if lic.get("source") else ""
            about_parts.append(
                f"        <p>{esc_text('Licensing note: ' + '; '.join(lic_bits) + src + '.')}</p>"
            )
        # No hub-follow boilerplate on enriched pages — that was shared filler
        about_paras = "\n".join(about_parts)
    elif cats:
        follow = (
            "Browse their trade categories below, or explore our "
            '<a href="../traverse-city-home-builders" '
            'style="color:var(--copper-warm);font-weight:600;text-decoration:none;">'
            "Traverse City home builders</a> hub for the wider Northwest Michigan market."
        )
        about_paras = f"        <p>{esc_text(intro)}</p>\n        <p>{follow}</p>"
    else:
        follow = (
            "Explore our "
            '<a href="../traverse-city-home-builders" '
            'style="color:var(--copper-warm);font-weight:600;text-decoration:none;">'
            "Traverse City home builders</a> hub or the "
            '<a href="../categories" '
            'style="color:var(--copper-warm);font-weight:600;text-decoration:none;">'
            "full category directory</a> for more Northwest Michigan contractors."
        )
        about_paras = f"        <p>{esc_text(intro)}</p>\n        <p>{follow}</p>"

    main_parts = [
        '<div class="about-section">\n'
        '      <div class="section-label">About</div>\n'
        f"      <h2>About {esc_text(name)}</h2>\n"
        '      <div class="about-text">\n'
        f"{about_paras}\n"
        "      </div>\n"
        "    </div>"
    ]
    areas_block = service_areas_html(biz)
    if areas_block:
        main_parts.append(areas_block)
    services = services_html(biz, icons)
    if services:
        main_parts.append(services)

    # Preserve gallery / claim UI only when useful. Enriched pages hide the empty
    # photo-gallery wireframe (shared boilerplate) unless real photos exist.
    gallery_html = ""
    claim_html = ""
    if has_photos(biz):
        g = extract_div_by_class(html, "gallery-section")
        if g:
            gallery_html = g
    elif not biz.get("d") and not (is_claimed(biz) and not has_photos(biz)):
        g = extract_div_by_class(html, "gallery-section")
        if g:
            gallery_html = g
    if not is_claimed(biz) and not biz.get("d"):
        c = extract_div_by_class(html, "claim-banner")
        if c:
            claim_html = c
    elif not is_claimed(biz) and biz.get("d"):
        # Keep production claim-banner copy (owner sales CTA)
        claim_html = (
            '<div class="claim-banner"> <h3>Is This Your Business?</h3> '
            "<p>Claim your free listing to add photos, a detailed description, "
            "and showcase your best work. Premium listings get priority "
            "placement and lead generation.</p> "
            f'<a href="../claim?business={quote(name)}" class="btn-primary">'
            "Claim This Listing</a> </div>"
        )
    if gallery_html:
        main_parts.append(gallery_html)
    if claim_html:
        main_parts.append(claim_html)

    main_inner = "\n    \n    ".join(main_parts) + "\n    "
    html = replace_div_inner(html, "detail-main", main_inner)

    # --- Sidebar: one consolidated sticky action card ---
    sidebar_body = sidebar_html(biz)
    html = replace_div_inner(
        html,
        "detail-sidebar",
        sidebar_body + "\n  ",
    )
    # If sidebar was missing (shouldn't happen), append before </article>
    if 'class="detail-sidebar"' not in html:
        insert_at = html.find("</article>")
        block = f'<div class="detail-sidebar">\n    {sidebar_body}\n  </div>\n'
        if insert_at >= 0:
            html = html[:insert_at] + block + html[insert_at:]
        else:
            html += block

    # --- Hub cross-link below profile content (above related listings) ---
    related = related_businesses(biz, all_biz)
    similar = similar_html(biz, related)
    similar_with_hub = HUB_BLOCK + similar
    if re.search(r'<section class="similar-section">.*?</section>', html, re.S):
        html = re.sub(
            r'(?:<!-- gtb-hub-link -->\s*<p class="biz-hub-context"[^>]*>.*?</p>\s*)?'
            r'<section class="similar-section">.*?</section>\s*',
            similar_with_hub,
            html,
            count=1,
            flags=re.S,
        )
    elif similar:
        html = re.sub(
            r"(</main>\s*)",
            r"\1\n" + similar_with_hub,
            html,
            count=1,
        )
    else:
        # Still place hub link before CTA / footer if no related section
        if "biz-hub-context" not in html:
            html = re.sub(
                r'(<section class="cta-banner")',
                HUB_BLOCK + r"\1",
                html,
                count=1,
            )

    # Ensure claim links still use the business name (should already)
    # Normalize claim query encoding
    html = re.sub(
        r'href="\.\./claim\?business=[^"]+"',
        f'href="../claim?business={claim_q}"',
        html,
    )

    # Inject / refresh modern business CSS in embedded stylesheets
    css_block = "\n" + BIZ_MODERN_CSS.strip() + "\n"
    if "/* === Modern business listing presentation === */" in html:
        html = re.sub(
            r"\n?/\* === Modern business listing presentation === \*/.*?(?=</style>)",
            css_block,
            html,
            count=1,
            flags=re.S,
        )
    else:
        html = re.sub(r"</style>", css_block + "</style>", html, count=1)

    # Collapse runaway blank lines from prior regenerations
    html = re.sub(r"\n{3,}", "\n\n", html)

    # Safety: no template leaks
    if "${" in html or "undefined" in html:
        raise RuntimeError(f"Template leak detected in {path.name}")

    if html != original:
        path.write_text(html, encoding="utf-8")
        return True
    return False


CAT_SLUGS: dict[str, str] = {}


def _find_div_span(html: str, class_name: str) -> tuple[int, int, int] | None:
    """Return (start, inner_start, end_after_close) for first matching div."""
    token = f'<div class="{class_name}"'
    start = html.find(token)
    if start < 0:
        m = re.search(rf'<div class="[^"]*\b{re.escape(class_name)}\b[^"]*"', html)
        if not m:
            return None
        start = m.start()
    i = html.find(">", start)
    if i < 0:
        return None
    depth = 1
    pos = i + 1
    while pos < len(html) and depth:
        next_open = html.find("<div", pos)
        next_close = html.find("</div>", pos)
        if next_close < 0:
            return None
        if next_open != -1 and next_open < next_close:
            depth += 1
            pos = next_open + 4
        else:
            depth -= 1
            pos = next_close + 6
    return start, i + 1, pos


def extract_div_by_class(html: str, class_name: str) -> str:
    """Return the full outer HTML of the first matching balanced div, or ''."""
    span = _find_div_span(html, class_name)
    if not span:
        return ""
    start, _, end = span
    return html[start:end]


def replace_div_inner(html: str, class_name: str, inner: str) -> str:
    """Replace the inner HTML of the first matching balanced div."""
    span = _find_div_span(html, class_name)
    if not span:
        return html
    start, inner_start, end = span
    # end points just after </div>; keep the closing tag
    close_at = html.rfind("</div>", inner_start, end)
    if close_at < 0:
        return html
    return html[:inner_start] + "\n    " + inner + html[close_at:]


def remove_div_by_class(html: str, class_name: str) -> str:
    """Remove the first <div class="class_name">…</div> with balanced nesting."""
    span = _find_div_span(html, class_name)
    if not span:
        return html
    start, _, pos = span
    # Trim surrounding whitespace so claimed pages don't leave a blank gap
    left = start
    while left > 0 and html[left - 1] in " \t":
        left -= 1
    if left > 0 and html[left - 1] == "\n":
        left -= 1
    return html[:left] + "\n    " + html[pos:]


def fix_phone_website_rows(html: str) -> str:
    """Repair broken Phone tel: quotes and rename Web → Website labels."""
    # Broken generator output: <a href="tel:+1...>"  (missing closing quote).
    # Keep the capture tight (digits / + only) so we don't swallow later tags.
    html = re.sub(
        r'(<span class="si-label">Phone</span><a href="tel:)(\+?\d+)>',
        r'\1\2">',
        html,
    )
    # Undo a prior over-greedy fix that produced </li">
    html = html.replace("</li\">", "</li>")
    html = html.replace(
        '<span class="si-label">Web</span>',
        '<span class="si-label">Website</span>',
    )
    return html


def main() -> None:
    global CAT_SLUGS
    only: set[str] | None = None
    flags = set(sys.argv[1:])
    fix_all_phone = "--fix-phone-rows" in flags
    if "--only" in flags:
        raw = sys.argv[1:]
        i = raw.index("--only")
        only = {a for a in raw[i + 1 :] if not a.startswith("--")}
        if not only:
            raise SystemExit("usage: upgrade_business_pages.py --only <slug> [slug...]")

    businesses = extract_businesses()
    by_slug = {b["s"]: b for b in businesses}
    CAT_SLUGS = build_cat_slug_map()
    icons = build_icon_map()

    changed = 0
    phone_fixed = 0
    missing = []
    for path in sorted(BIZ_DIR.glob("*.html")):
        slug = path.stem
        if only is not None and slug not in only:
            if fix_all_phone:
                text = path.read_text(encoding="utf-8")
                fixed = fix_phone_website_rows(text)
                if fixed != text:
                    path.write_text(fixed, encoding="utf-8")
                    phone_fixed += 1
            continue
        biz = by_slug.get(slug)
        if not biz:
            missing.append(slug)
            continue
        if upgrade_page(path, biz, businesses, icons):
            changed += 1
        elif fix_all_phone:
            text = path.read_text(encoding="utf-8")
            fixed = fix_phone_website_rows(text)
            if fixed != text:
                path.write_text(fixed, encoding="utf-8")
                phone_fixed += 1

    if only is None and fix_all_phone:
        for path in sorted(BIZ_DIR.glob("*.html")):
            if path.stem in by_slug:
                continue
            text = path.read_text(encoding="utf-8")
            fixed = fix_phone_website_rows(text)
            if fixed != text:
                path.write_text(fixed, encoding="utf-8")
                phone_fixed += 1

    scope = f" (only {', '.join(sorted(only))})" if only else ""
    print(f"Upgraded {changed} business pages{scope} ({len(businesses)} in data)")
    if phone_fixed:
        print(f"Fixed Phone/Website rows on {phone_fixed} pages")
    if missing and only is None:
        print(f"WARNING: {len(missing)} HTML files with no data match: {missing[:10]}")
        sys.exit(1)
    if only is not None:
        not_found = [s for s in only if s not in by_slug]
        if not_found:
            print(f"ERROR: slug(s) not in data: {not_found}")
            sys.exit(1)


if __name__ == "__main__":
    main()
