#!/usr/bin/env node
/**
 * Generate 8 trade + city/county SEO hubs from directory inventory.
 * Run: node scripts/generate-trade-city-hubs.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

function loadBusinesses() {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const start = html.indexOf("const businesses=");
  let i = start + "const businesses=".length;
  let depth = 0;
  let end = -1;
  for (; i < html.length; i++) {
    if (html[i] === "[") depth++;
    else if (html[i] === "]") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  return JSON.parse(html.slice(start + "const businesses=".length, end + 1));
}

function cityFrom(a) {
  if (!a || !String(a).trim()) return "—";
  const parts = String(a).split(",");
  if (parts.length >= 2) {
    return parts[parts.length - 2].trim().replace(/\s+MI.*$/i, "").trim() || "—";
  }
  return "—";
}

function initials(name) {
  return String(name)
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function byCats(businesses, predicates) {
  return businesses.filter((b) => (b.c || []).some((c) => predicates.some((p) => p(c))));
}

const businesses = loadBusinesses();

const CSS = readFileSync("/tmp/gtb2-gen/shared-head-styles.html", "utf8");
const NAV = readFileSync("/tmp/gtb2-gen/nav.html", "utf8");
const FOOTER = readFileSync("/tmp/gtb2-gen/footer.html", "utf8");

// Extra hub-table CSS appended into page
const EXTRA_CSS = `
<style>
.hub-table-wrap{overflow-x:auto;margin:8px 0 28px;border:1px solid rgba(28,43,54,0.08);border-radius:2px;background:var(--white);}
.hub-table{width:100%;border-collapse:collapse;font-size:.88rem;}
.hub-table th{background:var(--stone);text-align:left;padding:12px 14px;font-weight:700;color:var(--slate);font-size:.68rem;letter-spacing:.06em;text-transform:uppercase;}
.hub-table td{padding:12px 14px;border-top:1px solid rgba(28,43,54,0.06);color:var(--text);vertical-align:top;}
.hub-table a{color:var(--copper-warm);font-weight:600;text-decoration:none;}
.hub-table a:hover{color:var(--copper);text-decoration:underline;}
.hub-table .muted{color:var(--text-soft);font-size:.82rem;}
.hub-cite{font-size:.82rem;color:var(--text-light);line-height:1.65;margin-top:10px;max-width:760px;}
.hub-cite a{color:var(--copper-warm);font-weight:600;text-decoration:none;}
.hub-cite a:hover{text-decoration:underline;}
.hub-callout{padding:18px 20px;border:1px solid rgba(28,43,54,0.08);background:var(--white);margin:18px 0 8px;max-width:820px;}
.hub-callout strong{color:var(--slate);}
.source-list{margin:12px 0 0;padding-left:18px;color:var(--text-light);font-size:.88rem;line-height:1.7;max-width:820px;}
.source-list a{color:var(--copper-warm);font-weight:600;text-decoration:none;}
.source-list a:hover{text-decoration:underline;}
.faq-section.hub-faq{border-top:1px solid rgba(28,43,54,0.05);}
</style>`;

function contractorTable(list) {
  const rows = list
    .map((b) => {
      const city = cityFrom(b.a);
      const phone = b.p ? `<a href="tel:${esc(b.p.replace(/[^\d+]/g, ""))}">${esc(b.p)}</a>` : `<span class="muted">—</span>`;
      const web = b.w
        ? `<a href="${esc(b.w)}" rel="noopener noreferrer" target="_blank">Website</a>`
        : `<span class="muted">—</span>`;
      const cats = esc((b.c || []).join(", "));
      return `<tr>
<td><a href="/business/${esc(b.s)}">${esc(b.n)}</a></td>
<td>${phone}</td>
<td>${esc(city)}</td>
<td>${web}</td>
<td>${cats}</td>
</tr>`;
    })
    .join("\n");
  return `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Contractor</th><th>Phone</th><th>City (from listing address)</th><th>Website</th><th>Categories</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
<p class="hub-cite">City is taken from the directory address when present. Blank addresses show as a dash. Listings are not rankings, ratings, or endorsements.</p>`;
}

function faqHtml(faqs) {
  return faqs
    .map(
      (f) => `<details class="faq-item">
<summary>${esc(f.q)}</summary>
<div class="faq-answer"><p>${f.a}</p></div>
</details>`
    )
    .join("\n");
}

function faqJson(faqs) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.aText || f.a.replace(/<[^>]+>/g, "") },
    })),
  };
}

function breadcrumbJson(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

function itemListJson(name, description, list) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    description,
    numberOfItems: list.length,
    itemListElement: list.map((b, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: b.n,
      url: `https://grandtraversebuilders.com/business/${b.s}`,
    })),
  };
}

function renderHub(cfg) {
  const url = `https://grandtraversebuilders.com/${cfg.slug}`;
  const crumbs = [
    { name: "Home", url: "https://grandtraversebuilders.com" },
    { name: cfg.crumb, url },
  ];
  const schemas = [
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: cfg.h1,
      description: cfg.metaDesc,
      url,
      isPartOf: {
        "@type": "WebSite",
        name: "Grand Traverse Builders",
        url: "https://grandtraversebuilders.com",
      },
      about: { "@type": "Thing", name: cfg.about },
    },
    breadcrumbJson(crumbs),
    itemListJson(cfg.listName, cfg.listDesc, cfg.contractors),
    faqJson(cfg.faqs),
  ];

  const schemaTags = schemas
    .map((s) => `<script type="application/ld+json">${JSON.stringify(s)}</script>`)
    .join("\n");

  const crumbHtml = `<div class="breadcrumbs"> <a href="/">Home</a><span class="sep">/</span> <span class="current">${esc(cfg.crumb)}</span>
</div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-J2WCDRKR73"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-J2WCDRKR73');</script>
<meta content="width=device-width, initial-scale=1.0" name="viewport"/>
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">
<link rel="icon" type="image/png" sizes="192x192" href="/favicon-192x192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">

<title>${esc(cfg.title)}</title>
<meta content="${esc(cfg.metaDesc)}" name="description"/>
<link rel="canonical" href="${url}"/>
<meta property="og:title" content="${esc(cfg.title)}"/>
<meta property="og:description" content="${esc(cfg.metaDesc)}"/>
<meta property="og:type" content="website"/>
<meta property="og:url" content="${url}"/>
<meta property="og:site_name" content="Grand Traverse Builders"/>
<meta property="og:locale" content="en_US"/>
<meta name="twitter:card" content="summary"/>
<meta name="twitter:title" content="${esc(cfg.title)}"/>
<meta name="twitter:description" content="${esc(cfg.metaDesc)}"/>
<meta name="geo.region" content="US-MI"/>
<meta name="geo.placename" content="${esc(cfg.geo)}"/>
${schemaTags}
<link href="https://fonts.googleapis.com" rel="preconnect"/>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;0,9..40,800;1,9..40,400&display=swap" rel="stylesheet"/>
${CSS}
${EXTRA_CSS}
<script src="/project.js" defer></script>
</head>
<body data-root="" class="page-hub">
${NAV}
${crumbHtml}
<section class="page-hero">
<div class="page-hero-bg"></div>
<div class="page-hero-content"> <div class="page-hero-tag">${esc(cfg.tag)}</div> <h1>${esc(cfg.h1)}</h1> <p class="page-hero-desc">${cfg.heroDesc}</p> <div class="hub-hero-actions"> <a href="${cfg.primaryHref}" class="btn-primary">${esc(cfg.primaryCta)}</a> <a href="/plan-my-build" class="btn-secondary">Plan My Build</a> </div>
</div>
</section>

<section class="hub-wrap">
<div class="hub-intro">
${cfg.introHtml}
</div>
<div class="hub-cta-row"> <a class="btn-primary" href="${cfg.primaryHref}">${esc(cfg.primaryCta)}</a> <a class="btn-secondary" href="/search">Search Directory</a> <a class="btn-secondary" href="/plan-my-build">Plan My Build</a> </div>
</section>

<section class="hub-section alt">
<div class="hub-section-inner">
<div class="section-header" style="margin-bottom:8px;"> <div class="section-tag">Directory Comparison</div> <h2 class="section-title">${esc(cfg.tableTitle)}</h2> <p class="section-desc">${esc(cfg.tableDesc)}</p> </div>
${contractorTable(cfg.contractors)}
</div>
</section>

<section class="hub-section">
<div class="hub-section-inner">
<div class="section-header" style="margin-bottom:8px;"> <div class="section-tag">Permits</div> <h2 class="section-title">${esc(cfg.permitTitle)}</h2> <p class="section-desc">${esc(cfg.permitDesc)}</p> </div>
${cfg.permitHtml}
</div>
</section>

<section class="hub-section alt">
<div class="hub-section-inner">
<div class="section-header" style="margin-bottom:8px;"> <div class="section-tag">Typical Costs</div> <h2 class="section-title">${esc(cfg.priceTitle)}</h2> <p class="section-desc">${esc(cfg.priceDesc)}</p> </div>
${cfg.priceHtml}
</div>
</section>

<section class="faq-section hub-faq">
<div class="faq-inner">
<div class="section-header"> <div class="section-tag">Common Questions</div> <h2 class="section-title">${esc(cfg.faqTitle)}</h2> <p class="section-desc">${esc(cfg.faqDesc)}</p> </div>
<div class="faq-grid">
${faqHtml(cfg.faqs)}
</div>
</div>
</section>

<section class="hub-section alt">
<div class="hub-section-inner">
<div class="section-header" style="margin-bottom:8px;"> <div class="section-tag">Related</div> <h2 class="section-title">Keep planning your project</h2> </div>
<div class="all-cats-grid" style="margin-top:12px;">
${cfg.related
  .map(
    (r) =>
      `<a class="all-cats-link" href="${r.href}"><span>${esc(r.label)}</span><span class="ac-count">${esc(r.count)}</span></a>`
  )
  .join(" ")}
</div>
</div>
</section>

<section class="cta-banner" id="cta">
<div class="cta-inner"> <h2>${esc(cfg.ctaTitle)}</h2> <p>${esc(cfg.ctaBody)}</p> <a href="${cfg.primaryHref}" class="btn-primary">${esc(cfg.primaryCta)}</a>
</div>
</section>
${FOOTER}
<script>window.addEventListener('scroll',()=>{document.getElementById('mainNav').classList.toggle('scrolled',window.scrollY>10);});</script>
</body></html>
`;
}

const electrical = byCats(businesses, [(c) => c === "Electrical Contractors"]);
const plumbing = byCats(businesses, [(c) => c === "Plumbing Contractors"]);
const hvac = byCats(businesses, [(c) => c === "HVAC Contractors"]);
const decks = byCats(businesses, [(c) => c === "Decks"]);
const roofing = byCats(businesses, [(c) => c === "Roofing"]);
const concrete = byCats(businesses, [
  (c) => /Concrete - Foundations/i.test(c),
  (c) => /Concrete Floors/i.test(c) && !/Closet/i.test(c),
]).filter((b) => !(b.c || []).some((c) => /Closet Systems/i.test(c)));

const leelanauCities = /Suttons Bay|Cedar|Maple City|Empire|Glen Arbor|Lake Leelanau|Leland|Northport|Omena/i;
const leelanauBuilders = byCats(businesses, [(c) => c === "Building Contractors"]).filter((b) =>
  leelanauCities.test(b.a || "")
);
// Also include named Leelanau firms even if city parse fails
const leelanauExtra = byCats(businesses, [(c) => c === "Building Contractors"]).filter(
  (b) => /Leelanau/i.test(b.n) && !leelanauBuilders.includes(b)
);
const leelanauAll = [...leelanauBuilders, ...leelanauExtra];

const excavSeptic = byCats(businesses, [
  (c) => c === "Excavating",
  (c) => c === "Septic Pumping",
  (c) => /Sewer & Water/i.test(c),
  (c) => c === "Well Drilling",
]);

const hubs = [
  {
    slug: "electricians-traverse-city",
    title: "Electricians in Traverse City | NW Michigan Directory",
    metaDesc:
      "Compare Traverse City electricians for panel upgrades, rewires, generators, and EV chargers. Real directory listings, Grand Traverse County permit notes, and cited cost ranges.",
    h1: "Electricians in Traverse City",
    crumb: "Electricians Traverse City",
    tag: "Trade Hub",
    geo: "Traverse City, Michigan",
    about: "Electricians and electrical contractors in Traverse City, Michigan",
    heroDesc:
      "Find electrical contractors listed for Traverse City and Northwest Michigan. Compare directory data, then confirm licenses, permits, and written scopes before work starts.",
    primaryHref: "/category/electrical-contractors",
    primaryCta: `Browse ${electrical.length} Electrical Listings`,
    listName: "Electrical contractors in the Grand Traverse Builders directory",
    listDesc: "Directory listings categorized as Electrical Contractors. Not a ranking.",
    contractors: electrical,
    introHtml: `<p>Need a <strong>Traverse City electrician</strong> for a panel upgrade, remodel rough-in, generator, or EV charger? This hub pulls every Electrical Contractors listing from the Grand Traverse Builders directory so you can compare names, phones, listing cities, websites, and categories in one place.</p>
<p>We do not invent star ratings or &ldquo;best of&rdquo; awards. Use the table below, open profiles, verify Michigan licensing through <a href="https://www.michigan.gov/lara/bureau-list/bcc" rel="noopener noreferrer" target="_blank">LARA / BCC</a>, and read our <a href="/blog/electrical-panel-upgrade-electrician-traverse-city">panel upgrade guide</a> before you shortlist.</p>`,
    tableTitle: "Electrical contractors in the directory",
    tableDesc: `${electrical.length} listings tagged Electrical Contractors. City comes from the published address when available.`,
    permitTitle: "Electrical permits in Grand Traverse County",
    permitDesc: "Trade permits for most of the county run through Construction Code. Confirm the path for your address.",
    permitHtml: `<div class="hub-callout"><p><strong>Who issues electrical permits:</strong> <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">Grand Traverse County Construction Code</a> issues electrical (and other trade) permits for most of the county. Apply through the <a href="https://www.gtcountymi.gov/2616/EPIC-GT-Self-Service-Portal" rel="noopener noreferrer" target="_blank">EPIC-GT portal</a>. Inside Traverse City limits, complete City land-use steps first when required, then County trade permits. Garfield Township issues its own building permits; County still handles trade permits countywide per the County&rsquo;s building-permit process notes.</p></div>
<ul class="source-list">
<li>County electrical application fee: <strong>$55</strong> non-refundable (includes one inspection), plus item fees such as service through 200 amps at <strong>$11</strong>, circuits at <strong>$6</strong> each, and additional/final inspections at <strong>$55</strong> (as summarized in our panel-upgrade guide from the County electrical permit application effective March 23, 2023). Confirm current amounts when you apply.</li>
<li>Sources: <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">gtcountymi.gov Construction Code</a>, <a href="https://www.gtcountymi.gov/898/Building-Permit-Process" rel="noopener noreferrer" target="_blank">Building Permit Process</a>, <a href="/blog/electrical-panel-upgrade-electrician-traverse-city">GTB electrical panel guide</a>.</li>
</ul>`,
    priceTitle: "Typical electrical project costs",
    priceDesc: "National planning bands plus local permit fees. Get Traverse City-area bids for your scope.",
    priceHtml: `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Project</th><th>Published figure</th><th>Source</th></tr></thead>
<tbody>
<tr><td>Electrical panel upgrade (typical)</td><td>About <strong>$1,600</strong> average; most about <strong>$1,200–$2,000</strong></td><td><a href="https://www.angi.com/articles/cost-upgrade-electrical-panel.htm" rel="noopener noreferrer" target="_blank">Angi, Cost to Upgrade an Electrical Panel [2026]</a></td></tr>
<tr><td>100A → 200A (wiring for extra circuits not included)</td><td>About <strong>$750–$2,000</strong></td><td>HomeAdvisor / Angi panel guides (cited in GTB panel guide)</td></tr>
<tr><td>Grand Traverse County electrical application</td><td><strong>$55</strong> + item fees (see permits)</td><td>County electrical permit application / GTB panel guide</td></tr>
</tbody></table></div>
<p class="hub-cite">Northern Michigan homes adding EV charging, heat pumps, or generators often need a load calculation first. TCLP customers should also check current EV/panel incentives on the utility&rsquo;s residential measures page.</p>`,
    faqTitle: "Hiring electricians in Traverse City",
    faqDesc: "Permits, licensing, panels, and how to compare quotes.",
    faqs: [
      {
        q: "Do I need a permit for electrical work in Grand Traverse County?",
        a: `Most panel changes, new circuits, and service work need a permit and inspection through <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">Grand Traverse County Construction Code</a>. Inside city limits, finish City land-use steps first when required, then County trade permits. Put who pulls the permit in your contract.`,
        aText:
          "Most panel changes, new circuits, and service work need a permit and inspection through Grand Traverse County Construction Code. Inside city limits, finish City land-use steps first when required, then County trade permits. Put who pulls the permit in your contract.",
      },
      {
        q: "What license should a Traverse City electrician have?",
        a: `Firms that contract electrical work generally need a Michigan Electrical Contractor license through <a href="https://www.michigan.gov/lara/bureau-list/bcc" rel="noopener noreferrer" target="_blank">LARA</a>, with a Master Electrician of record. Ask for numbers and verify them yourself.`,
        aText:
          "Firms that contract electrical work generally need a Michigan Electrical Contractor license through LARA, with a Master Electrician of record. Ask for numbers and verify them yourself.",
      },
      {
        q: "How much does a panel upgrade usually cost?",
        a: `Angi’s 2026 panel-upgrade guide puts a national average near <strong>$1,600</strong> (most about <strong>$1,200–$2,000</strong>). Local bids move with service size, panel location, and whether circuits are added. See our <a href="/blog/electrical-panel-upgrade-electrician-traverse-city">panel upgrade guide</a>.`,
        aText:
          "Angi’s 2026 panel-upgrade guide puts a national average near $1,600 (most about $1,200–$2,000). Local bids move with service size, panel location, and whether circuits are added.",
      },
      {
        q: "How should I compare electrician quotes?",
        a: `Get written scopes covering permits, panel or circuit work, device counts, and fixture allowances. Confirm licensing and insurance, ask for recent local references, and clarify lead times. Directory listings are not rankings.`,
        aText:
          "Get written scopes covering permits, panel or circuit work, device counts, and fixture allowances. Confirm licensing and insurance, ask for recent local references, and clarify lead times. Directory listings are not rankings.",
      },
    ],
    related: [
      { href: "/category/electrical-contractors", label: "Electrical Contractors", count: String(electrical.length) },
      { href: "/blog/electrical-panel-upgrade-electrician-traverse-city", label: "Panel upgrade guide", count: "Guide" },
      { href: "/hvac-contractors-traverse-city", label: "HVAC hub", count: "Hub" },
      { href: "/traverse-city-home-builders", label: "TC home builders hub", count: "Hub" },
    ],
    ctaTitle: "Ready to shortlist Traverse City electricians?",
    ctaBody: "Open the full electrical category, save favorites, or organize trades in Plan My Build.",
  },
  {
    slug: "plumbers-traverse-city",
    title: "Plumbers in Traverse City | NW Michigan Directory",
    metaDesc:
      "Compare Traverse City plumbers for remodels, water heaters, and new construction. Real directory listings, Grand Traverse County plumbing permit notes, and cited cost ranges.",
    h1: "Plumbers in Traverse City",
    crumb: "Plumbers Traverse City",
    tag: "Trade Hub",
    geo: "Traverse City, Michigan",
    about: "Plumbing contractors in Traverse City, Michigan",
    heroDesc:
      "Directory plumbers serving Traverse City and Northwest Michigan—compare listing data, then confirm permits, licensing, and written scopes.",
    primaryHref: "/category/plumbing-contractors",
    primaryCta: `Browse ${plumbing.length} Plumbing Listings`,
    listName: "Plumbing contractors in the Grand Traverse Builders directory",
    listDesc: "Directory listings categorized as Plumbing Contractors. Not a ranking.",
    contractors: plumbing,
    introHtml: `<p>Looking for <strong>Traverse City plumbing contractors</strong>? This hub lists every Plumbing Contractors entry in the directory with phone, listing city, website, and categories. Well water, seasonal cottages, and remodel rough-ins are common scopes in Grand Traverse County.</p>
<p>Many firms also appear under HVAC. Cross-check mechanical needs on our <a href="/hvac-contractors-traverse-city">HVAC hub</a>, and use the <a href="/blog/bathroom-remodel-cost-walk-in-shower-traverse-city">bathroom remodel cost guide</a> when plumbing moves are part of a bath project.</p>`,
    tableTitle: "Plumbing contractors in the directory",
    tableDesc: `${plumbing.length} listings tagged Plumbing Contractors.`,
    permitTitle: "Plumbing permits in Grand Traverse County",
    permitDesc: "Trade permits for fixtures, water heaters, and remodels.",
    permitHtml: `<div class="hub-callout"><p><strong>County plumbing path:</strong> Grand Traverse County Construction Code issues plumbing permits for most of the county via <a href="https://www.gtcountymi.gov/2616/EPIC-GT-Self-Service-Portal" rel="noopener noreferrer" target="_blank">EPIC-GT</a>. Confirm City vs township land-use needs before rough-in when walls or fixtures move.</p></div>
<ul class="source-list">
<li>Published County plumbing fees (from GTB bathroom remodel guide summarizing the County fee schedule): non-refundable application <strong>$55</strong> (includes one inspection); fixtures / water-connected appliances <strong>$7</strong> each; stacks <strong>$7</strong>; final or additional inspection <strong>$55</strong>. Confirm current fees on the County <a href="https://www.gtcountymi.gov/904/Fee-Schedule" rel="noopener noreferrer" target="_blank">fee schedule</a>.</li>
<li>Sources: <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">Construction Code</a>, <a href="https://www.gtcountymi.gov/904/Fee-Schedule" rel="noopener noreferrer" target="_blank">Fee Schedule</a>, <a href="/blog/bathroom-remodel-cost-walk-in-shower-traverse-city">GTB bathroom remodel guide</a>.</li>
</ul>`,
    priceTitle: "Typical plumbing-related costs",
    priceDesc: "Use cited remodel and bath benchmarks, then get local bids.",
    priceHtml: `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Project</th><th>Published figure</th><th>Source</th></tr></thead>
<tbody>
<tr><td>Primary bath remodel (local planning band)</td><td><strong>$20K – $55K+</strong></td><td><a href="/blog/home-remodeling-cost-traverse-city-northern-michigan">GTB remodeling cost guide</a></td></tr>
<tr><td>National bathroom remodel</td><td>About <strong>$12,158</strong> average; most about <strong>$6,652–$17,664</strong></td><td><a href="https://www.angi.com/articles/how-much-does-bathroom-remodel-cost.htm" rel="noopener noreferrer" target="_blank">Angi, Bathroom Remodel Cost [2026]</a></td></tr>
<tr><td>Tub-to-shower conversion</td><td>About <strong>$3,000</strong> average; most about <strong>$1,500–$8,000</strong></td><td><a href="https://www.angi.com/articles/tub-to-shower-conversion-cost.htm" rel="noopener noreferrer" target="_blank">Angi (cited in GTB bath guide)</a></td></tr>
</tbody></table></div>
<p class="hub-cite">Plumbing-only line items (water heaters, re-pipe, well pressure tanks) vary widely—ask for fixture counts, material brands, and who pulls the County permit.</p>`,
    faqTitle: "Hiring plumbers in Traverse City",
    faqDesc: "Permits, well homes, and comparing scopes.",
    faqs: [
      {
        q: "Do bathroom fixture changes need a plumbing permit?",
        a: `Usually yes when you add or relocate fixtures, water heaters, or drains. Grand Traverse County Construction Code publishes plumbing application fees starting at a <strong>$55</strong> application (one inspection) plus per-fixture fees. Confirm on the <a href="https://www.gtcountymi.gov/904/Fee-Schedule" rel="noopener noreferrer" target="_blank">County fee schedule</a>.`,
        aText:
          "Usually yes when you add or relocate fixtures, water heaters, or drains. Grand Traverse County Construction Code publishes plumbing application fees starting at a $55 application (one inspection) plus per-fixture fees. Confirm on the County fee schedule.",
      },
      {
        q: "Can the same company handle plumbing and HVAC?",
        a: `Several directory firms list both Plumbing Contractors and HVAC Contractors. That can simplify shared mechanical rooms, but still get written scopes and verify licenses for each trade.`,
        aText:
          "Several directory firms list both Plumbing Contractors and HVAC Contractors. That can simplify shared mechanical rooms, but still get written scopes and verify licenses for each trade.",
      },
      {
        q: "How do I budget a bath remodel that includes plumbing moves?",
        a: `Our local remodeling guide uses <strong>$20K–$55K+</strong> for a primary bath planning band; Angi and Cost vs. Value figures in the <a href="/blog/bathroom-remodel-cost-walk-in-shower-traverse-city">bathroom remodel guide</a> help frame national benchmarks.`,
        aText:
          "Our local remodeling guide uses $20K–$55K+ for a primary bath planning band; Angi and Cost vs. Value figures in the bathroom remodel guide help frame national benchmarks.",
      },
      {
        q: "Are directory plumbers ranked?",
        a: `No. The comparison table is alphabetical discovery data from the directory—name, phone, listing city, website, and categories only.`,
        aText:
          "No. The comparison table is alphabetical discovery data from the directory—name, phone, listing city, website, and categories only.",
      },
    ],
    related: [
      { href: "/category/plumbing-contractors", label: "Plumbing Contractors", count: String(plumbing.length) },
      { href: "/hvac-contractors-traverse-city", label: "HVAC hub", count: "Hub" },
      { href: "/blog/bathroom-remodel-cost-walk-in-shower-traverse-city", label: "Bath remodel costs", count: "Guide" },
      { href: "/category/water-treatment", label: "Water treatment", count: "Category" },
    ],
    ctaTitle: "Compare Traverse City plumbers next",
    ctaBody: "Open the plumbing category or assemble your remodel team in Plan My Build.",
  },
  {
    slug: "hvac-contractors-traverse-city",
    title: "HVAC Contractors in Traverse City | Heating & Cooling Hub",
    metaDesc:
      "Compare Traverse City HVAC contractors for furnaces, heat pumps, and cooling. Directory listings, Grand Traverse County mechanical permit notes, and cited cost ranges.",
    h1: "HVAC Contractors in Traverse City",
    crumb: "HVAC Traverse City",
    tag: "Trade Hub",
    geo: "Traverse City, Michigan",
    about: "HVAC contractors in Traverse City, Michigan",
    heroDesc:
      "Heating and cooling contractors listed for Traverse City and Northwest Michigan—sized for long heating seasons and lake-effect cold snaps.",
    primaryHref: "/category/hvac-contractors",
    primaryCta: `Browse ${hvac.length} HVAC Listings`,
    listName: "HVAC contractors in the Grand Traverse Builders directory",
    listDesc: "Directory listings categorized as HVAC Contractors. Not a ranking.",
    contractors: hvac,
    introHtml: `<p>Searching for <strong>Traverse City HVAC contractors</strong>? This hub compares every HVAC Contractors listing in the directory. Northern Michigan’s long heating season and humid summers reward Manual J–style load calculations, not generic equipment swaps.</p>
<p>Pair mechanical work with insulation upgrades when you change the envelope. See the <a href="/blog/insulation-contractor-cost-traverse-city">insulation cost guide</a> and related <a href="/plumbers-traverse-city">plumbing hub</a> for shared mechanical-room projects.</p>`,
    tableTitle: "HVAC contractors in the directory",
    tableDesc: `${hvac.length} listings tagged HVAC Contractors.`,
    permitTitle: "Mechanical permits in Grand Traverse County",
    permitDesc: "Furnaces, heat pumps, and duct changes usually need County mechanical permits.",
    permitHtml: `<div class="hub-callout"><p><strong>Mechanical / HVAC permits:</strong> Apply through <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">Grand Traverse County Construction Code</a> and <a href="https://www.gtcountymi.gov/2616/EPIC-GT-Self-Service-Portal" rel="noopener noreferrer" target="_blank">EPIC-GT</a> for most addresses. Confirm whether your township or the City of Traverse City needs land-use approval for outdoor equipment pads, generators, or additions.</p></div>
<ul class="source-list">
<li>County building/trade fee lines (plan review, inspections) are published on the <a href="https://www.gtcountymi.gov/904/Fee-Schedule" rel="noopener noreferrer" target="_blank">County fee schedule</a>. Mechanical item fees change—verify the current mechanical application rather than relying on outdated PDF copies.</li>
<li>Sources: <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">Construction Code</a>, <a href="https://www.gtcountymi.gov/904/Fee-Schedule" rel="noopener noreferrer" target="_blank">Fee Schedule</a>, <a href="/blog/building-permits-grand-traverse-county-guide">GTB permits guide</a>.</li>
</ul>`,
    priceTitle: "Typical HVAC replacement costs",
    priceDesc: "National Angi 2026 averages—use as planning bands before local bids.",
    priceHtml: `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Project</th><th>Published figure</th><th>Source</th></tr></thead>
<tbody>
<tr><td>New furnace installation</td><td>About <strong>$4,815</strong> average; most about <strong>$2,823–$6,898</strong></td><td><a href="https://www.angi.com/articles/how-much-does-it-cost-install-new-furnace.htm" rel="noopener noreferrer" target="_blank">Angi, New Furnace Cost [2026]</a></td></tr>
<tr><td>Heat pump installation</td><td>About <strong>$6,088</strong> average; most about <strong>$4,236–$7,943</strong></td><td><a href="https://www.angi.com/articles/how-much-does-heat-pump-cost.htm" rel="noopener noreferrer" target="_blank">Angi, Heat Pump Cost [2026]</a></td></tr>
<tr><td>Air-source heat pump band</td><td>About <strong>$4,500–$8,000</strong></td><td>Angi heat pump guide [2026]</td></tr>
</tbody></table></div>
<p class="hub-cite">Cold-climate equipment, duct repairs, and propane vs natural gas choices move Northern Michigan bids. Ask for design temperatures and whether backup heat is included.</p>`,
    faqTitle: "HVAC questions for Traverse City homes",
    faqDesc: "Furnaces, heat pumps, permits, and quote comparison.",
    faqs: [
      {
        q: "Are heat pumps a good fit for Traverse City winters?",
        a: `Cold-climate heat pumps can work well here, often with backup heat for the coldest stretches. Suitability depends on envelope, ducts, and rates. Ask for load calculations sized to local design temperatures.`,
        aText:
          "Cold-climate heat pumps can work well here, often with backup heat for the coldest stretches. Suitability depends on envelope, ducts, and rates. Ask for load calculations sized to local design temperatures.",
      },
      {
        q: "Do furnace or heat pump installs need a permit?",
        a: `Usually yes—mechanical permits run through Grand Traverse County Construction Code for most addresses. Confirm outdoor unit placement rules with your township or the City when applicable.`,
        aText:
          "Usually yes—mechanical permits run through Grand Traverse County Construction Code for most addresses. Confirm outdoor unit placement rules with your township or the City when applicable.",
      },
      {
        q: "What does a furnace replacement typically cost?",
        a: `Angi’s 2026 furnace guide cites a national average near <strong>$4,815</strong> (most about <strong>$2,823–$6,898</strong>). Local quotes should itemize equipment, labor, permit, and ductwork.`,
        aText:
          "Angi’s 2026 furnace guide cites a national average near $4,815 (most about $2,823–$6,898). Local quotes should itemize equipment, labor, permit, and ductwork.",
      },
      {
        q: "How should I compare HVAC bids?",
        a: `Match tonnage/BTU, efficiency ratings, warranty, permit handling, and whether Manual J / Manual D work is included. Listings here are discovery tools, not rankings.`,
        aText:
          "Match tonnage/BTU, efficiency ratings, warranty, permit handling, and whether Manual J / Manual D work is included. Listings here are discovery tools, not rankings.",
      },
    ],
    related: [
      { href: "/category/hvac-contractors", label: "HVAC Contractors", count: String(hvac.length) },
      { href: "/plumbers-traverse-city", label: "Plumbers hub", count: "Hub" },
      { href: "/category/insulation-contractors-installers", label: "Insulation", count: "Category" },
      { href: "/blog/insulation-contractor-cost-traverse-city", label: "Insulation costs", count: "Guide" },
    ],
    ctaTitle: "Shortlist Traverse City HVAC contractors",
    ctaBody: "Browse the HVAC category or save mechanical trades in Plan My Build.",
  },
  {
    slug: "deck-builders-traverse-city",
    title: "Deck Builders in Traverse City | Cost, Permits & Directory",
    metaDesc:
      "Compare Traverse City deck builders with real directory listings, Grand Traverse County permit notes, frost-depth footing rules, and cited national cost ranges.",
    h1: "Deck Builders in Traverse City",
    crumb: "Deck Builders Traverse City",
    tag: "Trade Hub",
    geo: "Traverse City, Michigan",
    about: "Deck builders in Traverse City, Michigan",
    heroDesc:
      "Deck contractors listed for Traverse City and Northwest Michigan—built for snow load, frost-depth footings, and a short outdoor season.",
    primaryHref: "/category/decks",
    primaryCta: `Browse ${decks.length} Deck Listings`,
    listName: "Deck builders in the Grand Traverse Builders directory",
    listDesc: "Directory listings categorized as Decks. Not a ranking.",
    contractors: decks,
    introHtml: `<p>Planning a <strong>Traverse City deck</strong>? This hub lists every Decks category entry so you can compare contractors without invented ratings. For full cost, material, and footing detail, read <a href="/blog/deck-builder-cost-permits-traverse-city">Deck Builder Cost, Permits &amp; Materials in Traverse City</a>.</p>
<p>Book design and permits early—outdoor framing sits in a short Northern Michigan warm-weather window.</p>`,
    tableTitle: "Deck builders in the directory",
    tableDesc: `${decks.length} listings tagged Decks.`,
    permitTitle: "Deck permits in Grand Traverse County",
    permitDesc: "Most attached or elevated decks need building permits and plan review.",
    permitHtml: `<div class="hub-callout"><p><strong>Permit path:</strong> Most townships pull building permits through <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">Grand Traverse County Construction Code</a> / <a href="https://www.gtcountymi.gov/2616/EPIC-GT-Self-Service-Portal" rel="noopener noreferrer" target="_blank">EPIC-GT</a>. Garfield Township issues its own building permits. Inside the City of Traverse City, finish land-use approvals first, then County building permits. Michigan Residential Code frost depth for exterior footings is generally <strong>42 inches</strong> below grade (with official exceptions)—confirm with your inspector.</p></div>
<ul class="source-list">
<li>County minimum building permit fee: <strong>$165</strong> (includes one inspection); additional inspections <strong>$55</strong>; plan-review fees apply separately per the published <a href="https://www.gtcountymi.gov/904/Fee-Schedule" rel="noopener noreferrer" target="_blank">fee schedule</a>.</li>
<li>Sources: <a href="https://www.gtcountymi.gov/898/Building-Permit-Process" rel="noopener noreferrer" target="_blank">Building Permit Process</a>, County fee schedule, <a href="/blog/deck-builder-cost-permits-traverse-city">GTB deck guide</a>.</li>
</ul>`,
    priceTitle: "Typical deck costs",
    priceDesc: "Cited national benchmarks from Cost vs. Value and Angi.",
    priceHtml: `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Project</th><th>Published figure</th><th>Source</th></tr></thead>
<tbody>
<tr><td>Wood deck addition (midrange)</td><td>About <strong>$18,263</strong></td><td><a href="https://www.costvsvalue.com/" rel="noopener noreferrer" target="_blank">Zonda / JLC Cost vs. Value 2025</a></td></tr>
<tr><td>Composite deck addition (midrange)</td><td>About <strong>$25,096</strong></td><td>Zonda / JLC Cost vs. Value 2025</td></tr>
<tr><td>Pressure-treated deck (installed)</td><td>About <strong>$8,000</strong> avg; typical <strong>$4,000–$12,000</strong></td><td><a href="https://www.angi.com/articles/pressure-treated-decking-cost.htm" rel="noopener noreferrer" target="_blank">Angi [2026]</a></td></tr>
<tr><td>Composite deck (installed)</td><td>About <strong>$8,500</strong> avg; typical <strong>$5,400–$11,500</strong></td><td>Angi composite / deck-build guides [2026]</td></tr>
</tbody></table></div>
<p class="hub-cite">Elevated decks, custom railings, and waterfront access routinely exceed national averages. Convert every bid to scope + material before comparing.</p>`,
    faqTitle: "Deck building near Traverse City",
    faqDesc: "Permits, frost depth, materials, and timing.",
    faqs: [
      {
        q: "Do I need a permit to build a deck in Grand Traverse County?",
        a: `Usually yes for decks attached to a dwelling, within 36 inches of it, more than 30 inches above grade, or larger than 200 square feet—confirm with your township or County. See the <a href="/blog/deck-builder-cost-permits-traverse-city">deck guide</a> for agency routing.`,
        aText:
          "Usually yes for decks attached to a dwelling, within 36 inches of it, more than 30 inches above grade, or larger than 200 square feet—confirm with your township or County.",
      },
      {
        q: "How deep do deck footings need to be?",
        a: `Michigan’s Residential Code amendment generally requires exterior footings to extend <strong>42 inches</strong> below actual grade, with building-official exceptions for documented conditions. Confirm before you dig.`,
        aText:
          "Michigan’s Residential Code amendment generally requires exterior footings to extend 42 inches below actual grade, with building-official exceptions for documented conditions. Confirm before you dig.",
      },
      {
        q: "How much does a deck cost near Traverse City?",
        a: `Use national bands: Cost vs. Value midrange wood ~<strong>$18,263</strong>, composite ~<strong>$25,096</strong>; Angi pressure-treated installs often average about <strong>$8,000</strong>. Get local bids for frost-depth footings and elevation.`,
        aText:
          "Use national bands: Cost vs. Value midrange wood ~$18,263, composite ~$25,096; Angi pressure-treated installs often average about $8,000. Get local bids for frost-depth footings and elevation.",
      },
      {
        q: "When should I book a deck builder?",
        a: `Late winter or early spring so design, land-use, and building permits clear before peak season. Frost and wet soils can delay early footing work.`,
        aText:
          "Late winter or early spring so design, land-use, and building permits clear before peak season. Frost and wet soils can delay early footing work.",
      },
    ],
    related: [
      { href: "/category/decks", label: "Decks category", count: String(decks.length) },
      { href: "/blog/deck-builder-cost-permits-traverse-city", label: "Deck cost & permits", count: "Guide" },
      { href: "/concrete-contractors-traverse-city", label: "Concrete hub", count: "Hub" },
      { href: "/category/landscaping-gardening-contractors", label: "Landscaping", count: "Category" },
    ],
    ctaTitle: "Compare Traverse City deck builders",
    ctaBody: "Open the Decks category or save outdoor trades in Plan My Build.",
  },
  {
    slug: "roofing-contractors-traverse-city",
    title: "Roofing Contractors in Traverse City | NW Michigan Hub",
    metaDesc:
      "Compare Traverse City roofing contractors with real directory listings, Grand Traverse County permit notes, and cited 2026 asphalt-shingle cost ranges.",
    h1: "Roofing Contractors in Traverse City",
    crumb: "Roofing Traverse City",
    tag: "Trade Hub",
    geo: "Traverse City, Michigan",
    about: "Roofing contractors in Traverse City, Michigan",
    heroDesc:
      "Roofers listed for Traverse City and Northwest Michigan—ice dams, lake-effect snow, and ventilation details that matter here.",
    primaryHref: "/category/roofing",
    primaryCta: `Browse ${roofing.length} Roofing Listings`,
    listName: "Roofing contractors in the Grand Traverse Builders directory",
    listDesc: "Directory listings categorized as Roofing. Not a ranking.",
    contractors: roofing,
    introHtml: `<p>Need <strong>Traverse City roofing contractors</strong>? This hub compares every Roofing listing in the directory. Northern Michigan roofs take lake-effect snow, ice dams, and freeze-thaw cycles—ask about ice &amp; water shield, attic ventilation, and tear-off vs overlay before you sign.</p>
<p>Pair exterior work with <a href="/category/siding-contractors">siding</a> and <a href="/category/gutters">gutters</a> when you are already opening the envelope.</p>`,
    tableTitle: "Roofing contractors in the directory",
    tableDesc: `${roofing.length} listings tagged Roofing.`,
    permitTitle: "Roofing permits in Grand Traverse County",
    permitDesc: "Confirm whether your reroof needs a building permit before tear-off.",
    permitHtml: `<div class="hub-callout"><p><strong>Building permits for roof work:</strong> Michigan’s general rule is that construction or alteration of a structure needs a building permit unless it qualifies as ordinary repairs. Grand Traverse County Construction Code administers building permits for most townships via <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">Construction Code</a> / <a href="https://www.gtcountymi.gov/2616/EPIC-GT-Self-Service-Portal" rel="noopener noreferrer" target="_blank">EPIC-GT</a>. Ask the County (or Garfield Township / City land-use, if applicable) whether your specific tear-off, sheathing repair, or structural change needs a permit—do not assume a cosmetic shingle swap is exempt.</p></div>
<ul class="source-list">
<li>When a building permit is required, the County publishes a minimum building permit fee of <strong>$165</strong> (one inspection) on its <a href="https://www.gtcountymi.gov/904/Fee-Schedule" rel="noopener noreferrer" target="_blank">fee schedule</a>.</li>
<li>Sources: <a href="https://www.gtcountymi.gov/898/Building-Permit-Process" rel="noopener noreferrer" target="_blank">Building Permit Process</a>, County fee schedule, <a href="/blog/building-permits-grand-traverse-county-guide">GTB permits guide</a>.</li>
</ul>`,
    priceTitle: "Typical roof replacement costs",
    priceDesc: "National 2026 Angi / Cost vs. Value figures for planning.",
    priceHtml: `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Project</th><th>Published figure</th><th>Source</th></tr></thead>
<tbody>
<tr><td>Roof replacement (all materials, Angi)</td><td>About <strong>$9,613</strong> average; most about <strong>$5,910–$13,392</strong></td><td><a href="https://www.angi.com/articles/how-much-does-roof-replacement-cost.htm" rel="noopener noreferrer" target="_blank">Angi, Roof Replacement Cost [2026]</a></td></tr>
<tr><td>Asphalt shingle roof (Angi customer average)</td><td>About <strong>$10,500</strong>; most about <strong>$7,500–$24,000</strong></td><td><a href="https://www.angi.com/articles/how-much-does-roof-replacement-cost.htm" rel="noopener noreferrer" target="_blank">Angi roof replacement / asphalt guidance [2026]</a></td></tr>
<tr><td>Architectural shingles (installed)</td><td>About <strong>$14,800</strong> average; most about <strong>$9,200–$22,500</strong></td><td><a href="https://www.angi.com/articles/architectural-shingles-cost.htm" rel="noopener noreferrer" target="_blank">Angi [2026]</a></td></tr>
<tr><td>Cost vs. Value midrange asphalt (30 squares)</td><td>About <strong>$31,871</strong> job cost (large specified national job)</td><td><a href="https://www.costvsvalue.com/" rel="noopener noreferrer" target="_blank">Zonda / JLC Cost vs. Value 2025</a></td></tr>
</tbody></table></div>
<p class="hub-cite">Convert bids to price per square (100 sq ft) and spell out tear-off, ice barrier, ventilation, and metal details. Steep pitches and dormers raise labor.</p>`,
    faqTitle: "Hiring roofers in Traverse City",
    faqDesc: "Snow load, permits, materials, and bid comparison.",
    faqs: [
      {
        q: "Do I need a permit to reroof in Grand Traverse County?",
        a: `Ask Construction Code for your address before tear-off. Structural sheathing repairs and many alterations need building permits; ordinary repairs may be treated differently. Put permit responsibility in the contract.`,
        aText:
          "Ask Construction Code for your address before tear-off. Structural sheathing repairs and many alterations need building permits; ordinary repairs may be treated differently. Put permit responsibility in the contract.",
      },
      {
        q: "What does an asphalt roof replacement typically cost?",
        a: `Angi’s 2026 roof-replacement guide averages about <strong>$9,613</strong> overall; asphalt-shingle customer averages are often cited near <strong>$10,500</strong>. Large Cost vs. Value midrange jobs are specified much higher—compare like-for-like scopes.`,
        aText:
          "Angi’s 2026 roof-replacement guide averages about $9,613 overall; asphalt-shingle customer averages are often cited near $10,500. Large Cost vs. Value midrange jobs are specified much higher—compare like-for-like scopes.",
      },
      {
        q: "When is the best time to reroof in Northern Michigan?",
        a: `Late spring through early fall for temperature-sensitive shingles and crew availability. Emergency leak repairs happen year-round—temporary protection first, then a planned reroof.`,
        aText:
          "Late spring through early fall for temperature-sensitive shingles and crew availability. Emergency leak repairs happen year-round—temporary protection first, then a planned reroof.",
      },
      {
        q: "How should I compare roofing quotes?",
        a: `Match tear-off layers, underlayment, ice &amp; water shield coverage, ventilation, flashing, warranty, and disposal. Directory listings are not rankings or star ratings.`,
        aText:
          "Match tear-off layers, underlayment, ice and water shield coverage, ventilation, flashing, warranty, and disposal. Directory listings are not rankings or star ratings.",
      },
    ],
    related: [
      { href: "/category/roofing", label: "Roofing category", count: String(roofing.length) },
      { href: "/category/siding-contractors", label: "Siding", count: "Category" },
      { href: "/category/gutters", label: "Gutters", count: "Category" },
      { href: "/deck-builders-traverse-city", label: "Deck builders hub", count: "Hub" },
    ],
    ctaTitle: "Compare Traverse City roofing contractors",
    ctaBody: "Open the Roofing category or save exterior trades in Plan My Build.",
  },
  {
    slug: "concrete-contractors-traverse-city",
    title: "Concrete Contractors in Traverse City | Foundations & Slabs",
    metaDesc:
      "Compare Traverse City concrete and foundation contractors from the directory. Frost-season notes, Grand Traverse County permit context, and cited foundation cost ranges.",
    h1: "Concrete Contractors in Traverse City",
    crumb: "Concrete Traverse City",
    tag: "Trade Hub",
    geo: "Traverse City, Michigan",
    about: "Concrete and foundation contractors in Traverse City, Michigan",
    heroDesc:
      "Foundation, poured-wall, and concrete-floor contractors listed for Traverse City and Northwest Michigan—timed around a short pour season.",
    primaryHref: "/category/concrete-foundations-poured-walls-precast",
    primaryCta: "Browse Concrete Foundations",
    listName: "Concrete contractors in the Grand Traverse Builders directory",
    listDesc: "Directory listings in concrete foundations and concrete floors categories. Not a ranking.",
    contractors: concrete,
    introHtml: `<p>Looking for <strong>Traverse City concrete contractors</strong>? This hub gathers directory firms tagged for foundations, poured walls, precast, or concrete floors (epoxy/polish). Frost depth, clay and sandy soils, and a short pour season make sequencing with excavators critical.</p>
<p>Coordinate early with <a href="/excavating-septic-benzie-kalkaska">excavating &amp; septic</a> trades and your builder. Closet companies that only list epoxy floors as a secondary tag are omitted from this comparison table.</p>`,
    tableTitle: "Concrete & foundation listings",
    tableDesc: `${concrete.length} directory businesses with concrete foundation or concrete-floor categories (closet-only epoxy tags excluded).`,
    permitTitle: "Foundation & concrete permits",
    permitDesc: "New foundations and poured walls ride on the building permit and inspections.",
    permitHtml: `<div class="hub-callout"><p><strong>Building permits:</strong> Footings, foundation walls, and slabs for new homes or additions are reviewed under the building permit through <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">Grand Traverse County Construction Code</a> for most townships (Garfield issues its own building permits; City projects need City land-use first). All County building permits require plan review—the County notes a <strong>$55</strong> plan-review fee paid before review on projects described in its <a href="https://www.gtcountymi.gov/898/Building-Permit-Process" rel="noopener noreferrer" target="_blank">Building Permit Process</a> page.</p></div>
<ul class="source-list">
<li>Minimum building permit fee: <strong>$165</strong> (one inspection) on the County <a href="https://www.gtcountymi.gov/904/Fee-Schedule" rel="noopener noreferrer" target="_blank">fee schedule</a>.</li>
<li>Exterior footing depth generally follows Michigan’s <strong>42-inch</strong> frost rule unless the building official documents an exception.</li>
</ul>`,
    priceTitle: "Typical foundation & slab costs",
    priceDesc: "National Angi 2026 planning bands—Northern Michigan basements often land higher.",
    priceHtml: `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Project</th><th>Published figure</th><th>Source</th></tr></thead>
<tbody>
<tr><td>New foundation (all types)</td><td>About <strong>$9,272</strong> average; most about <strong>$4,012–$14,749</strong></td><td><a href="https://www.angi.com/articles/how-much-does-concrete-foundation-cost.htm" rel="noopener noreferrer" target="_blank">Angi, Foundation Cost [2026]</a></td></tr>
<tr><td>Basement foundation</td><td>About <strong>$20–$37</strong> per sq ft</td><td>Angi foundation guide [2026]</td></tr>
<tr><td>Monolithic slab</td><td>About <strong>$5–$16</strong> per sq ft</td><td>Angi foundation guide [2026]</td></tr>
<tr><td>Concrete slab pour (general)</td><td>About <strong>$5,400</strong> average; most about <strong>$3,600–$7,200</strong></td><td><a href="https://www.angi.com/articles/concrete-slab-cost.htm" rel="noopener noreferrer" target="_blank">Angi, Concrete Slab Cost [2026]</a></td></tr>
</tbody></table></div>
<p class="hub-cite">Full basements, poor soils, and winter protection add cost in Grand Traverse County. Get unit prices for walls, footings, and damp-proofing separately.</p>`,
    faqTitle: "Concrete & foundations near Traverse City",
    faqDesc: "Season, frost depth, permits, and bids.",
    faqs: [
      {
        q: "When can concrete be poured in Northern Michigan?",
        a: `Warm months are preferred. Cold-weather concrete needs protection per ACI practice and manufacturer data sheets—do not force unprotected pours in a deep freeze.`,
        aText:
          "Warm months are preferred. Cold-weather concrete needs protection per ACI practice and manufacturer data sheets—do not force unprotected pours in a deep freeze.",
      },
      {
        q: "How deep are footings here?",
        a: `Michigan Residential Code practice generally requires exterior footings <strong>42 inches</strong> below grade unless the building official documents an exception. Confirm on your plans.`,
        aText:
          "Michigan Residential Code practice generally requires exterior footings 42 inches below grade unless the building official documents an exception. Confirm on your plans.",
      },
      {
        q: "What does a basement foundation typically cost?",
        a: `Angi’s 2026 foundation guide lists basements about <strong>$20–$37</strong> per square foot nationally. Local soils, wall height, and waterproofing change the number—use bids.`,
        aText:
          "Angi’s 2026 foundation guide lists basements about $20–$37 per square foot nationally. Local soils, wall height, and waterproofing change the number—use bids.",
      },
      {
        q: "How do I compare concrete contractors?",
        a: `Match wall height, reinforcement, damp-proofing, schedule, and who coordinates with excavating. The table shows directory data only—no fake ratings.`,
        aText:
          "Match wall height, reinforcement, damp-proofing, schedule, and who coordinates with excavating. The table shows directory data only—no fake ratings.",
      },
    ],
    related: [
      { href: "/category/concrete-foundations-poured-walls-precast", label: "Concrete foundations", count: "Category" },
      { href: "/category/excavating", label: "Excavating", count: "Category" },
      { href: "/excavating-septic-benzie-kalkaska", label: "Excavating & septic hub", count: "Hub" },
      { href: "/traverse-city-home-builders", label: "TC home builders", count: "Hub" },
    ],
    ctaTitle: "Compare Traverse City concrete contractors",
    ctaBody: "Open foundation listings or line up sitework trades in Plan My Build.",
  },
  {
    slug: "custom-home-builders-leelanau-county",
    title: "Custom Home Builders Serving Leelanau County | Directory Hub",
    metaDesc:
      "Custom home builders with Leelanau County listing addresses, plus how Leelanau Building Safety permits work. Differentiated from the Traverse City home builders hub.",
    h1: "Custom Home Builders Serving Leelanau County",
    crumb: "Leelanau Custom Home Builders",
    tag: "County Hub",
    geo: "Leelanau County, Michigan",
    about: "Custom home builders serving Leelanau County, Michigan",
    heroDesc:
      "A Leelanau-focused starting point for custom builders listed with peninsula addresses—paired with Leelanau County Building Safety permit notes.",
    primaryHref: "/category/building-contractors",
    primaryCta: "Browse All Building Contractors",
    listName: "Building contractors with Leelanau County listing addresses",
    listDesc:
      "Directory Building Contractors whose published addresses are in Leelanau communities. Not a claim they only work in-county, and not a ranking.",
    contractors: leelanauAll,
    introHtml: `<p>Searching for <strong>custom home builders in Leelanau County</strong>? This hub is distinct from our <a href="/traverse-city-home-builders">Traverse City home builders</a> page. Below are Building Contractors whose <em>directory addresses</em> sit in Leelanau communities such as Suttons Bay, Cedar, and Maple City. Many other Northwest Michigan builders also serve the peninsula—we do not invent service territories, so use the full <a href="/category/building-contractors">building contractors</a> category when you need a wider shortlist.</p>
<p>Verify Michigan residential builder licensing through <a href="https://www.michigan.gov/lara/bureau-list/bcc" rel="noopener noreferrer" target="_blank">LARA</a>, and read <a href="/blog/how-much-does-it-cost-to-build-a-home-in-northern-michigan">Northern Michigan build costs</a> before budgeting a peninsula lot.</p>`,
    tableTitle: "Builders with Leelanau listing addresses",
    tableDesc: `${leelanauAll.length} Building Contractors whose published addresses are in Leelanau communities (plus Leelanau-named firms). City = listing address only.`,
    permitTitle: "Building permits in Leelanau County",
    permitDesc: "Leelanau County Department of Building Safety administers construction codes for the county.",
    permitHtml: `<div class="hub-callout"><p><strong>Leelanau County Building Safety</strong> (8527 E. Government Center Drive, Suite 109, Suttons Bay; 231-256-9806) administers Michigan construction codes. Apply online via the county’s <a href="https://www.leelanau.gov/departments/building_safety/online_permits.php" rel="noopener noreferrer" target="_blank">online permits</a> portal, or use forms on the <a href="https://www.leelanau.gov/departments/building_safety/applications_forms_and_permits.php" rel="noopener noreferrer" target="_blank">applications page</a>. Department overview: <a href="https://www.leelanau.gov/departments/building_safety/index.php" rel="noopener noreferrer" target="_blank">Building Safety home</a>.</p></div>
<ul class="source-list">
<li>Residential building applications require supporting permits (ownership, address, soil erosion when applicable, health department water/sewer, township land-use, driveway, energy code docs, and plans). The county’s residential requirements sheet lists a <strong>$125</strong> base payment to enter the application for plan review, with the remaining balance due before permit issuance.</li>
<li>Separate electrical, mechanical, and plumbing applications are required. Inspections are scheduled by phone (not fully online as of the county’s published online-permits notes).</li>
<li>We are not republishing a full fee table beyond the documented <strong>$125</strong> plan-review base payment—confirm current fees with Building Safety.</li>
</ul>`,
    priceTitle: "Typical custom home costs in Northern Michigan",
    priceDesc: "Use GTB planning bands and national benchmarks—peninsula lots often add site costs.",
    priceHtml: `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Build tier</th><th>Published figure</th><th>Source</th></tr></thead>
<tbody>
<tr><td>Northern Michigan standard / mid finishes</td><td><strong>$250 – $325</strong> / sq ft planning band</td><td><a href="/blog/how-much-does-it-cost-to-build-a-home-in-northern-michigan">GTB 2027 cost guide</a></td></tr>
<tr><td>Northern Michigan custom / mid-range</td><td><strong>$325 – $425</strong> / sq ft planning band</td><td>GTB 2027 cost guide</td></tr>
<tr><td>Northern Michigan custom / lakefront+</td><td><strong>$250 – $550+</strong> overall planning span</td><td>GTB 2027 cost guide</td></tr>
<tr><td>East North Central custom median (Census SOC)</td><td><strong>$186</strong> / sq ft contract price (excl. lot)</td><td>NAHB / Census (cited in GTB guide)</td></tr>
</tbody></table></div>
<p class="hub-cite">Leelanau waterfront, steep sites, and private well/septic packages sit on top of structure costs. See also the <a href="/blog/well-and-septic-guide-grand-traverse-county">well &amp; septic guide</a> for regional utility planning bands.</p>`,
    faqTitle: "Building in Leelanau County",
    faqDesc: "Permits, costs, and how this hub differs from Traverse City.",
    faqs: [
      {
        q: "How is this different from the Traverse City home builders hub?",
        a: `The <a href="/traverse-city-home-builders">Traverse City hub</a> is the broad TC / Grand Traverse starting point. This page focuses on Leelanau permit context and builders whose listing addresses are on the peninsula.`,
        aText:
          "The Traverse City hub is the broad TC / Grand Traverse starting point. This page focuses on Leelanau permit context and builders whose listing addresses are on the peninsula.",
      },
      {
        q: "Who issues building permits in Leelanau County?",
        a: `Leelanau County Department of Building Safety in Suttons Bay. Start at the <a href="https://www.leelanau.gov/departments/building_safety/index.php" rel="noopener noreferrer" target="_blank">Building Safety</a> site and online permit portal.`,
        aText:
          "Leelanau County Department of Building Safety in Suttons Bay. Start at the Building Safety site and online permit portal.",
      },
      {
        q: "What does the $125 Building Safety payment cover?",
        a: `The county’s residential requirements sheet describes a <strong>$125</strong> base payment to enter the application for plan review, with remaining balance due before permit issuance. Confirm current amounts with the department.`,
        aText:
          "The county’s residential requirements sheet describes a $125 base payment to enter the application for plan review, with remaining balance due before permit issuance. Confirm current amounts with the department.",
      },
      {
        q: "Do only peninsula-address builders work in Leelanau?",
        a: `No. Many Traverse City–address builders serve Leelanau. We only show listing addresses we have—we do not invent service areas. Browse the full building contractors category for more options.`,
        aText:
          "No. Many Traverse City–address builders serve Leelanau. We only show listing addresses we have—we do not invent service areas. Browse the full building contractors category for more options.",
      },
    ],
    related: [
      { href: "/traverse-city-home-builders", label: "TC home builders hub", count: "Hub" },
      { href: "/category/building-contractors", label: "All building contractors", count: "112+" },
      { href: "/blog/how-much-does-it-cost-to-build-a-home-in-northern-michigan", label: "Build cost guide", count: "Guide" },
      { href: "/blog/choosing-a-home-builder-traverse-city-what-to-look-for", label: "Choosing a builder", count: "Guide" },
    ],
    ctaTitle: "Shortlist Leelanau-area custom builders",
    ctaBody: "Review peninsula-address listings, then expand into the full builders directory as needed.",
  },
  {
    slug: "excavating-septic-benzie-kalkaska",
    title: "Excavating & Septic for Benzie, Kalkaska & Rural NW Michigan",
    metaDesc:
      "Excavating, septic, sewer/water, and well contractors from the directory for Benzie, Kalkaska, and rural Northwest Michigan—with county permit notes and cited septic/well costs.",
    h1: "Excavating & Septic for Benzie, Kalkaska & Rural NW Michigan",
    crumb: "Excavating & Septic Hub",
    tag: "Regional Hub",
    geo: "Benzie County and Kalkaska County, Michigan",
    about: "Excavating and septic contractors serving Benzie, Kalkaska, and rural Northwest Michigan",
    heroDesc:
      "Sitework, septic, and well contractors listed in the directory—framed for Benzie, Kalkaska, and rural Grand Traverse lots, without inventing contractor locations.",
    primaryHref: "/category/excavating",
    primaryCta: `Browse ${byCats(businesses, [(c) => c === "Excavating"]).length} Excavating Listings`,
    listName: "Excavating, septic, sewer/water, and well contractors in the directory",
    listDesc:
      "Directory listings in excavating, septic pumping, sewer & water, and well drilling. Most listing addresses are Traverse City–area; treat as regional service discovery, not proof of a Benzie/Kalkaska office.",
    contractors: excavSeptic,
    introHtml: `<p>Building outside municipal sewer on a <strong>Benzie</strong>, <strong>Kalkaska</strong>, or rural Grand Traverse lot? This hub collects excavating, septic pumping, sewer &amp; water installation, and well drilling listings from the directory. Most published addresses are Traverse City–area—we show the listing city we have and do <em>not</em> invent branch offices in Benzie or Kalkaska.</p>
<p>Read the <a href="/blog/well-and-septic-guide-grand-traverse-county">well and septic guide</a> for health-department sequencing, then confirm the correct county building and environmental health offices for your parcel.</p>`,
    tableTitle: "Excavating, septic, sewer/water & well listings",
    tableDesc: `${excavSeptic.length} directory businesses across excavating, septic pumping, sewer & water, and well drilling.`,
    permitTitle: "Permits in Benzie & Kalkaska Counties",
    permitDesc: "Building departments and septic/well approvals differ by county—start with the official pages.",
    permitHtml: `<div class="hub-callout"><p><strong>Benzie County Building Safety &amp; Code Enforcement</strong> (448 Court Place, Suite 149, Beulah; 231-882-9673) issues building, electrical, mechanical, plumbing, and demolition permits and manages soil erosion. Overview: <a href="https://benzieco.gov/government/building_safety___code_enforcement/index.php" rel="noopener noreferrer" target="_blank">benzieco.gov Building Safety</a>. Published residential trade applications show inspection-based fees such as a single inspection at <strong>$88</strong> and new-residence plumbing/electrical packages at <strong>$352</strong> (three inspections) on current application PDFs—confirm the live 2026 fee schedule linked from the county page before budgeting.</p></div>
<div class="hub-callout"><p><strong>Kalkaska County Construction Codes</strong> (605 N. Birch Street, Kalkaska; 231-258-3365 ext. 1) requires plan review on all building permits (allow up to <strong>15 business days</strong>). Zoning, soil erosion, septic, and water well permits must be approved first. FAQ: <a href="https://www.kalkaskacounty.net/departments/construction_codes/faq_(frequently_asked_questions).php" rel="noopener noreferrer" target="_blank">Kalkaska Construction Codes FAQ</a>. Department hub: <a href="https://www.kalkaskacounty.net/departments/construction_codes/index.php" rel="noopener noreferrer" target="_blank">Construction Codes</a>.</p></div>
<ul class="source-list">
<li><strong>Kalkaska fee tables are not published on the website.</strong> The county FAQ states fees are calculated after plans are submitted—we will not invent numbers. Ask the office for a quote after review.</li>
<li>For Grand Traverse rural parcels, use <a href="https://www.gtcountymi.gov/879/Construction-Code" rel="noopener noreferrer" target="_blank">GT Construction Code</a> plus the health department path in our well/septic guide.</li>
</ul>`,
    priceTitle: "Typical excavating, well & septic costs",
    priceDesc: "Cited EGLE, Angi, and GTB planning bands—site soils dominate.",
    priceHtml: `<div class="hub-table-wrap"><table class="hub-table">
<thead><tr><th>Project</th><th>Published figure</th><th>Source</th></tr></thead>
<tbody>
<tr><td>Well + septic package (GTB local planning band)</td><td>Roughly <strong>$15,000–$30,000</strong> before unusual soils</td><td><a href="/blog/how-much-does-it-cost-to-build-a-home-in-northern-michigan">GTB build cost guide</a></td></tr>
<tr><td>Septic system replacement (EGLE statewide overview)</td><td>About <strong>$8,000–$30,000</strong></td><td>EGLE July 2025 program overview (cited in GTB well/septic guide)</td></tr>
<tr><td>Septic installation (Angi national)</td><td>About <strong>$8,016</strong> average; typical about <strong>$3,590–$12,463</strong></td><td>Angi (cited in <a href="/blog/well-and-septic-guide-grand-traverse-county">GTB well/septic guide</a>)</td></tr>
<tr><td>Well drilling (Angi national)</td><td>About <strong>$5,500</strong> average; most about <strong>$3,000–$9,000</strong></td><td>Angi (cited in GTB well/septic guide)</td></tr>
<tr><td>GTCHD site evaluation (2026)</td><td><strong>$330</strong> (up to three hand-auger holes)</td><td>Grand Traverse County Environmental Health fee schedule (GTB guide)</td></tr>
</tbody></table></div>
<p class="hub-cite">Benzie and Kalkaska environmental health fees differ from Grand Traverse—confirm with the health department that covers your township before you excavate test pits.</p>`,
    faqTitle: "Sitework on rural NW Michigan lots",
    faqDesc: "Sequencing, county offices, and honest listing geography.",
    faqs: [
      {
        q: "Are these contractors based in Benzie or Kalkaska?",
        a: `Most listing addresses in our directory are Traverse City–area. The table shows the city from each listing address only. Ask each firm whether they currently serve your township—do not assume from this page alone.`,
        aText:
          "Most listing addresses in our directory are Traverse City–area. The table shows the city from each listing address only. Ask each firm whether they currently serve your township—do not assume from this page alone.",
      },
      {
        q: "What order should well, septic, and building permits follow?",
        a: `Typically zoning and environmental health (well/septic) approvals precede or accompany the building permit. Kalkaska’s FAQ states zoning, soil erosion, septic, and well permits must be approved before the building permit is issued.`,
        aText:
          "Typically zoning and environmental health (well/septic) approvals precede or accompany the building permit. Kalkaska’s FAQ states zoning, soil erosion, septic, and well permits must be approved before the building permit is issued.",
      },
      {
        q: "Why don’t you list Kalkaska building permit fees?",
        a: `Kalkaska County’s published FAQ says fee information is not on the website and fees are calculated after plan review. We link the official page instead of inventing a schedule.`,
        aText:
          "Kalkaska County’s published FAQ says fee information is not on the website and fees are calculated after plan review. We link the official page instead of inventing a schedule.",
      },
      {
        q: "How much should I budget for well and septic?",
        a: `Our build-cost guide uses roughly <strong>$15,000–$30,000</strong> for a typical package before unusual soils. EGLE and Angi ranges in the well/septic guide show why site evaluation matters.`,
        aText:
          "Our build-cost guide uses roughly $15,000–$30,000 for a typical package before unusual soils. EGLE and Angi ranges in the well/septic guide show why site evaluation matters.",
      },
    ],
    related: [
      { href: "/category/excavating", label: "Excavating", count: "Category" },
      { href: "/category/septic-pumping", label: "Septic pumping", count: "Category" },
      { href: "/category/well-drilling", label: "Well drilling", count: "Category" },
      { href: "/blog/well-and-septic-guide-grand-traverse-county", label: "Well & septic guide", count: "Guide" },
      { href: "/concrete-contractors-traverse-city", label: "Concrete hub", count: "Hub" },
    ],
    ctaTitle: "Line up excavating and septic trades",
    ctaBody: "Browse excavating listings, confirm county offices for your parcel, then organize the team in Plan My Build.",
  },
];

for (const hub of hubs) {
  const html = renderHub(hub);
  const out = join(ROOT, `${hub.slug}.html`);
  writeFileSync(out, html);
  console.log("wrote", hub.slug, "contractors=", hub.contractors.length, "bytes=", html.length);
}

console.log("done", hubs.length, "hubs");
