const ALLOWED_REPORT_DOC_TYPES = new Set([
  "policy paper",
  "report",
  "special report",
  "government response",
]);

const BLOCKED_REPORT_DOC_TYPES = new Set([
  "correspondence",
  "formal minutes",
  "minutes and decisions",
  "scrutiny evidence",
  "agendas and papers",
  "oral evidence",
  "written evidence",
  "transcript",
]);

// Generic procedural/session phrases that should NEVER count on their own as an energy/beat match
const GENERIC_NON_BEAT_KEYWORDS = new Set([
  "oral evidence",
  "evidence session",
  "committee session",
  "private discussion",
  "private meeting",
  "energy",
]);

// Specific energy, North Sea, grid, wind, hydrogen/CCUS, nuclear, and GB Energy terms
const CORE_ENERGY_KEYWORDS = [
  "gb energy",
  "great british energy",
  "grid",
  "wind",
  "offshore",
  "hydrogen",
  "carbon",
  "ccs",
  "ccus",
  "net zero",
  "decarbonisation",
  "decarbonization",
  "north sea",
  "ukcs",
  "oil",
  "gas",
  "nuclear",
  "interconnector",
  "interconnectors",
  "ofgem",
  "neso",
  "nsta",
  "desnz",
  "grangemouth",
  "project willow",
  "celtic sea",
  "scotwind",
  "cfd",
  "floating wind",
  "decommissioning",
  "licensing",
  "transmission",
  "acorn",
  "epl",
  "energy profits levy",
  "smr",
  "sizewell",
  "battery",
  "storage",
  "electricity",
  "renewable",
  "renewables",
  "clean power",
  "energy independence",
];

// Primary UK Parliament committees (must still match a substantive energy/beat keyword)
const PRIMARY_ENERGY_COMMITTEES = [
  "energy security and net zero",
  "environmental audit",
  "industry and regulators",
  "environment and climate change",
];

// Secondary committees where items are only kept if they explicitly match substantive energy terms
const SECONDARY_ENERGY_COMMITTEES = [
  "scottish affairs",
  "welsh affairs",
  "science, innovation and technology",
  "transport",
  "treasury",
  "business and trade",
];

// Explicit non-energy / off-beat / historical-spillover topics crossed off in review
const EXCLUDED_TOPIC_PATTERNS = [
  "primodos",
  "protocol/windsor framework",
  "windsor framework",
  "northern ireland protocol",
  "trade in a turbulent world",
  "trade instruments",
  "financial conduct authority",
  "gulf of mexico",
  "deepwater drilling",
  "low-energy computing",
  "low energy computing",
  "health and social care",
  "policing",
  "chief constable",
  "constable",
  "police",
];

// ScotParl procedural / evidence-stage suffixes to filter out
const SCOT_PARL_EXCLUDED_SUFFIXES = [
  "approach",
  "review of evidence",
  "evidence",
];

// Noise / non-energy items that should be excluded unless energy-specific
const EXCLUDED_NOISE_PATTERNS = [
  "correspondence",
  "letter from",
  "letter to",
  "formal minutes",
  "minutes and decisions",
  "scrutiny evidence",
  "agendas and papers",
  "oral evidence transcript",
  "written evidence",
  "press release",
  "news story",
  "open consultation",
  "closed consultation",
  "freedom of information",
  "official statistics",
  "national statistics",
  "guidance:",
  "notice:",
  "public notice",
  "public notices",
];

// Pinned & discoverable GOV.UK OPRED publication slugs for EIA notices, decommissioning, and CCS filings
const PINNED_OPRED_SLUGS = [
  "government/publications/cambo-field-development",
];

const OPRED_INCLUDE_PATTERNS = [
  "field development",
  "decommissioning",
  "environmental statement",
  "regulation 12",
  "further information",
  "carbon storage",
  "ccs",
  "ccus",
  "pipeline",
  "habitat",
  "offshore",
  "oil and gas",
];

const OPRED_EXCLUDE_PATTERNS = [
  "[withdrawn]",
  "public notice",
  "public notices",
  "withdrawn",
  "privacy notice",
  "inbox hours",
  "contact details",
  "annual report",
  "form",
  "guidance on completing",
];

function extractPdfAttachmentsFromContentApi(contentJson) {
  const attachments = [];
  const seen = new Set();

  const walk = (node) => {
    if (!node) return;
    if (typeof node === "string") {
      if (
        node.includes("assets.publishing.service.gov.uk") &&
        node.toLowerCase().includes(".pdf")
      ) {
        const cleanUrl = node.trim();
        if (!seen.has(cleanUrl)) {
          seen.add(cleanUrl);
          attachments.push({ url: cleanUrl, title: "" });
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const entry of node) walk(entry);
      return;
    }
    if (typeof node === "object") {
      const candidateUrl =
        typeof node.url === "string"
          ? node.url
          : typeof node.href === "string"
            ? node.href
            : "";
      if (
        candidateUrl &&
        candidateUrl.includes("assets.publishing.service.gov.uk") &&
        candidateUrl.toLowerCase().includes(".pdf")
      ) {
        const cleanUrl = candidateUrl.trim();
        if (!seen.has(cleanUrl)) {
          seen.add(cleanUrl);
          attachments.push({
            url: cleanUrl,
            title: decodeHtmlText(node.title || node.label || ""),
          });
        }
      }
      for (const val of Object.values(node)) {
        walk(val);
      }
    }
  };

  walk(contentJson?.details);
  return attachments;
}

function isRelevantOpredPublication(title, description) {
  const hay = `${title || ""} ${description || ""}`.toLowerCase();
  if (OPRED_EXCLUDE_PATTERNS.some((p) => hay.includes(p))) return false;
  if (isExcludedTopic(hay)) return false;
  return OPRED_INCLUDE_PATTERNS.some((p) => hay.includes(p));
}

async function fetchOpredFilingsForReports({
  backfillMode = false,
  fromDate = DEFAULT_BACKFILL_FROM_DATE,
} = {}) {
  const items = [];
  const slugMeta = new Map();
  const minDate = backfillMode ? fromDate : null;

  for (const slug of PINNED_OPRED_SLUGS) {
    slugMeta.set(slug, {
      slug,
      title: "Cambo Field Development",
      description: "OPRED offshore EIA / consent publication",
      publicTimestamp: new Date().toISOString().slice(0, 10),
      pinned: true,
    });
  }

  // 1. Discover recent OPRED publications via GOV.UK Search API
  try {
    const searchUrl =
      "https://www.gov.uk/api/search.json?filter_organisations=offshore-petroleum-regulator-for-environment-and-decommissioning&order=-public_timestamp&count=30&fields=title,link,description,public_timestamp";
    const sRes = await fetch(searchUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v24] opred search status=${sRes.status} ok=${sRes.ok}`);

    if (sRes.ok) {
      const sData = await sRes.json();
      const results = Array.isArray(sData?.results) ? sData.results : [];
      console.log(`[syncer-v24] opred search rawResults=${results.length}`);
      for (const r of results) {
        const rawLink = String(r?.link || "").replace(/^\/+/, "");
        if (!rawLink.startsWith("government/publications/")) continue;
        const title = decodeHtmlText(r?.title || "");
        const description = decodeHtmlText(r?.description || "");
        if (!isRelevantOpredPublication(title, description)) continue;
        if (!slugMeta.has(rawLink)) {
          slugMeta.set(rawLink, {
            slug: rawLink,
            title: title || rawLink,
            description,
            publicTimestamp: String(r?.public_timestamp || "").slice(0, 10),
            pinned: false,
          });
        }
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v24] opred search error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 2. Fallback discovery via OPRED GOV.UK Atom feed
  try {
    const opredAtomUrl =
      "https://www.gov.uk/government/organisations/offshore-petroleum-regulator-for-environment-and-decommissioning.atom";
    const aRes = await fetch(opredAtomUrl, {
      headers: {
        Accept: "application/atom+xml, application/xml, text/xml, */*",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v24] opred atom status=${aRes.status} ok=${aRes.ok}`);
    if (aRes.ok) {
      const xml = await aRes.text();
      const entries = Array.from(xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)).slice(0, 30);
      for (const entryMatch of entries) {
        const block = entryMatch[1] || "";
        const title = decodeHtmlText(block.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
        const summary = decodeHtmlText(
          block.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ||
            block.match(/<content>([\s\S]*?)<\/content>/)?.[1]
        );
        const link = decodeHtmlText(
          block.match(/<link[^>]*href=["']([^"']+)["']/)?.[1]
        );
        const updatedRaw = decodeHtmlText(
          block.match(/<updated>([\s\S]*?)<\/updated>/)?.[1]
        );
        const slugMatch = link.match(/gov\.uk\/(government\/publications\/[^?#]+)/i);
        if (!slugMatch) continue;
        const slug = slugMatch[1].replace(/\/+$/, "");
        if (!isRelevantOpredPublication(title, summary)) continue;
        if (!slugMeta.has(slug)) {
          slugMeta.set(slug, {
            slug,
            title: title || slug,
            description: summary,
            publicTimestamp: String(updatedRaw || "").slice(0, 10),
            pinned: false,
          });
        }
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v24] opred atom error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 3. Resolve PDF attachments via GOV.UK Content API
  for (const [slug, meta] of Array.from(slugMeta.entries()).slice(0, 15)) {
    try {
      const contentUrl = `https://www.gov.uk/api/content/${slug}`;
      const cRes = await fetch(contentUrl, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
        },
      });
      console.log(
        `[syncer-v24] opred content slug=${slug} status=${cRes.status} ok=${cRes.ok}`
      );
      if (!cRes.ok) continue;

      const cJson = await cRes.json();
      const pageTitle = decodeHtmlText(cJson?.title || meta.title);
      const pageUrl = `https://www.gov.uk/${slug}`;
      const updatedIso = String(
        cJson?.public_updated_at || meta.publicTimestamp || new Date().toISOString()
      ).slice(0, 10);

      if (minDate && !meta.pinned && updatedIso < minDate) continue;

      const attachments = extractPdfAttachmentsFromContentApi(cJson);
      console.log(
        `[syncer-v24] opred slug=${slug} pdfCount=${attachments.length} updated=${updatedIso}`
      );

      // Prioritize newest/most recent PDFs alongside primary attachments
      const chosenAttachments =
        attachments.length > 6
          ? [...attachments.slice(0, 2), ...attachments.slice(-4)]
          : attachments;

      for (let idx = 0; idx < chosenAttachments.length; idx++) {
        const att = chosenAttachments[idx];
        const fileName = decodeURIComponent(
          att.url.split("/").pop() || "OPRED Filing PDF"
        ).replace(/_/g, " ");
        const docLabel = att.title || fileName;
        const combined = `${pageTitle} ${docLabel} ${meta.description}`;
        if (isExcludedTopic(combined) || /\bpublic\s+notices?\b/i.test(combined)) continue;

        const matchedKeywords = getMatchedKeywords(combined);
        const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
        const beatCategory = classifyBeatCategory(combined) || "Oil & Gas";

        items.push({
          id: `opred-${slug.replace(/[^a-z0-9]+/gi, "-")}-${idx}`,
          title: `OPRED: ${pageTitle} — ${docLabel}`,
          source: "OPRED (GOV.UK)",
          region: "UK",
          parliament: "UK_PARL",
          category: beatCategory,
          publishedIso: updatedIso,
          summary: `Regulatory filing PDF attached to ${pageUrl}${
            meta.description ? ` — ${meta.description}` : ""
          }.`,
          url: att.url,
          docType: "EIA Notice",
          committeeOrBody: "OPRED",
          isCorrespondence: 0,
          isExcludedNoise: 0,
          matchedKeywords: substantiveKeywords.join(", "),
        });
      }
    } catch (err) {
      console.error(
        `[syncer-v24] opred content error slug=${slug} err=${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  return items;
}

const SCOT_PARL_PAGES = [
  {
    url: "https://www.parliament.scot/chamber-and-committees/whats-on-and-watch-live/whats-on",
    label: "Scottish Parliament What's On",
    defaultCategory: "Policy & Regulation",
  },
  {
    url: "https://www.parliament.scot/chamber-and-committees/committees/current-and-previous-committees/session-7/economy-tourism-and-energy-committee/meetings",
    label: "ScotParl Economy, Tourism and Energy Committee",
    defaultCategory: "Policy & Regulation",
  },
];

function decodeHtmlText(raw) {
  return (raw || "")
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&#8217;|&#8216;|&#x2019;|&#x2018;/g, "'")
    .replace(/&#8220;|&#8221;|&#x201c;|&#x201d;|&#x201C;|&#x201D;/g, '"')
    .replace(/&#8211;|&#8213;|&#x2014;|&ndash;|&mdash;/g, "—")
    .replace(/&#038;|&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCommitteeNames(item) {
  if (Array.isArray(item?.committees) && item.committees.length > 0) {
    return item.committees
      .map((c) => c?.name)
      .filter(Boolean)
      .join(", ");
  }
  if (item?.committee?.name) return item.committee.name;
  return "";
}

function collectEventRichText(ev, commName) {
  const parts = [commName || ""];
  if (ev?.title) parts.push(String(ev.title));
  if (ev?.name) parts.push(String(ev.name));
  if (ev?.description) parts.push(String(ev.description));
  if (ev?.summary) parts.push(String(ev.summary));

  if (typeof ev?.location === "string") {
    parts.push(ev.location);
  } else if (ev?.location?.name) {
    parts.push(String(ev.location.name));
  }

  if (Array.isArray(ev?.activities)) {
    for (const a of ev.activities) {
      if (a?.title) parts.push(String(a.title));
      if (a?.name) parts.push(String(a.name));
      if (a?.description) parts.push(String(a.description));
      if (Array.isArray(a?.committeeBusinesses)) {
        for (const b of a.committeeBusinesses) {
          if (b?.title) parts.push(String(b.title));
          if (b?.name) parts.push(String(b.name));
        }
      }
    }
  }

  if (Array.isArray(ev?.committeeBusinesses)) {
    for (const b of ev.committeeBusinesses) {
      if (b?.title) parts.push(String(b.title));
      if (b?.name) parts.push(String(b.name));
    }
  }

  if (Array.isArray(ev?.witnesses)) {
    for (const w of ev.witnesses) {
      if (w?.name) parts.push(String(w.name));
      if (w?.organisation) parts.push(String(w.organisation));
    }
  }

  return decodeHtmlText(parts.join(" "));
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesKeywordBoundary(hay, kw) {
  const k = String(kw || "").toLowerCase().trim();
  if (!k) return false;
  if (k.length <= 4 && /^[a-z0-9]+$/.test(k)) {
    return new RegExp(`\\b${escapeRegex(k)}\\b`, "i").test(hay);
  }
  if (k === "wind") {
    return /\bwind(?:s|farm|farms|turbine|turbines|power)?\b/i.test(hay);
  }
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegex(k)}(?:$|[^a-z0-9])`, "i").test(hay);
}

function getMatchedKeywords(text) {
  const hay = (text || "").toLowerCase();
  const matched = [];
  for (const kw of CORE_ENERGY_KEYWORDS) {
    if (matchesKeywordBoundary(hay, kw)) {
      matched.push(kw);
    }
  }
  return matched;
}

function getSubstantiveKeywords(matchedKeywords) {
  return (matchedKeywords || []).filter((kw) => !GENERIC_NON_BEAT_KEYWORDS.has(kw));
}

function hasPrimaryCommittee(committeeName) {
  const c = (committeeName || "").toLowerCase();
  return PRIMARY_ENERGY_COMMITTEES.some((pc) => c.includes(pc));
}

function hasSecondaryCommittee(committeeName) {
  const c = (committeeName || "").toLowerCase();
  return SECONDARY_ENERGY_COMMITTEES.some((sc) => c.includes(sc));
}

function isExcludedTopic(text) {
  const hay = (text || "").toLowerCase();
  return EXCLUDED_TOPIC_PATTERNS.some((pat) => hay.includes(pat));
}

function isExcludedScotParlItem(cleanText) {
  const hay = (cleanText || "").toLowerCase().trim();
  if (isExcludedTopic(hay)) return true;

  // Filter out trailing/dash-separated procedural stages like "— approach", "— evidence", "— review of evidence"
  const tailMatch = hay.match(/(?:—|-|–|:)\s*([a-z\s]+?)\s*$/);
  if (tailMatch) {
    const tail = tailMatch[1].trim();
    if (SCOT_PARL_EXCLUDED_SUFFIXES.includes(tail)) {
      return true;
    }
  }

  return false;
}

function isFmqOrPmq(text) {
  const hay = (text || "").toLowerCase();
  return (
    hay.includes("first minister's questions") ||
    hay.includes("first ministers questions") ||
    hay.includes("prime minister's questions") ||
    hay.includes("prime ministers questions") ||
    /\bfmq\b/i.test(hay) ||
    /\bpmq\b/i.test(hay)
  );
}

function detectCorrespondenceFlag(title, summary, docType, link) {
  const t = (title || "").toLowerCase().trim();
  const s = (summary || "").toLowerCase().trim();
  const dt = (docType || "").toLowerCase().trim();
  const l = (link || "").toLowerCase().trim();
  const combined = `${t} ${s} ${dt} ${l}`;

  return (
    dt.includes("correspondence") ||
    dt.includes("letter") ||
    t.startsWith("correspondence") ||
    t.includes(": correspondence") ||
    t.includes(": letter from") ||
    t.includes(": letter to") ||
    t.startsWith("letter from") ||
    t.startsWith("letter to") ||
    s.startsWith("correspondence") ||
    s.startsWith("letter from") ||
    s.startsWith("letter to") ||
    combined.includes("correspondence from") ||
    combined.includes("correspondence to") ||
    combined.includes("correspondence with")
  );
}

function detectExcludedNoiseFlag(title, summary, docType, link) {
  if (detectCorrespondenceFlag(title, summary, docType, link)) {
    return true;
  }
  const t = (title || "").toLowerCase().trim();
  const s = (summary || "").toLowerCase().trim();
  const dt = (docType || "").toLowerCase().trim();
  const l = (link || "").toLowerCase().trim();
  const combined = `${t} ${s} ${dt} ${l}`;

  if (BLOCKED_REPORT_DOC_TYPES.has(dt)) return true;
  if (
    dt.includes("minutes") ||
    dt.includes("evidence") ||
    dt.includes("agenda") ||
    dt.includes("transcript")
  ) {
    return true;
  }

  return EXCLUDED_NOISE_PATTERNS.some((p) => combined.includes(p));
}

function classifyBeatCategory(text) {
  const hay = (text || "").toLowerCase();
  if (isExcludedTopic(hay)) return null;

  if (hay.includes("nuclear") || hay.includes("smr") || hay.includes("sizewell")) {
    return "Nuclear";
  }
  if (
    hay.includes("wind") ||
    hay.includes("offshore") ||
    hay.includes("scotwind") ||
    hay.includes("celtic sea") ||
    hay.includes("cfd") ||
    hay.includes("floating wind") ||
    hay.includes("renewable") ||
    hay.includes("renewables")
  ) {
    return "Offshore Wind & Renewables";
  }
  if (
    hay.includes("hydrogen") ||
    hay.includes("ccs") ||
    hay.includes("ccus") ||
    hay.includes("acorn") ||
    hay.includes("grangemouth") ||
    hay.includes("project willow")
  ) {
    return "Hydrogen & CCUS";
  }
  if (
    hay.includes("north sea") ||
    hay.includes("ukcs") ||
    hay.includes("oil") ||
    hay.includes("gas") ||
    hay.includes("decommissioning") ||
    hay.includes("licensing") ||
    hay.includes("nsta") ||
    hay.includes("epl") ||
    hay.includes("energy profits levy")
  ) {
    return "Oil & Gas";
  }
  if (
    hay.includes("grid") ||
    hay.includes("neso") ||
    hay.includes("ofgem") ||
    hay.includes("transmission") ||
    hay.includes("interconnector") ||
    hay.includes("interconnectors") ||
    hay.includes("battery") ||
    hay.includes("storage") ||
    hay.includes("electricity")
  ) {
    return "Grid & Power";
  }
  if (
    hay.includes("gb energy") ||
    hay.includes("great british energy") ||
    hay.includes("desnz") ||
    hay.includes("net zero") ||
    hay.includes("decarbonisation") ||
    hay.includes("decarbonization") ||
    hay.includes("clean power") ||
    hay.includes("energy independence") ||
    isFmqOrPmq(hay)
  ) {
    return "Policy & Regulation";
  }
  return null;
}

function evaluateStrictRelevance(committeeName, combinedText, matchedKeywords) {
  const hay = `${committeeName || ""} ${combinedText || ""}`.toLowerCase();
  if (isExcludedTopic(hay)) {
    return { isRelevant: false, reason: "excluded-topic", beatCategory: null };
  }

  // Always allow FMQ and PMQ sessions
  if (isFmqOrPmq(hay)) {
    return {
      isRelevant: true,
      reason: "fmq-pmq-always-included",
      beatCategory: classifyBeatCategory(combinedText) || "Policy & Regulation",
    };
  }

  if (EXCLUDED_NOISE_PATTERNS.some((p) => hay.includes(p))) {
    if (!hay.includes("policy paper")) {
      return { isRelevant: false, reason: "excluded-noise", beatCategory: null };
    }
  }

  const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
  const beatCategory = classifyBeatCategory(combinedText);

  if (substantiveKeywords.length === 0 || !beatCategory) {
    return {
      isRelevant: false,
      reason: "no-substantive-keyword-or-beat",
      beatCategory: null,
    };
  }

  if (hasPrimaryCommittee(committeeName)) {
    return {
      isRelevant: true,
      reason: "primary-committee+substantive-match",
      beatCategory,
    };
  }

  if (hasSecondaryCommittee(committeeName)) {
    return {
      isRelevant: true,
      reason: "secondary-committee+substantive-match",
      beatCategory,
    };
  }

  return {
    isRelevant: true,
    reason: "substantive-keyword-match",
    beatCategory,
  };
}

function inferEventType(ev, activitySummary, businessSummary) {
  const hay = `${ev?.title || ""} ${activitySummary || ""} ${businessSummary || ""}`.toLowerCase();
  if (isFmqOrPmq(hay)) {
    return hay.includes("prime minister") || /\bpmq\b/i.test(hay) ? "PMQ" : "FMQ";
  }
  if (hay.includes("oral evidence")) return "Oral evidence";
  if (hay.includes("formal meeting")) return "Formal meeting";
  if (hay.includes("inquiry") || businessSummary) return "Committee inquiry";
  if (activitySummary) return activitySummary.slice(0, 80);
  return "Committee session";
}

function isAllowedReportDocType(docType, title, summary, link) {
  if (isExcludedTopic(`${title || ""} ${summary || ""}`)) {
    return false;
  }
  if (detectExcludedNoiseFlag(title, summary, docType, link)) {
    return false;
  }

  const dt = (docType || "").toLowerCase().trim();
  const hay = `${title || ""} ${summary || ""} ${dt}`.toLowerCase();

  if (ALLOWED_REPORT_DOC_TYPES.has(dt)) return true;

  return (
    dt.includes("report") ||
    dt.includes("response") ||
    dt.includes("policy paper") ||
    hay.includes("policy paper") ||
    hay.includes("white paper") ||
    hay.includes("strategy") ||
    hay.includes("action plan") ||
    hay.includes("roadmap")
  );
}

function normalizeTopicKey(text) {
  return (text || "")
    .toLowerCase()
    .replace(/\((?:no\.?\s*\d+|amendment|scotland|order|bill|regulations)\)/gi, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractScotParlEnergyItems(html, pageCfg, fallbackDateIso) {
  const items = [];
  const seenExact = new Set();
  const seenNormalized = new Set();

  const candidates = [
    ...Array.from(html.matchAll(/<h[234][^>]*>([\s\S]*?)<\/h[234]>/gi)),
    ...Array.from(html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)),
  ];

  for (const m of candidates) {
    if (items.length >= 25) break;
    const clean = decodeHtmlText(m[1] || "");
    if (!clean || clean.length < 8 || clean.length > 220) continue;
    if (/cookie|privacy|javascript|skip to|menu|search/i.test(clean)) continue;
    if (isExcludedScotParlItem(clean)) continue;

    const matchedKeywords = getMatchedKeywords(clean);
    const rel = evaluateStrictRelevance(pageCfg.label, clean, matchedKeywords);
    if (!rel.isRelevant || !rel.beatCategory) continue;

    const exactKey = `${fallbackDateIso}::${clean.toLowerCase()}`;
    const normTopic = normalizeTopicKey(clean);
    const normKey = `${fallbackDateIso}::${normTopic}`;
    if (seenExact.has(exactKey) || (normTopic && seenNormalized.has(normKey))) {
      continue;
    }
    seenExact.add(exactKey);
    if (normTopic) seenNormalized.add(normKey);

    const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
    const kwList = isFmqOrPmq(clean)
      ? [...substantiveKeywords, "FMQ/PMQ"]
      : substantiveKeywords;
    const slug = (normTopic || clean.toLowerCase())
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);

    items.push({
      id: `scot-${fallbackDateIso}-${slug || items.length}`,
      title: `${pageCfg.label}: ${clean}`,
      source: "Scottish Parliament",
      region: "Scotland",
      parliament: "SCOT_PARL",
      category: rel.beatCategory,
      dateIso: fallbackDateIso,
      timeLabel: "09:30 GMT",
      summary: `${clean} (${pageCfg.label})`,
      url: pageCfg.url,
      liveStreamUrl: "https://www.scottishparliament.tv/",
      committeeOrBody: pageCfg.label,
      location: "Edinburgh, Scottish Parliament",
      eventType: isFmqOrPmq(clean) ? "FMQ" : "ScotParl schedule item",
      isRelevant: 1,
      matchedKeywords: kwList.join(", "),
    });
  }

  return items;
}

// Ensure FMQ (weekly on Thursdays in Scottish Parliament) and PMQ (weekly on Wednesdays in UK Parliament)
// are always present in radarItems even if not currently listed on the scraped/API page.
function ensureStandingFmqAndPmq(radarItems, todayIso) {
  const baseDate = new Date(`${todayIso}T00:00:00Z`);
  const safeBase = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;

  // Next or current Thursday (UTC day 4) for FMQ
  const fmqDate = new Date(safeBase);
  const diffToThu = (4 - fmqDate.getUTCDay() + 7) % 7;
  fmqDate.setUTCDate(fmqDate.getUTCDate() + diffToThu);
  const fmqIso = fmqDate.toISOString().slice(0, 10);

  // Next or current Wednesday (UTC day 3) for PMQ
  const pmqDate = new Date(safeBase);
  const diffToWed = (3 - pmqDate.getUTCDay() + 7) % 7;
  pmqDate.setUTCDate(pmqDate.getUTCDate() + diffToWed);
  const pmqIso = pmqDate.toISOString().slice(0, 10);

  const hasFmq = radarItems.some(
    (item) => item.parliament === "SCOT_PARL" && isFmqOrPmq(item.title)
  );
  const hasPmq = radarItems.some(
    (item) => item.parliament === "UK_PARL" && isFmqOrPmq(item.title)
  );

  const additions = [];

  if (!hasFmq) {
    additions.push({
      id: `scot-fmq-${fmqIso}`,
      title: "Scottish Parliament Chamber — First Minister's Questions (FMQ)",
      source: "Scottish Parliament",
      region: "Scotland",
      parliament: "SCOT_PARL",
      category: "Policy & Regulation",
      dateIso: fmqIso,
      timeLabel: "12:00 GMT",
      summary: "Weekly First Minister's Questions in the Scottish Parliament chamber.",
      url: "https://www.parliament.scot/chamber-and-committees/whats-on-and-watch-live/whats-on",
      liveStreamUrl: "https://www.scottishparliament.tv/",
      committeeOrBody: "Scottish Parliament Chamber",
      location: "Edinburgh, Scottish Parliament",
      eventType: "FMQ",
      isRelevant: 1,
      matchedKeywords: "FMQ",
    });
  }

  if (!hasPmq) {
    additions.push({
      id: `uk-pmq-${pmqIso}`,
      title: "UK Parliament Chamber — Prime Minister's Questions (PMQ)",
      source: "UK Parliament",
      region: "UK",
      parliament: "UK_PARL",
      category: "Policy & Regulation",
      dateIso: pmqIso,
      timeLabel: "12:00 GMT",
      summary: "Weekly Prime Minister's Questions in the House of Commons.",
      url: "https://www.parliament.uk/business/news/",
      liveStreamUrl: "https://www.parliamentlive.tv/Commons",
      committeeOrBody: "House of Commons Chamber",
      location: "Palace of Westminster, London",
      eventType: "PMQ",
      isRelevant: 1,
      matchedKeywords: "PMQ",
    });
  }

  return [...radarItems, ...additions];
}

const DEFAULT_BACKFILL_FROM_DATE = "2026-12-01";

function normalizeIsoDateParam(val, fallback) {
  if (!val) return fallback;
  const trimmed = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return fallback;
}

async function fetchRefinedFeeds({
  includeScotParl = false,
  fromDateOverride = null,
  backfillMode = false,
} = {}) {
  let radarItems = [];
  const reportItems = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  // 1. UK Parliament Committee Events (supports backfill from Dec 1 or default 14-day lookback)
  const defaultFromDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const fromDate = normalizeIsoDateParam(
    fromDateOverride,
    backfillMode ? DEFAULT_BACKFILL_FROM_DATE : defaultFromDate
  );
  const eventsTake = backfillMode ? 250 : 100;
  const eventsUrl = `https://committees-api.parliament.uk/api/Events?FromDate=${fromDate}&take=${eventsTake}`;

  try {
    const res = await fetch(eventsUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v24] uk events status=${res.status} ok=${res.ok}`);

    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data?.items) ? data.items : [];
      console.log(`[syncer-v24] uk events rawCount=${list.length}`);

      for (const ev of list) {
        if (!ev?.startDate) continue;
        const commName = getCommitteeNames(ev) || "UK Parliament Committee";
        const richText = collectEventRichText(ev, commName);
        const matchedKeywords = getMatchedKeywords(richText);
        const rel = evaluateStrictRelevance(commName, richText, matchedKeywords);

        if (!rel.isRelevant || !rel.beatCategory) continue;

        const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
        const kwList = isFmqOrPmq(richText)
          ? [...substantiveKeywords, "FMQ/PMQ"]
          : substantiveKeywords;
        const activitySummary = Array.isArray(ev?.activities)
          ? ev.activities
              .map((a) => a?.title || a?.name || a?.description || "")
              .filter(Boolean)
              .join("; ")
          : "";
        const businessSummary = Array.isArray(ev?.committeeBusinesses)
          ? ev.committeeBusinesses
              .map((b) => b?.title || b?.name || "")
              .filter(Boolean)
              .join("; ")
          : "";
        const eventTitle =
          ev?.title ||
          ev?.name ||
          activitySummary ||
          businessSummary ||
          "Committee Session";
        const fullTitle = `${commName} — ${eventTitle}`;
        const locationText =
          typeof ev?.location === "string"
            ? ev.location
            : ev?.location?.name || "";

        const dateIso = String(ev.startDate).slice(0, 10);
        const timeLabel = String(ev.startDate).includes("T")
          ? `${String(ev.startDate).slice(11, 16)} GMT`
          : "00:00 GMT";

        radarItems.push({
          id: `uk-ev-${ev.id ?? `${dateIso}-${radarItems.length}`}`,
          title: fullTitle,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category: rel.beatCategory,
          dateIso,
          timeLabel,
          summary:
            [
              locationText ? `Location: ${locationText}` : null,
              activitySummary ? `Session: ${activitySummary}` : null,
              businessSummary ? `Inquiry: ${businessSummary}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || "UK Parliament committee event.",
          url: ev?.id
            ? `https://committees.parliament.uk/event/${ev.id}/formal-meeting/`
            : "https://committees.parliament.uk",
          liveStreamUrl: "https://www.parliamentlive.tv/Commons",
          committeeOrBody: commName,
          location: locationText || "Westminster, London",
          eventType: inferEventType(ev, activitySummary, businessSummary),
          isRelevant: 1,
          matchedKeywords: kwList.join(", "),
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v24] uk events error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 2. UK Parliament Committee Business / Inquiries (/api/CommitteeBusiness)
  const businessUrl =
    "https://committees-api.parliament.uk/api/CommitteeBusiness?take=60";
  try {
    const bizRes = await fetch(businessUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v24] uk business status=${bizRes.status} ok=${bizRes.ok}`);

    if (bizRes.ok) {
      const bizData = await bizRes.json();
      const bizList = Array.isArray(bizData?.items) ? bizData.items : [];
      for (const biz of bizList) {
        const commName = getCommitteeNames(biz) || "UK Parliament Committee";
        const bizTitle = biz?.title || biz?.name || "";
        const combined = `${commName} ${bizTitle}`;
        if (!bizTitle) continue;

        const matchedKeywords = getMatchedKeywords(combined);
        const rel = evaluateStrictRelevance(commName, combined, matchedKeywords);
        if (!rel.isRelevant || !rel.beatCategory) continue;

        const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
        const rawDate = biz?.startDate || biz?.openSubmissionDate || todayIso;
        const dateIso = String(rawDate).slice(0, 10);

        radarItems.push({
          id: `uk-biz-${biz.id ?? `${dateIso}-${radarItems.length}`}`,
          title: `${commName} — ${bizTitle}`,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category: rel.beatCategory,
          dateIso,
          timeLabel: "Committee Inquiry",
          summary: `Active committee business/inquiry: ${bizTitle}.`,
          url: biz?.id
            ? `https://committees.parliament.uk/work/${biz.id}/`
            : "https://committees.parliament.uk",
          liveStreamUrl: "https://www.parliamentlive.tv/Commons",
          committeeOrBody: commName,
          location: "Westminster, London",
          eventType: "Committee inquiry",
          isRelevant: 1,
          matchedKeywords: substantiveKeywords.join(", "),
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v24] uk business error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 3. UK Parliament Committee Publications (filtered + populated new columns)
  const pubsTake = backfillMode ? 250 : 100;
  const pubsUrl = `https://committees-api.parliament.uk/api/Publications?take=${pubsTake}`;
  try {
    const pubRes = await fetch(pubsUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v24] uk pubs status=${pubRes.status} ok=${pubRes.ok}`);

    if (pubRes.ok) {
      const pubData = await pubRes.json();
      const pubs = Array.isArray(pubData?.items) ? pubData.items : [];
      console.log(`[syncer-v24] uk pubs rawCount=${pubs.length}`);

      for (const pub of pubs) {
        const commName = getCommitteeNames(pub) || "UK Parliament Committee";
        const pubTitle = pub?.description || pub?.title || "";
        const pubType =
          pub?.publicationType?.name ||
          pub?.type?.name ||
          "Committee Publication";
        const businessTitle = Array.isArray(pub?.businesses)
          ? pub.businesses.map((b) => b?.title || "").join(" ")
          : "";
        const combined = `${commName} ${pubTitle} ${businessTitle} ${pubType}`;
        const summaryText = `${pubType}${businessTitle ? ` — ${businessTitle}` : ""}.`;
        const pubUrl = pub?.id
          ? `https://committees.parliament.uk/publications/${pub.id}/documents/`
          : `https://committees.parliament.uk/publications/?SearchTerm=${encodeURIComponent(
              pubTitle.slice(0, 60)
            )}`;

        if (!pubTitle) continue;

        const isCorr = detectCorrespondenceFlag(
          pubTitle,
          summaryText,
          pubType,
          pubUrl
        );
        const isNoise = detectExcludedNoiseFlag(
          pubTitle,
          summaryText,
          pubType,
          pubUrl
        );
        const matchedKeywords = getMatchedKeywords(combined);
        const rel = evaluateStrictRelevance(commName, combined, matchedKeywords);

        if (
          !isAllowedReportDocType(pubType, pubTitle, summaryText, pubUrl) ||
          !rel.isRelevant ||
          !rel.beatCategory
        ) {
          continue;
        }

        const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
        const rawDate =
          pub?.publicationStartDate ||
          pub?.publishedDate ||
          pub?.createdDate ||
          todayIso;
        const publishedIso = String(rawDate).slice(0, 10);
        if (backfillMode && publishedIso < fromDate) continue;

        reportItems.push({
          id: `uk-pub-${pub.id ?? `${publishedIso}-${reportItems.length}`}`,
          title: `${commName}: ${pubTitle}`,
          source: "UK Parliament Committee",
          region: "UK",
          parliament: "UK_PARL",
          category: rel.beatCategory,
          publishedIso,
          summary: summaryText,
          url: pubUrl,
          docType: pubType,
          committeeOrBody: commName,
          isCorrespondence: isCorr ? 1 : 0,
          isExcludedNoise: isNoise ? 1 : 0,
          matchedKeywords: substantiveKeywords.join(", "),
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v24] uk pubs error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 3b. OPRED GOV.UK Search + Atom + Content API filings (Cambo PDF, EIA notices, decommissioning, CCS)
  let opredFetchedCount = 0;
  try {
    const opredItems = await fetchOpredFilingsForReports({
      backfillMode,
      fromDate,
    });
    opredFetchedCount = opredItems.length;
    reportItems.push(...opredItems);
  } catch (err) {
    console.error(
      `[syncer-v24] opred fetch error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 4. DESNZ GOV.UK Atom Feed (policy papers only)
  try {
    const desnzUrl =
      "https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero.atom";
    const desnzRes = await fetch(desnzUrl, {
      headers: {
        Accept: "application/atom+xml, application/xml, text/xml, */*",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    console.log(`[syncer-v24] desnz atom status=${desnzRes.status} ok=${desnzRes.ok}`);

    if (desnzRes.ok) {
      const xml = await desnzRes.text();
      const entries = Array.from(
        xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)
      ).slice(0, backfillMode ? 150 : 50);

      for (let i = 0; i < entries.length; i++) {
        const block = entries[i][1] || "";
        const title = decodeHtmlText(
          block.match(/<title>([\s\S]*?)<\/title>/)?.[1]
        );
        const summary = decodeHtmlText(
          block.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ||
            block.match(/<content>([\s\S]*?)<\/content>/)?.[1]
        );
        const link = decodeHtmlText(
          block.match(/<link[^>]*href=["']([^"']+)["']/)?.[1]
        );
        const updatedRaw = decodeHtmlText(
          block.match(/<updated>([\s\S]*?)<\/updated>/)?.[1]
        );

        if (!title) continue;
        const combined = `${title} ${summary}`;
        const matchedKeywords = getMatchedKeywords(combined);
        const rel = evaluateStrictRelevance("DESNZ", combined, matchedKeywords);
        const isCorr = detectCorrespondenceFlag(
          title,
          summary,
          "Policy paper",
          link
        );
        const isNoise = detectExcludedNoiseFlag(
          title,
          summary,
          "Policy paper",
          link
        );

        if (!rel.isRelevant || !rel.beatCategory) continue;
        if (!isAllowedReportDocType("Policy paper", title, summary, link)) {
          continue;
        }

        const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
        const dt = updatedRaw ? new Date(updatedRaw) : new Date();
        const publishedIso = (Number.isNaN(dt.getTime()) ? new Date() : dt)
          .toISOString()
          .slice(0, 10);
        if (backfillMode && publishedIso < fromDate) continue;
        const finalUrl =
          link ||
          "https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero";

        reportItems.push({
          id: `desnz-${i}-${publishedIso}`,
          title,
          source: "DESNZ (Policy Paper)",
          region: "UK",
          parliament: "UK_PARL",
          category: rel.beatCategory,
          publishedIso,
          summary: summary || "DESNZ policy paper.",
          url: finalUrl,
          docType: "Policy paper",
          committeeOrBody: "DESNZ",
          isCorrespondence: isCorr ? 1 : 0,
          isExcludedNoise: isNoise ? 1 : 0,
          matchedKeywords: substantiveKeywords.join(", "),
        });
      }
    }
  } catch (err) {
    console.error(
      `[syncer-v24] desnz error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 5. Scottish Parliament daily scrape (when scheduled at 02:00 UTC or forced via ?forceScotScrape=1)
  if (includeScotParl) {
    for (const pageCfg of SCOT_PARL_PAGES) {
      try {
        const r = await fetch(pageCfg.url, {
          headers: {
            Accept: "text/html,application/xhtml+xml,*/*",
            "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
          },
        });
        console.log(
          `[syncer-v24] scotparl scrape url=${pageCfg.url} status=${r.status} ok=${r.ok}`
        );
        if (r.ok) {
          const html = await r.text();
          const scraped = extractScotParlEnergyItems(html, pageCfg, todayIso);
          radarItems.push(...scraped);
        }
      } catch (err) {
        console.error(
          `[syncer-v24] scotparl error=${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }

  // Always include FMQ and PMQ
  radarItems = ensureStandingFmqAndPmq(radarItems, todayIso);

  // Deduplicate radar items by normalized date + topic + parliament
  const seenRadar = new Set();
  const dedupedRadar = radarItems.filter((item) => {
    const normTitle = normalizeTopicKey(
      String(item.title || "").replace(/^[^:—]+(?:—|:)\s*/, "")
    );
    const k = `${item.parliament || ""}::${item.dateIso || ""}::${normTitle || String(item.title || "").toLowerCase()}`;
    if (seenRadar.has(k)) return false;
    seenRadar.add(k);
    return true;
  });

  return { radarItems: dedupedRadar, reportItems, opredFetchedCount };
}

async function shouldRunScotParlScrape(env, forceScrape) {
  if (forceScrape || !env?.DB) return true;
  try {
    const row = await env.DB.prepare(
      `SELECT last_synced_at FROM feed_sync_state WHERE feed_key = 'scot_parl_daily_scrape'`
    ).first();
    if (!row?.last_synced_at) return true;
    const lastMs = Date.parse(String(row.last_synced_at).replace(" ", "T") + "Z");
    if (Number.isNaN(lastMs)) return true;
    return Date.now() - lastMs >= 23 * 60 * 60 * 1000;
  } catch {
    return true;
  }
}

async function insertNewOnlyRadarEvents(db, events, limit = 120) {
  let insertedCount = 0;
  for (const ev of events.slice(0, limit)) {
    const res = await db
      .prepare(
        `INSERT INTO radar_events (
          id, title, source, region, parliament, category,
          date_iso, time_label, summary, url, live_stream_url,
          committee_or_body, location, event_type, is_relevant,
          matched_keywords, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(id) DO NOTHING`
      )
      .bind(
        ev.id,
        ev.title,
        ev.source,
        ev.region || "UK",
        ev.parliament || "UK_PARL",
        ev.category || "Policy & Regulation",
        ev.dateIso,
        ev.timeLabel,
        ev.summary,
        ev.url,
        ev.liveStreamUrl || null,
        ev.committeeOrBody || null,
        ev.location || null,
        ev.eventType || "Committee session",
        ev.isRelevant ?? 1,
        ev.matchedKeywords || null
      )
      .run();

    if (res?.meta?.changes && res.meta.changes > 0) {
      insertedCount += 1;
    }
  }
  return insertedCount;
}

async function insertNewOnlyPolicyReports(db, reports, limit = 120) {
  let insertedCount = 0;
  for (const rep of reports.slice(0, limit)) {
    const res = await db
      .prepare(
        `INSERT INTO policy_reports (
          id, title, source, region, parliament, category,
          published_iso, summary, url, doc_type,
          committee_or_body, is_correspondence, is_excluded_noise,
          matched_keywords, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(url) DO NOTHING`
      )
      .bind(
        rep.id,
        rep.title,
        rep.source,
        rep.region || "UK",
        rep.parliament || "UK_PARL",
        rep.category || "Policy & Regulation",
        rep.publishedIso,
        rep.summary,
        rep.url,
        rep.docType || "Policy paper",
        rep.committeeOrBody || null,
        rep.isCorrespondence ?? 0,
        rep.isExcludedNoise ?? 0,
        rep.matchedKeywords || null
      )
      .run();

    if (res?.meta?.changes && res.meta.changes > 0) {
      insertedCount += 1;
    }
  }
  return insertedCount;
}


// --- Energy Voice WP REST (/wp-json/wp/v2/posts) -> D1 ev_articles (no pruning, includes thumbnails) ---

function extractThumbnailFromWpPost(post) {
  if (!post || typeof post !== "object") return null;
  if (typeof post.featured_image_url === "string" && post.featured_image_url.trim()) {
    return post.featured_image_url.trim();
  }
  const ogImages = post?.yoast_head_json?.og_image;
  if (Array.isArray(ogImages) && ogImages.length > 0 && typeof ogImages[0]?.url === "string") {
    return ogImages[0].url.trim();
  }
  return null;
}

function sanitizeHttpsUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
  } catch {
    return null;
  }
  return null;
}

function mapWpArticleSectionToBeat(post) {
  const sections = Array.isArray(post?.yoast_head_json?.articleSection)
    ? post.yoast_head_json.articleSection.map((x) => decodeHtmlText(String(x || ""))).filter(Boolean)
    : [];
  const title = decodeHtmlText(post?.title?.rendered || "");
  const excerpt = decodeHtmlText(post?.excerpt?.rendered || "");
  const url = String(post?.link || post?.url || "");

  if (
    /\/podcast\//i.test(url) ||
    sections.some((s) => /podcast/i.test(s)) ||
    /\bpodcast\b/i.test(title)
  ) {
    return "Podcast";
  }

  const preferred = sections.find((s) => !/^all news$/i.test(s));
  if (preferred) {
    return preferred;
  }
  if (sections.length > 0) {
    return sections[0];
  }

  return classifyBeatCategory(`${title} ${excerpt} ${url}`) || "News";
}

async function fetchEnergyVoiceWpPosts({ page = 1, perPage = 40, afterIso = null } = {}) {
  const safePage = Math.max(1, Number.parseInt(String(page), 10) || 1);
  const safePerPage = Math.min(100, Math.max(1, Number.parseInt(String(perPage), 10) || 40));
  const params = new URLSearchParams({
    page: String(safePage),
    per_page: String(safePerPage),
    _fields: "id,date,link,url,title,excerpt,author_name,featured_image_url,yoast_head_json",
  });
  if (afterIso && /^\d{4}-\d{2}-\d{2}/.test(String(afterIso))) {
    const isoArg = String(afterIso).includes("T") ? String(afterIso) : `${afterIso}T00:00:00Z`;
    params.set("after", isoArg);
  }

  const endpoint = `https://www.energyvoice.com/wp-json/wp/v2/posts?${params.toString()}`;
  const res = await fetch(endpoint, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
    },
  });

  if (!res.ok) {
    throw new Error(`WP REST status=${res.status}`);
  }

  const totalPagesHeader = res.headers.get("X-WP-TotalPages");
  const totalPages = totalPagesHeader ? Number.parseInt(totalPagesHeader, 10) || null : null;
  const payload = await res.json();
  const posts = Array.isArray(payload) ? payload : [];

  const articles = [];
  let oldestDate = null;

  for (const post of posts) {
    const url = String(post?.link || post?.url || "").trim();
    const title = decodeHtmlText(post?.title?.rendered || "");
    if (!url || !title) continue;

    const rawDate = String(post?.date || post?.yoast_head_json?.article_published_time || "");
    const publishedIso = rawDate.slice(0, 10) || new Date().toISOString().slice(0, 10);
    if (!oldestDate || publishedIso < oldestDate) {
      oldestDate = publishedIso;
    }

    const excerpt = decodeHtmlText(post?.excerpt?.rendered || "").slice(0, 400);
    const authorName = decodeHtmlText(post?.author_name || post?.yoast_head_json?.author || "");
    const safeUrl = sanitizeHttpsUrl(url);
    if (!safeUrl) continue;
    const thumbnailUrl = sanitizeHttpsUrl(extractThumbnailFromWpPost(post));
    const category = mapWpArticleSectionToBeat(post);

    articles.push({
      url: safeUrl,
      wpId: Number.isFinite(Number(post?.id)) ? Number(post.id) : null,
      title,
      publishedIso,
      excerpt,
      authorName: authorName || null,
      category,
      thumbnailUrl,
      source: "Energy Voice",
    });
  }

  return { page: safePage, perPage: safePerPage, totalPages, oldestDate, articles };
}

async function upsertEvArticlesToD1(db, articles) {
  let insertedCount = 0;
  for (const art of articles) {
    const res = await db
      .prepare(
        `INSERT INTO ev_articles (
          url, title, published_iso, excerpt,
          category, source, updated_at, thumbnail_url, author_name
        ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)
        ON CONFLICT(url) DO UPDATE SET
          category = COALESCE(excluded.category, ev_articles.category),
          thumbnail_url = COALESCE(excluded.thumbnail_url, ev_articles.thumbnail_url),
          author_name = COALESCE(excluded.author_name, ev_articles.author_name),
          updated_at = datetime('now')`
      )
      .bind(
        art.url,
        art.title,
        art.publishedIso,
        art.excerpt || "",
        art.category || "News",
        art.source || "Energy Voice",
        art.thumbnailUrl,
        art.authorName
      )
      .run();

    if (res?.meta?.changes && res.meta.changes > 0) {
      insertedCount += 1;
    }
  }
  return insertedCount;
}

async function syncEnergyVoiceArticlesToD1(env, { page = 1, perPage = 40, afterIso = null } = {}) {
  const batch = await fetchEnergyVoiceWpPosts({ page, perPage, afterIso });
  if (!env?.DB) {
    return {
      d1Connected: false,
      page: batch.page,
      perPage: batch.perPage,
      totalPages: batch.totalPages,
      oldestDate: batch.oldestDate,
      fetched: batch.articles.length,
      insertedOrUpdated: 0,
    };
  }

  let insertedOrUpdated = 0;
  try {
    insertedOrUpdated = await upsertEvArticlesToD1(env.DB, batch.articles);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[syncer-v24] ev_articles upsert error=${msg}`);
    return {
      d1Connected: true,
      page: batch.page,
      perPage: batch.perPage,
      totalPages: batch.totalPages,
      oldestDate: batch.oldestDate,
      fetched: batch.articles.length,
      insertedOrUpdated: 0,
      error: msg,
    };
  }
  await env.DB.prepare(
    `INSERT INTO feed_sync_state (feed_key, last_synced_at, item_count, status)
     VALUES ('ev_articles', datetime('now'), ?, ?)
     ON CONFLICT(feed_key) DO UPDATE SET
       last_synced_at = datetime('now'),
       item_count = excluded.item_count,
       status = excluded.status`
  )
    .bind(insertedOrUpdated, batch.articles.length > 0 ? "ok" : "empty")
    .run();

  return {
    d1Connected: true,
    page: batch.page,
    perPage: batch.perPage,
    totalPages: batch.totalPages,
    oldestDate: batch.oldestDate,
    fetched: batch.articles.length,
    insertedOrUpdated,
  };
}

async function syncFeedsToD1(env, options = {}) {
  const backfillMode = Boolean(options.backfillDec1);
  const effectiveFromDate = backfillMode
    ? normalizeIsoDateParam(options.fromDate, DEFAULT_BACKFILL_FROM_DATE)
    : null;
  const runScotScrape =
    backfillMode ||
    (await shouldRunScotParlScrape(env, Boolean(options.forceScotScrape)));
  const { radarItems, reportItems, opredFetchedCount } = await fetchRefinedFeeds({
    includeScotParl: runScotScrape,
    fromDateOverride: effectiveFromDate,
    backfillMode,
  });

  if (!env?.DB) {
    return {
      d1Connected: false,
      mode: "v24-ev-author-categories",
      backfillDec1: backfillMode,
      fromDate: effectiveFromDate,
      scotParlScrapeRan: runScotScrape,
      radarFetched: radarItems.length,
      radarInsertedNew: 0,
      opredFetched: opredFetchedCount,
    reportsFetched: reportItems.length,
      reportsInsertedNew: 0,
    };
  }

  const batchLimit = backfillMode ? 300 : 120;
  const radarInsertedNew = await insertNewOnlyRadarEvents(
    env.DB,
    radarItems,
    batchLimit
  );
  const reportsInsertedNew = await insertNewOnlyPolicyReports(
    env.DB,
    reportItems,
    batchLimit
  );

  const syncSql = `
    INSERT INTO feed_sync_state (feed_key, last_synced_at, item_count, status)
    VALUES (?, datetime('now'), ?, ?)
    ON CONFLICT(feed_key) DO UPDATE SET
      last_synced_at = datetime('now'),
      item_count = excluded.item_count,
      status = excluded.status
  `;

  const stmts = [
    env.DB.prepare(syncSql).bind(
      "radar_events",
      radarInsertedNew,
      radarInsertedNew > 0 ? "ok" : "no-new-items"
    ),
    env.DB.prepare(syncSql).bind(
      "policy_reports",
      reportsInsertedNew,
      reportsInsertedNew > 0 ? "ok" : "no-new-items"
    ),
  ];

  if (runScotScrape) {
    stmts.push(
      env.DB.prepare(syncSql).bind(
        "scot_parl_daily_scrape",
        radarItems.filter((i) => i.parliament === "SCOT_PARL").length,
        "ok"
      )
    );
  }

  await env.DB.batch(stmts);

  console.log(
    `[syncer-v24] finished radarFetched=${radarItems.length} radarInsertedNew=${radarInsertedNew} reportsFetched=${reportItems.length} reportsInsertedNew=${reportsInsertedNew} scotScrape=${runScotScrape}`
  );

  let evArticlesSync = { fetched: 0, insertedOrUpdated: 0 };
  try {
    evArticlesSync = await syncEnergyVoiceArticlesToD1(env, {
      page: 1,
      perPage: backfillMode ? 60 : 30,
      afterIso: backfillMode ? "2024-12-21" : null,
    });
  } catch (err) {
    console.error(
      `[syncer-v24] ev_articles sync error=${err instanceof Error ? err.message : String(err)}`
    );
  }

  return {
    d1Connected: true,
    mode: "v24-ev-author-categories",
    evArticles: evArticlesSync,
    backfillDec1: backfillMode,
    fromDate: effectiveFromDate,
    scotParlScrapeRan: runScotScrape,
    radarFetched: radarItems.length,
    radarInsertedNew,
    opredFetched: opredFetchedCount,
    reportsFetched: reportItems.length,
    reportsInsertedNew,
  };
}

export default {
  async scheduled(controller, env, ctx) {
    const utcHour = new Date(controller.scheduledTime).getUTCHours();
    const isTwoAmScrapeWindow = utcHour === 2;
    console.log(
      `[syncer-v24] cron triggered cron=${controller.cron} utcHour=${utcHour} twoAmScrape=${isTwoAmScrapeWindow}`
    );
    ctx.waitUntil(
      syncFeedsToD1(env, { forceScotScrape: isTwoAmScrapeWindow })
        .then((res) => {
          console.log(
            `[syncer-v24] cron done evFetched=${res?.evArticles?.fetched ?? 0} evInserted=${res?.evArticles?.insertedOrUpdated ?? 0}`
          );
        })
        .catch((err) => {
          console.error(
            `[syncer-v24] cron error=${err instanceof Error ? err.message : String(err)}`
          );
        })
    );
  },

  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/sync" || url.pathname === "/backfill-dec1") {
        const forceScotScrape = url.searchParams.get("forceScotScrape") === "1";
        const backfillDec1 =
          url.pathname === "/backfill-dec1" ||
          url.searchParams.get("backfillDec1") === "1" ||
          url.searchParams.get("fromDate") === "2026-12-01";
        const fromDate = url.searchParams.get("fromDate") || DEFAULT_BACKFILL_FROM_DATE;
        const result = await syncFeedsToD1(env, {
          forceScotScrape,
          backfillDec1,
          fromDate,
        });
        return new Response(JSON.stringify(result, null, 2), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.pathname === "/backfill-ev") {
        const page = Number.parseInt(url.searchParams.get("page") || "1", 10) || 1;
        const perPage = Number.parseInt(url.searchParams.get("perPage") || "40", 10) || 40;
        const afterIso = url.searchParams.get("after") || "2024-12-21";
        const result = await syncEnergyVoiceArticlesToD1(env, { page, perPage, afterIso });
        return new Response(JSON.stringify(result, null, 2), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("OK");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[syncer-v24] fetch unhandled error=${msg}`);
      return new Response(JSON.stringify({ ok: false, error: msg }, null, 2), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
};


// v30 bounded regulator & devolved GOV.UK search helper (noise-filtered)
export async function fetchExpandedRegulatorReports(timeoutMs = 5000) {
  const orgs = [
    "office-of-gas-and-electricity-markets",
    "north-sea-transition-authority",
    "the-crown-estate",
    "welsh-government",
  ];
  const params = new URLSearchParams({
    count: "20",
    order: "-public_timestamp",
    fields: "title,link,description,public_timestamp,format",
  });
  for (const slug of orgs) params.append("filter_any_organisations", slug);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`https://www.gov.uk/api/search.json?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const rows = Array.isArray(data?.results) ? data.results : [];
    return rows.filter((r) => {
      const hay = `${r?.title || ""} ${r?.description || ""}`.toLowerCase();
      if (/correspondence|public notice|transcript|privacy notice/i.test(hay)) return false;
      return /energy|grid|wind|hydrogen|ccs|ccus|oil|gas|nuclear|ofgem|nsta|neso|crown/i.test(hay);
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
