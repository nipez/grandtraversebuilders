#!/usr/bin/env python3
"""Strip AI-looking design tells: serif fonts, emoji icons, uniform cards, fluff copy."""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

DM_SANS_URL = (
    "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@"
    "0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;0,9..40,800;1,9..40,400&display=swap"
)

# Minimal Lucide-style stroke icons (24 viewBox)
def svg(paths: str, size: int = 20) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
        f'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
        f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{paths}</svg>'
    )


ICONS = {
    "home": svg(
        '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/>'
        '<path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
    ),
    "hammer": svg(
        '<path d="m15 12-8.373 8.373a1 1 0 1 1-3-3L12 9"/>'
        '<path d="m18 15 4-4"/>'
        '<path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-2.26a6 6 0 0 0-4.202-1.756L9 2.96l.92.82A6.18 6.18 0 0 1 12 8.4V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5"/>'
    ),
    "zap": svg('<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>'),
    "layers": svg(
        '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/>'
        '<path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/>'
        '<path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>'
    ),
    "hard-hat": svg(
        '<path d="M10 6V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1"/>'
        '<path d="M2 17v1a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-1"/>'
        '<path d="M2 12v5"/>'
        '<path d="M22 12v5"/>'
        '<path d="M4 12a8 8 0 0 1 16 0"/>'
    ),
    "wrench": svg(
        '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'
    ),
    "snowflake": svg(
        '<path d="m10 20-1.25-2.5L6 18"/>'
        '<path d="M10 4 8.75 6.5 6 6"/>'
        '<path d="m14 20 1.25-2.5L18 18"/>'
        '<path d="m14 4 1.25 2.5L18 6"/>'
        '<path d="m17 21-3-6h-4"/>'
        '<path d="m17 3-3 6 1.5 3"/>'
        '<path d="M2 12h6.5L10 9"/>'
        '<path d="m20 10-1.5 2 1.5 2"/>'
        '<path d="M22 12h-6.5L14 15"/>'
        '<path d="m4 10 1.5 2L4 14"/>'
        '<path d="m7 21 3-6-1.5-3"/>'
        '<path d="m7 3 3 6h4"/>'
    ),
    "cooking-pot": svg(
        '<path d="M2 12h20"/>'
        '<path d="M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"/>'
        '<path d="m4 8 16-4"/>'
        '<path d="m8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.47a2 2 0 0 1 2.43 1.46l.45 1.8"/>'
    ),
    "store": svg(
        '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/>'
        '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>'
        '<path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/>'
        '<path d="M2 7h20"/>'
        '<path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>'
    ),
    "panel-top": svg(
        '<rect width="18" height="18" x="3" y="3" rx="2"/>'
        '<path d="M3 9h18"/>'
    ),
    "landmark": svg(
        '<path d="M10 18v-7"/>'
        '<path d="M11.12 2.198a2 2 0 0 1 1.76.006l7.866 3.805c.57.275.57 1.13 0 1.404L12.88 11.2a2 2 0 0 1-1.76.006L3.254 7.413c-.57-.275-.57-1.13 0-1.404z"/>'
        '<path d="M14 18v-7"/>'
        '<path d="M18 18v-7"/>'
        '<path d="M3 22h18"/>'
        '<path d="M6 18v-7"/>'
    ),
    "banknote": svg(
        '<rect width="20" height="12" x="2" y="6" rx="2"/>'
        '<circle cx="12" cy="12" r="2"/>'
        '<path d="M6 12h.01M18 12h.01"/>'
    ),
    "archive": svg(
        '<rect width="20" height="5" x="2" y="3" rx="1"/>'
        '<path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/>'
        '<path d="M10 12h4"/>'
    ),
    "shield": svg('<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>'),
    "shovel": svg(
        '<path d="M2 22v-5l5-5 5 5-5 5z"/>'
        '<path d="M9.5 14.5 16 8"/>'
        '<path d="m17 2 5 5-.5.5a3.53 3.53 0 0 1-5 0s0 0 0 0a3.53 3.53 0 0 1 0-5L17 2"/>'
    ),
    "clipboard-list": svg(
        '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/>'
        '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>'
        '<path d="M12 11h4"/>'
        '<path d="M12 16h4"/>'
        '<path d="M8 11h.01"/>'
        '<path d="M8 16h.01"/>'
    ),
    "paintbrush": svg(
        '<path d="m14.622 17.897-10.68-2.913"/>'
        '<path d="M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z"/>'
        '<path d="M9 8c-1.804 2.71-3.97 3.442-6.075 4.312-.348.146-.595.501-.595.898v.41c0 .10.10.0.2.668l.286.286a2 2 0 0 0 2.828 0l.287-.287A.87.87 0 0 0 6.5 13H8"/>'
    ),
    "trees": svg(
        '<path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z"/>'
        '<path d="M7 16v6"/>'
        '<path d="M13 19v3"/>'
        '<path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5"/>'
    ),
    "armchair": svg(
        '<path d="M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3"/>'
        '<path d="M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/>'
        '<path d="M5 18v2"/>'
        '<path d="M19 18v2"/>'
    ),
    "building": svg(
        '<rect width="16" height="20" x="4" y="2" rx="2" ry="2"/>'
        '<path d="M9 22v-4h6v4"/>'
        '<path d="M8 6h.01"/>'
        '<path d="M16 6h.01"/>'
        '<path d="M12 6h.01"/>'
        '<path d="M12 10h.01"/>'
        '<path d="M12 14h.01"/>'
        '<path d="M16 10h.01"/>'
        '<path d="M16 14h.01"/>'
        '<path d="M8 10h.01"/>'
        '<path d="M8 14h.01"/>'
    ),
    "handshake": svg(
        '<path d="m11 17 2 2a1 1 0 1 0 3-3"/>'
        '<path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/>'
        '<path d="m21 3 1 11h-2"/>'
        '<path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/>'
        '<path d="M3 4h8"/>'
    ),
    "flame": svg(
        '<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/>'
    ),
    "lightbulb": svg(
        '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/>'
        '<path d="M9 18h6"/>'
        '<path d="M10 22h4"/>'
    ),
    "hand": svg(
        '<path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/>'
        '<path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/>'
        '<path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/>'
        '<path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>'
    ),
    "map": svg(
        '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/>'
        '<path d="M15 5.764v15"/>'
        '<path d="M9 3.236v15"/>'
    ),
    "droplet": svg(
        '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>'
    ),
    "car": svg(
        '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/>'
        '<circle cx="7" cy="17" r="2"/>'
        '<path d="M9 17h6"/>'
        '<circle cx="17" cy="17" r="2"/>'
    ),
    "axe": svg(
        '<path d="m14 12-8.5 8.5a2.12 2.12 0 1 1-3-3L11 9"/>'
        '<path d="M15 13 9 7l4-4 6 6h3a8 8 0 0 1-7 7z"/>'
    ),
    "smartphone": svg(
        '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/>'
        '<path d="M12 18h.01"/>'
    ),
    "phone": svg(
        '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
        16,
    ),
    "globe": svg(
        '<circle cx="12" cy="12" r="10"/>'
        '<path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>'
        '<path d="M2 12h20"/>',
        16,
    ),
    "map-pin": svg(
        '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/>'
        '<circle cx="12" cy="10" r="3"/>',
        16,
    ),
    "tool": svg(
        '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'
    ),
}

# Fix phone/globe/map-pin which used wrong svg() call signature above
ICONS["phone"] = svg(
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    16,
)
ICONS["globe"] = svg(
    '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    16,
)
ICONS["map-pin"] = svg(
    '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    16,
)

EMOJI_TO_ICON = {
    "🏠": "home",
    "🔨": "hammer",
    "⚡": "zap",
    "🧱": "layers",
    "🏗️": "hard-hat",
    "🏗": "hard-hat",
    "🔧": "wrench",
    "❄️": "snowflake",
    "❄": "snowflake",
    "🍳": "cooking-pot",
    "🏪": "store",
    "🪟": "panel-top",
    "🏦": "landmark",
    "💰": "banknote",
    "🗄️": "archive",
    "🗄": "archive",
    "🛡️": "shield",
    "🛡": "shield",
    "🚜": "shovel",
    "📋": "clipboard-list",
    "🎨": "paintbrush",
    "🪵": "trees",
    "🪑": "armchair",
    "🏘️": "building",
    "🏘": "building",
    "🤝": "handshake",
    "🔥": "flame",
    "💡": "lightbulb",
    "🧤": "hand",
    "🗺️": "map",
    "🗺": "map",
    "💧": "droplet",
    "🚗": "car",
    "🏚️": "home",
    "🏚": "home",
    "🪚": "axe",
    "📱": "smartphone",
    "🤎": "home",  # unlikely in icons
}


FONT_LINK_RE = re.compile(
    r'<link href="https://fonts\.googleapis\.com/css2\?[^"]+" rel="stylesheet"/>'
)

# Shared CSS patches applied to style blocks / style.css
CSS_REPLACEMENTS = [
    ("font-family:'DM Serif Display',serif", "font-family:'DM Sans',sans-serif"),
    ("font-family:'Source Serif 4',serif", "font-family:'DM Sans',sans-serif"),
    ("font-family: 'DM Serif Display', serif", "font-family:'DM Sans',sans-serif"),
    ("font-family: 'Source Serif 4', serif", "font-family:'DM Sans',sans-serif"),
    # Drop Georgia/Times/serif stacks if present
    (",Georgia,serif", ",sans-serif"),
    (", Georgia, serif", ",sans-serif"),
    (",Times New Roman,serif", ",sans-serif"),
    (", Times New Roman, serif", ",sans-serif"),
    (",Times,serif", ",sans-serif"),
    (", Times, serif", ",sans-serif"),
]

HEADING_CSS_SNIPPET = """
/* Typography: bold sans headings (no serif / no italic accents) */
h1,.page-hero h1,.blog-post-title,.logo-main,.ph-stat-num{font-family:'DM Sans',sans-serif;font-weight:800;font-style:normal;letter-spacing:-0.02em;}
h2,h3,.section-title,.about-section h2,.cat-about-inner h2,.gallery-section h2,.gallery-empty-cta h3,.claim-banner h3,.cta-banner h2,.no-results h3,.sidebar-card h3,.feat-name,.promo-title,.card-name,.blog-card-title,.blog-post-body h2,.blog-related-cats h3,.blog-sidebar-card h3,.pmb-q,.pmb-summary h3,.pmb-plan-title,.wz-title-text,.wz-type-title,.share-modal-header h3,.shared-plan-header h2,.plan-detail-header,.proj-title{font-family:'DM Sans',sans-serif;font-weight:700;font-style:normal;letter-spacing:-0.015em;}
.page-hero h1 em,.section-title em,h1 em,h2 em,h3 em{font-style:normal;font-weight:inherit;color:inherit;}
.page-hero-desc,.section-desc,.cta-banner p,.feat-tagline{font-family:'DM Sans',sans-serif;font-style:normal;}
.feat-tagline{font-style:normal;}
.trade-card-icon,.service-card-icon{color:inherit;}
.trade-card-icon{color:var(--stone);}
.trade-card-icon svg,.service-card-icon svg{width:20px;height:20px;display:block;}
.service-card-icon{color:var(--slate);display:flex;}
.service-card-icon svg{width:22px;height:22px;}
.sidebar-btn svg{width:16px;height:16px;flex-shrink:0;}
.btn-plan svg,.wz-fab svg,.btn-secondary svg,.btn-primary svg{width:16px;height:16px;vertical-align:-3px;margin-right:6px;}
/* Less templated cards */
.trade-card{background:transparent;border-radius:2px;border:1px solid rgba(28,43,54,0.1);padding:22px 20px;}
.trade-card:nth-child(3n+1){background:var(--white);}
.trade-card:nth-child(3n+2){background:var(--stone);}
.trade-card:nth-child(3n){background:transparent;border-color:rgba(28,43,54,0.14);}
.trade-card:hover{background:var(--white);border-color:rgba(28,43,54,0.22);transform:none;box-shadow:none;}
.trade-card-icon{background:var(--slate);border-radius:2px;}
.builder-card{border-radius:2px;border:1px solid rgba(28,43,54,0.08);background:var(--white);}
.builder-card:nth-child(odd){background:var(--white);}
.builder-card:nth-child(even){background:var(--stone);}
.builder-card:hover{transform:none;box-shadow:0 2px 10px rgba(14,25,32,0.06);border-color:rgba(28,43,54,0.16);}
.service-card{border-radius:2px;background:var(--white);border:1px solid rgba(28,43,54,0.08);}
.service-card:nth-child(even){background:var(--stone);}
.service-card:hover{transform:none;box-shadow:none;border-color:rgba(28,43,54,0.16);}
.all-cats-link{border-radius:2px;}
.featured-card,.feat-card{border-radius:2px;}
"""


def patch_fonts_css(text: str) -> str:
    text = FONT_LINK_RE.sub(
        f'<link href="{DM_SANS_URL}" rel="stylesheet"/>',
        text,
    )
    for old, new in CSS_REPLACEMENTS:
        text = text.replace(old, new)

    # Explicit heading weights in existing rules
    text = re.sub(
        r"(\.page-hero h1\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:800",
        text,
    )
    text = re.sub(
        r"(\.about-section h2\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:700",
        text,
    )
    text = re.sub(
        r"(\.gallery-section h2\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:700",
        text,
    )
    text = re.sub(
        r"(\.blog-post-body h2\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:700",
        text,
    )
    text = re.sub(
        r"(\.blog-related-cats h3\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:700",
        text,
    )

    # Remove italic gold em rule (replaced by snippet)
    text = re.sub(
        r"\.page-hero h1 em\{font-style:italic;color:var\(--copper-light\);\}",
        "",
        text,
    )
    text = re.sub(
        r"\.feat-tagline\{font-family:'DM Sans',sans-serif;font-size:\.8rem;font-style:italic;",
        ".feat-tagline{font-family:'DM Sans',sans-serif;font-size:.8rem;font-style:normal;",
        text,
    )

    # Inject heading/card CSS once before </style> if not already present
    if "Typography: bold sans headings" not in text and "</style>" in text:
        text = text.replace("</style>", HEADING_CSS_SNIPPET + "\n</style>", 1)

    # style.css has no </style>
    if text.lstrip().startswith("*,") or text.startswith("*,*::before") or "body{font-family" in text[:500]:
        if "Typography: bold sans headings" not in text and "link href" not in text[:200]:
            # Likely style.css
            pass

    return text


def patch_style_css(text: str) -> str:
    for old, new in CSS_REPLACEMENTS:
        text = text.replace(old, new)
    text = re.sub(
        r"(\.page-hero h1\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:800",
        text,
    )
    text = re.sub(
        r"(\.about-section h2\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:700",
        text,
    )
    text = re.sub(
        r"(\.gallery-section h2\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:700",
        text,
    )
    text = re.sub(
        r"(\.blog-post-body h2\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:700",
        text,
    )
    text = re.sub(
        r"(\.blog-related-cats h3\{[^}]*?)font-weight:\s*400",
        r"\1font-weight:700",
        text,
    )
    text = re.sub(
        r"\.page-hero h1 em\{font-style:italic;color:var\(--copper-light\);\}",
        "",
        text,
    )
    text = re.sub(
        r"\.feat-tagline\{font-family:'DM Sans',sans-serif;font-size:\.8rem;font-style:italic;",
        ".feat-tagline{font-family:'DM Sans',sans-serif;font-size:.8rem;font-style:normal;",
        text,
    )
    if "Typography: bold sans headings" not in text:
        text = text.rstrip() + "\n" + HEADING_CSS_SNIPPET
    return text


def replace_icon_divs(text: str) -> str:
    def repl(m: re.Match) -> str:
        cls = m.group(1)
        emoji = m.group(2).strip()
        # Normalize variation selectors
        key = emoji.replace("\ufe0f", "")
        # Try with and without VS16
        name = EMOJI_TO_ICON.get(emoji) or EMOJI_TO_ICON.get(key) or EMOJI_TO_ICON.get(emoji + "\ufe0f")
        if not name:
            # fallback wrench/tool
            name = "tool"
        return f'<div class="{cls}">{ICONS[name]}</div>'

    return re.sub(
        r'<div class="((?:trade|service)-card-icon)">([^<]*)</div>',
        repl,
        text,
    )


def replace_button_emojis(text: str) -> str:
    # Sidebar / CTA button prefixes
    replacements = [
        (r">📞\s*", f">{ICONS['phone']} "),
        (r">🌐\s*", f">{ICONS['globe']} "),
        (r">📍\s*", f">{ICONS['map-pin']} "),
        (r">🏠\s*Plan Your Build", f">{ICONS['home']} Plan Your Build"),
        (r">🏠\s*Build Planner", f">{ICONS['home']} Build Planner"),
        (r">🏠\s*My Build Team", f">{ICONS['home']} My Build Team"),
        # Floating FAB / wizard often uses emoji in text nodes
        (r"(>|\s)🏠(\s*Build Planner)", rf"\1{ICONS['home']}\2"),
        (r"(>|\s)🏠(\s*My Build Team)", rf"\1{ICONS['home']}\2"),
        (r"(>|\s)🏠(\s*Plan Your Build)", rf"\1{ICONS['home']}\2"),
    ]
    for pat, repl in replacements:
        text = re.sub(pat, repl, text)

    # Remaining standalone phone/globe/pin in button-like contexts
    text = text.replace("📞 ", f"{ICONS['phone']} ")
    text = text.replace("🌐 ", f"{ICONS['globe']} ")
    text = text.replace("📍 ", f"{ICONS['map-pin']} ")
    return text


def unwrap_h1_em(text: str) -> str:
    def repl(m: re.Match) -> str:
        inner = re.sub(r"</?em>", "", m.group(0))
        return inner

    return re.sub(r"<h1\b[^>]*>[\s\S]*?</h1>", repl, text, flags=re.I)


def patch_copy(text: str, path: Path) -> str:
    """Plainer copy; do not alter business names, titles/meta, schema, URLs."""
    # Targeted visible-copy fixes only
    specific = [
        (
            "The more detail you provide, the more tailored your plan will be.",
            "The more detail you provide, the more useful your plan will be.",
        ),
        (
            "Winter is the highest-leverage time for",
            "Winter is the best time for",
        ),
        (
            "a thorough inspection is one of the highest-leverage steps",
            "a thorough inspection is one of the most useful steps",
        ),
        (
            "A thorough inspection is one of the highest-leverage steps",
            "A thorough inspection is one of the most useful steps",
        ),
        (
            "Step-by-step guide to choosing every vendor for your build — from builder to landscaper. Save and share your picks.",
            "Step-by-step guide to choosing every vendor for your build, from builder to landscaper. Save and share your picks.",
        ),
        (
            "What luxury custom building means in Northern Michigan — lake lots, finishes, architects, process, and how to evaluate premium bu",
            "What luxury custom building means in Northern Michigan: lake lots, finishes, architects, process, and how to evaluate premium bu",
        ),
        (
            "Local listings for Traverse City–area home builders, contractors, and trades — not a contractor, not a ratings board.",
            "Local listings for Traverse City-area home builders, contractors, and trades. Not a contractor, not a ratings board.",
        ),
        (
            "serving Traverse City and Northwest Michigan — i",
            "serving Traverse City and Northwest Michigan, i",
        ),
        (
            "If your company should be listed — or you need to update an existing listing — use",
            "If your company should be listed, or you need to update an existing listing, use",
        ),
        (
            "then plan your build with local guides.",  # leave meta alone - this is in meta; skip via structure
            "then plan your build with local guides.",
        ),
        (
            "A practical starting point for finding home builders in Traverse City and Northwest Michigan — then browse the full contractor directo",
            "A practical starting point for finding home builders in Traverse City and Northwest Michigan. Then browse the full contractor directo",
        ),
        (
            "Looking for <strong>Traverse City home builders</strong> — or <strong>home builders Traverse City</strong>",
            "Looking for <strong>Traverse City home builders</strong>, or <strong>home builders Traverse City</strong>",
        ),
        (
            "These are real businesses already listed on this site — a small sample to illustrate the directory, not a ranking.",
            "These are real businesses already listed on this site: a small sample to illustrate the directory, not a ranking.",
        ),
        (
            "GC vs custom builder vs specialty trades — and how to compare licenses, insurance, and bids.",
            "GC vs custom builder vs specialty trades, and how to compare licenses, insurance, and bids.",
        ),
        (
            '<option value="free">Free Listing — Contact info, categories, description</option>',
            '<option value="free">Free Listing: Contact info, categories, description</option>',
        ),
        (
            '<option value="premium">Premium Listing — Photos, priority placement, lead gen</option>',
            '<option value="premium">Premium Listing: Photos, priority placement, lead gen</option>',
        ),
    ]
    for old, new in specific:
        if old != new:
            text = text.replace(old, new)

    # Category about copy: replace heavy em dashes in visible paragraphs only,
    # without touching <title>, meta, or schema. Operate inside body-ish content
    # after </style> / first </head>.
    head_end = text.find("</head>")
    if head_end == -1:
        return text
    head, body = text[: head_end + 7], text[head_end + 7 :]

    # Skip script blocks in body when replacing dashes in marketing prose
    parts = re.split(r"(<script\b[^>]*>[\s\S]*?</script>)", body, flags=re.I)

    def soften_dashes(chunk: str) -> str:
        # Only in tags that are copy containers; leave attributes alone by working on text nodes lightly
        # Replace " — " with ". " or ", " depending on context in common AI patterns
        chunk = chunk.replace(" — including ", ", including ")
        chunk = chunk.replace(" — from ", ", from ")
        chunk = chunk.replace(" — not ", ". Not ")
        chunk = chunk.replace(" — always ", ". Always ")
        chunk = chunk.replace(" — verify ", ". Verify ")
        chunk = chunk.replace(" — and ", ", and ")
        chunk = chunk.replace(" — or ", ", or ")
        chunk = chunk.replace(" — then ", ". Then ")
        chunk = chunk.replace(" — a ", ": a ")
        chunk = chunk.replace(" — ", ", ")
        # En-dash ranges in prose like April–May are fine to keep as hyphen
        chunk = re.sub(r"(?<=\w)–(?=\w)", "-", chunk)
        return chunk

    out = []
    for i, part in enumerate(parts):
        if i % 2 == 1:  # script
            out.append(part)
        else:
            out.append(soften_dashes(part))
    return head + "".join(out)


def process_file(path: Path) -> bool:
    original = path.read_text(encoding="utf-8")
    text = original

    if path.name == "style.css":
        text = patch_style_css(text)
    else:
        text = patch_fonts_css(text)
        text = unwrap_h1_em(text)
        text = replace_icon_divs(text)
        text = replace_button_emojis(text)
        text = patch_copy(text, path)

    if text != original:
        path.write_text(text, encoding="utf-8")
        return True
    return False


def main() -> None:
    changed = []
    files = [ROOT / "style.css"] + sorted(ROOT.rglob("*.html"))
    for path in files:
        if "node_modules" in path.parts or ".git" in path.parts:
            continue
        if process_file(path):
            changed.append(path.relative_to(ROOT))
    print(f"Updated {len(changed)} files")
    for p in changed[:30]:
        print(" ", p)
    if len(changed) > 30:
        print(f"  ... and {len(changed) - 30} more")


if __name__ == "__main__":
    main()
