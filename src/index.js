const ESNZ_COMMITTEE_ID = 664;

// Identify the syncer honestly. Do not spoof a browser or bypass upstream access controls.
const EV_REQUEST_HEADERS = {
  "User-Agent": "EditorialFeedSyncer/1.1 (Energy Voice editorial metadata)",
  "Accept-Language": "en-GB,en;q=0.9",
};
const EV_WP_ENDPOINT = "https://www.energyvoice.com/wp-json/wp/v2/posts";
const EV_WP_PROBE_FIELDS = "id,date_gmt,modified_gmt,link,title,status";
const EV_WP_SYNC_FIELDS =
  "id,date,date_gmt,modified_gmt,status,link,url,title,excerpt,author_name,featured_image_url,yoast_head_json";
const EV_WP_PROBE_VERSION = "ev-rest-cron-probe-2026-12-23";
const EV_WP_TIMEOUT_MS = 8000;
const EV_WP_MAX_BYTES = 2 * 1024 * 1024;

const ALLOWED_REPORT_DOC_TYPES = new Set([
  "policy paper",
  "report",
  "special report",
  "government response",
  "bill",
  "safety notice",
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

const GENERIC_NON_BEAT_KEYWORDS = new Set([
  "oral evidence",
  "evidence session",
  "committee session",
  "private discussion",
  "private meeting",
  "energy",
]);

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

const PRIMARY_ENERGY_COMMITTEES = [
  "energy security and net zero",
  "environmental audit",
  "industry and regulators",
  "environment and climate change",
];

const SECONDARY_ENERGY_COMMITTEES = [
  "scottish affairs",
  "welsh affairs",
  "science, innovation and technology",
  "transport",
  "treasury",
  "business and trade",
];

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
  "police scotland",
  "scottish police",
  "scottish police authority",
  "chief constable",
  "constable",
  "police",
];

const CONSUMER_DOMESTIC_EXCLUDE_PATTERNS = [
  "heat pump",
  "heat pumps",
  "boiler",
  "boilers",
  "price cap",
  "energy bill",
  "energy bills",
  "household",
  "households",
  "consumer",
  "consumers",
  "smart meter",
  "smart meters",
  "fuel poverty",
  "warm home",
  "tariff",
  "tariffs",
  "domestic",
];

const STRICT_INDUSTRIAL_BILL_TERMS = [
  "offshore wind",
  "north sea",
  "ukcs",
  "decommissioning",
  "carbon capture",
  "ccs",
  "ccus",
  "hydrogen",
  "interconnector",
  "nuclear",
  "smr",
  "energy profits levy",
  "epl",
  "nsta",
  "ofgem",
  "neso",
  "gb energy",
  "great british energy",
];

const SCOT_PARL_EXCLUDED_SUFFIXES = [
  "approach",
  "review of evidence",
  "evidence",
];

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

const DEFAULT_BACKFILL_FROM_DATE = "2026-12-01";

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

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isExcludedPoliceOrConsumerText(text) {
  const hay = String(text || "").toLowerCase();
  if (
    /\bpolice\s+scotland\b|\bscottish\s+police\b|\bscottish\s+police\s+authority\b/i.test(
      hay
    )
  ) {
    return true;
  }
  return CONSUMER_DOMESTIC_EXCLUDE_PATTERNS.some((p) => hay.includes(p));
}

function isExcludedTopic(text) {
  const hay = String(text || "").toLowerCase();
  return (
    EXCLUDED_TOPIC_PATTERNS.some((pat) => hay.includes(pat)) ||
    isExcludedPoliceOrConsumerText(hay)
  );
}

function isStrictIndustrialBill(title, summary = "") {
  const hay = `${title || ""} ${summary || ""}`.toLowerCase();
  if (isExcludedTopic(hay)) return false;
  return STRICT_INDUSTRIAL_BILL_TERMS.some((term) => hay.includes(term));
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

function isExcludedScotParlItem(cleanText) {
  const hay = (cleanText || "").toLowerCase().trim();
  if (isExcludedTopic(hay)) return true;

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

  if (isFmqOrPmq(hay)) {
    return {
      isRelevant: true,
      reason: "fmq-pmq-always-included",
      beatCategory: classifyBeatCategory(combinedText) || "Policy & Regulation",
    };
  }

  if (EXCLUDED_NOISE_PATTERNS.some((p) => hay.includes(p)) && !hay.includes("policy paper")) {
    return { isRelevant: false, reason: "excluded-noise", beatCategory: null };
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

  if (hasPrimaryCommittee(committeeName) || hasSecondaryCommittee(committeeName)) {
    return { isRelevant: true, reason: "committee+substantive-match", beatCategory };
  }

  return { isRelevant: true, reason: "substantive-keyword-match", beatCategory };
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
  if (isExcludedTopic(`${title || ""} ${summary || ""}`)) return false;
  if (detectExcludedNoiseFlag(title, summary, docType, link)) return false;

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

function mapCommitteePublicationToReport(pub, fallbackCommitteeName, todayIso) {
  const commName = getCommitteeNames(pub) || fallbackCommitteeName;
  const pubTitle = decodeHtmlText(pub?.description || pub?.title || "");
  const pubType = pub?.publicationType?.name || pub?.type?.name || "Committee Publication";
  const pubUrl = pub?.id
    ? `https://committees.parliament.uk/publications/${pub.id}/documents/`
    : "https://committees.parliament.uk/publications/";

  if (!pubTitle) return null;

  const combined = `${commName} ${pubTitle} ${pubType}`;
  const matchedKeywords = getMatchedKeywords(combined);
  const rel = evaluateStrictRelevance(commName, combined, matchedKeywords);
  if (
    !isAllowedReportDocType(pubType, pubTitle, pubType, pubUrl) ||
    !rel.isRelevant ||
    !rel.beatCategory
  ) {
    return null;
  }

  const publishedIso = String(
    pub?.publicationStartDate || pub?.publishedDate || pub?.createdDate || todayIso
  ).slice(0, 10);

  return {
    id: `uk-pub-${pub.id ?? `${publishedIso}-${pubTitle.slice(0, 24)}`}`,
    title: `${commName}: ${pubTitle}`,
    source: "UK Parliament Committee",
    region: "UK",
    parliament: "UK_PARL",
    category: rel.beatCategory,
    publishedIso,
    summary: `${pubType}.`,
    url: pubUrl,
    docType: pubType,
    committeeOrBody: commName,
    isCorrespondence: 0,
    isExcludedNoise: 0,
    matchedKeywords: getSubstantiveKeywords(matchedKeywords).join(", "),
  };
}

async function fetchEsnzCommitteePublications({
  take = 50,
  fromDate = null,
  backfillMode = false,
  todayIso = new Date().toISOString().slice(0, 10),
  timeoutMs = 6000,
} = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const params = new URLSearchParams({
      CommitteeId: String(ESNZ_COMMITTEE_ID),
      take: String(take),
    });
    const res = await fetch(
      `https://committees-api.parliament.uk/api/Publications?${params.toString()}`,
      {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "EnergyEditorialHub/1.0",
        },
      }
    );
    if (!res.ok) return [];

    const data = await res.json();
    const pubs = Array.isArray(data?.items) ? data.items : [];
    const out = [];

    for (const pub of pubs) {
      const mapped = mapCommitteePublicationToReport(
        pub,
        "Energy Security and Net Zero Committee",
        todayIso
      );
      if (!mapped) continue;
      if (backfillMode && fromDate && mapped.publishedIso < fromDate) continue;
      out.push(mapped);
    }
    return out;
  } catch (err) {
    console.error(
      `[syncer-v1] esnz 664 pubs error=${err instanceof Error ? err.message : String(err)}`
    );
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function normalizeTopicKey(text) {
  return (text || "")
    .toLowerCase()
    .replace(/\((?:no\.?\s*\d+|amendment|scotland|order|bill|regulations)\)/gi, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

  try {
    const searchUrl =
      "https://www.gov.uk/api/search.json?filter_organisations=offshore-petroleum-regulator-for-environment-and-decommissioning&order=-public_timestamp&count=30&fields=title,link,description,public_timestamp";
    const sRes = await fetch(searchUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
      },
    });
    if (sRes.ok) {
      const sData = await sRes.json();
      const results = Array.isArray(sData?.results) ? sData.results : [];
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
    console.error(`[syncer-v1] opred search error=${err instanceof Error ? err.message : String(err)}`);
  }

  for (const [slug, meta] of Array.from(slugMeta.entries()).slice(0, 15)) {
    try {
      const cRes = await fetch(`https://www.gov.uk/api/content/${slug}`, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; EnergyEditorialHub/1.0)",
        },
      });
      if (!cRes.ok) continue;
      const cJson = await cRes.json();
      const pageTitle = decodeHtmlText(cJson?.title || meta.title);
      const pageUrl = `https://www.gov.uk/${slug}`;
      const updatedIso = String(
        cJson?.public_updated_at || meta.publicTimestamp || new Date().toISOString()
      ).slice(0, 10);
      if (minDate && !meta.pinned && updatedIso < minDate) continue;

      const attachments = extractPdfAttachmentsFromContentApi(cJson);
      const chosen =
        attachments.length > 6
          ? [...attachments.slice(0, 2), ...attachments.slice(-4)]
          : attachments;

      for (let idx = 0; idx < chosen.length; idx++) {
        const att = chosen[idx];
        const fileName = decodeURIComponent(att.url.split("/").pop() || "OPRED Filing PDF").replace(/_/g, " ");
        const docLabel = att.title || fileName;
        const combined = `${pageTitle} ${docLabel} ${meta.description}`;
        if (isExcludedTopic(combined)) continue;

        items.push({
          id: `opred-${slug.replace(/[^a-z0-9]+/gi, "-")}-${idx}`,
          title: `OPRED: ${pageTitle} — ${docLabel}`,
          source: "OPRED (GOV.UK)",
          region: "UK",
          parliament: "UK_PARL",
          category: classifyBeatCategory(combined) || "Oil & Gas",
          publishedIso: updatedIso,
          summary: `Regulatory filing PDF attached to ${pageUrl}${meta.description ? ` — ${meta.description}` : ""}.`,
          url: att.url,
          docType: "EIA Notice",
          committeeOrBody: "OPRED",
          isCorrespondence: 0,
          isExcludedNoise: 0,
          matchedKeywords: getSubstantiveKeywords(getMatchedKeywords(combined)).join(", "),
        });
      }
    } catch (err) {
      console.error(`[syncer-v1] opred content error slug=${slug} err=${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return items;
}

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
      headers: { Accept: "application/json", "User-Agent": "EnergyEditorialHub/1.0" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const rows = Array.isArray(data?.results) ? data.results : [];
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const title = decodeHtmlText(r?.title || "");
      const desc = decodeHtmlText(r?.description || "");
      const hay = `${title} ${desc}`;
      if (!title || isExcludedTopic(hay)) continue;
      if (!/energy|grid|wind|hydrogen|ccs|ccus|oil|gas|nuclear|ofgem|nsta|neso|crown/i.test(hay)) {
        continue;
      }
      const rawLink = String(r?.link || "");
      const url = sanitizeHttpsUrl(rawLink.startsWith("http") ? rawLink : `https://www.gov.uk${rawLink}`);
      if (!url) continue;
      out.push({
        id: `gov-reg-${i}-${String(r?.public_timestamp || "").slice(0, 10)}`,
        title,
        source: "GOV.UK Regulator",
        region: "UK",
        parliament: "UK_PARL",
        category: classifyBeatCategory(hay) || "Policy & Regulation",
        publishedIso: String(r?.public_timestamp || new Date().toISOString()).slice(0, 10),
        summary: desc || "GOV.UK energy/regulator publication.",
        url,
        docType: String(r?.format || "Policy paper"),
        committeeOrBody: "GOV.UK",
        isCorrespondence: 0,
        isExcludedNoise: 0,
        matchedKeywords: "regulator,govuk",
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchStrictEnergyBills(timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("https://bills-api.parliament.uk/api/v1/Bills?take=50", {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "EnergyEditorialHub/1.0" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    return items
      .filter((b) => isStrictIndustrialBill(b?.name || b?.title, b?.shortTitle || ""))
      .map((b) => ({
        id: `uk-bill-${b.billId}`,
        title: `UK Bill: ${b.name || b.title}`,
        source: "UK Parliament Bills",
        region: "UK",
        parliament: "UK_PARL",
        category: classifyBeatCategory(`${b.name || ""} ${b.shortTitle || ""}`) || "Policy & Regulation",
        publishedIso: String(b?.lastUpdate || new Date().toISOString()).slice(0, 10),
        summary: b?.currentStage?.stageName
          ? `Current stage: ${b.currentStage.stageName}.`
          : "UK Parliament bill stage update.",
        url: `https://bills.parliament.uk/bills/${b.billId}`,
        docType: "Bill",
        committeeOrBody: "UK Parliament",
        isCorrespondence: 0,
        isExcludedNoise: 0,
        matchedKeywords: "bill,industrial",
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHseEnergyNotices(timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("https://press.hse.gov.uk/feed/", {
      signal: controller.signal,
      headers: { Accept: "application/rss+xml, application/xml, text/xml, */*" },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/g)).slice(0, 40);
    const out = [];
    for (let i = 0; i < items.length; i++) {
      const block = items[i][1] || "";
      const title = decodeHtmlText(block.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
      const desc = decodeHtmlText(block.match(/<description>([\s\S]*?)<\/description>/)?.[1]);
      const link = sanitizeHttpsUrl(decodeHtmlText(block.match(/<link>([\s\S]*?)<\/link>/)?.[1]));
      const pubDate = decodeHtmlText(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]);
      const hay = `${title} ${desc}`;
      if (!title || !link || isExcludedTopic(hay)) continue;
      if (!/\boffshore\b|\binstallation\b|\bwell\b|\bpipeline\b|\brig\b|\bsubsea\b|\bcomah\b|\bwind turbine\b|\bsubstation\b/i.test(hay)) {
        continue;
      }
      const parsed = pubDate ? new Date(pubDate) : new Date();
      const publishedIso = (Number.isNaN(parsed.getTime()) ? new Date() : parsed)
        .toISOString()
        .slice(0, 10);
      out.push({
        id: `hse-${i}-${publishedIso}`,
        title: `HSE: ${title}`,
        source: "HSE (Energy/Offshore)",
        region: "UK",
        parliament: "UK_PARL",
        category: classifyBeatCategory(hay) || "Oil & Gas",
        publishedIso,
        summary: desc.slice(0, 260) || "HSE offshore/energy notice.",
        url: link,
        docType: "Safety Notice",
        committeeOrBody: "HSE",
        isCorrespondence: 0,
        isExcludedNoise: 0,
        matchedKeywords: "hse,offshore",
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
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
    if (seenExact.has(exactKey) || (normTopic && seenNormalized.has(normKey))) continue;
    seenExact.add(exactKey);
    if (normTopic) seenNormalized.add(normKey);

    const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
    const kwList = isFmqOrPmq(clean) ? [...substantiveKeywords, "FMQ/PMQ"] : substantiveKeywords;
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

function getNextRecessSafeWeekdayIso(todayIso, targetDowUtc, minDateIso) {
  const baseDate = new Date(`${todayIso}T00:00:00Z`);
  const safeBase = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;
  const candidate = new Date(safeBase);
  const diff = (targetDowUtc - candidate.getUTCDay() + 7) % 7;
  candidate.setUTCDate(candidate.getUTCDate() + diff);
  let iso = candidate.toISOString().slice(0, 10);
  if (minDateIso && iso < minDateIso) {
    const minDt = new Date(`${minDateIso}T00:00:00Z`);
    const minDiff = (targetDowUtc - minDt.getUTCDay() + 7) % 7;
    minDt.setUTCDate(minDt.getUTCDate() + minDiff);
    iso = minDt.toISOString().slice(0, 10);
  }
  return iso;
}

function ensureStandingFmqAndPmq(radarItems, todayIso) {
  const fmqIso = getNextRecessSafeWeekdayIso(todayIso, 4, "2027-01-07");
  const pmqIso = getNextRecessSafeWeekdayIso(todayIso, 3, "2027-01-06");

  const hasFmq = radarItems.some((item) => item.parliament === "SCOT_PARL" && isFmqOrPmq(item.title));
  const hasPmq = radarItems.some((item) => item.parliament === "UK_PARL" && isFmqOrPmq(item.title));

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
      summary: "Next scheduled First Minister's Questions after winter recess.",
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

function normalizeIsoDateParam(val, fallback) {
  if (!val) return fallback;
  const trimmed = String(val).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : fallback;
}

async function fetchRefinedFeeds({
  includeScotParl = false,
  fromDateOverride = null,
  backfillMode = false,
} = {}) {
  let radarItems = [];
  const reportItems = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  const defaultFromDate = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const fromDate = normalizeIsoDateParam(
    fromDateOverride,
    backfillMode ? DEFAULT_BACKFILL_FROM_DATE : defaultFromDate
  );
  const eventsTake = backfillMode ? 250 : 100;

  try {
    const res = await fetch(
      `https://committees-api.parliament.uk/api/Events?FromDate=${fromDate}&take=${eventsTake}`,
      { headers: { Accept: "application/json", "User-Agent": "EnergyEditorialHub/1.0" } }
    );
    if (res.ok) {
      const data = await res.json();
      for (const ev of Array.isArray(data?.items) ? data.items : []) {
        if (!ev?.startDate) continue;
        const commName = getCommitteeNames(ev) || "UK Parliament Committee";
        const richText = collectEventRichText(ev, commName);
        const matchedKeywords = getMatchedKeywords(richText);
        const rel = evaluateStrictRelevance(commName, richText, matchedKeywords);
        if (!rel.isRelevant || !rel.beatCategory) continue;

        const substantiveKeywords = getSubstantiveKeywords(matchedKeywords);
        const kwList = isFmqOrPmq(richText) ? [...substantiveKeywords, "FMQ/PMQ"] : substantiveKeywords;
        const dateIso = String(ev.startDate).slice(0, 10);
        const timeLabel = String(ev.startDate).includes("T")
          ? `${String(ev.startDate).slice(11, 16)} GMT`
          : "00:00 GMT";
        const locationText = typeof ev?.location === "string" ? ev.location : ev?.location?.name || "";

        radarItems.push({
          id: `uk-ev-${ev.id ?? `${dateIso}-${radarItems.length}`}`,
          title: `${commName} — ${ev?.title || ev?.name || "Committee Session"}`,
          source: "UK Parliament",
          region: "UK",
          parliament: "UK_PARL",
          category: rel.beatCategory,
          dateIso,
          timeLabel,
          summary: locationText ? `Location: ${locationText}` : "UK Parliament committee event.",
          url: ev?.id
            ? `https://committees.parliament.uk/event/${ev.id}/formal-meeting/`
            : "https://committees.parliament.uk",
          liveStreamUrl: "https://www.parliamentlive.tv/Commons",
          committeeOrBody: commName,
          location: locationText || "Westminster, London",
          eventType: inferEventType(ev, "", ""),
          isRelevant: 1,
          matchedKeywords: kwList.join(", "),
        });
      }
    }
  } catch (err) {
    console.error(`[syncer-v1] uk events error=${err instanceof Error ? err.message : String(err)}`);
  }

  try {
    const pubRes = await fetch(
      `https://committees-api.parliament.uk/api/Publications?take=${backfillMode ? 250 : 100}`,
      { headers: { Accept: "application/json", "User-Agent": "EnergyEditorialHub/1.0" } }
    );
    if (pubRes.ok) {
      const pubData = await pubRes.json();
      for (const pub of Array.isArray(pubData?.items) ? pubData.items : []) {
        const mapped = mapCommitteePublicationToReport(pub, "UK Parliament Committee", todayIso);
        if (!mapped) continue;
        if (backfillMode && mapped.publishedIso < fromDate) continue;
        reportItems.push(mapped);
      }
    }
  } catch (err) {
    console.error(`[syncer-v1] uk pubs error=${err instanceof Error ? err.message : String(err)}`);
  }

  const seenReportUrls = new Set(reportItems.map((r) => r.url));
  const esnzPubs = await fetchEsnzCommitteePublications({
    take: backfillMode ? 100 : 40,
    fromDate,
    backfillMode,
    todayIso,
  });
  for (const rep of esnzPubs) {
    if (!seenReportUrls.has(rep.url)) {
      seenReportUrls.add(rep.url);
      reportItems.push(rep);
    }
  }

  let opredFetchedCount = 0;
  try {
    const opredItems = await fetchOpredFilingsForReports({ backfillMode, fromDate });
    opredFetchedCount = opredItems.length;
    reportItems.push(...opredItems);
  } catch (err) {
    console.error(`[syncer-v1] opred error=${err instanceof Error ? err.message : String(err)}`);
  }

  const [extraRegulator, strictBills, hseNotices] = await Promise.all([
    fetchExpandedRegulatorReports(),
    fetchStrictEnergyBills(),
    fetchHseEnergyNotices(),
  ]);
  reportItems.push(...extraRegulator, ...strictBills, ...hseNotices);

  if (includeScotParl) {
    for (const pageCfg of SCOT_PARL_PAGES) {
      try {
        const r = await fetch(pageCfg.url, {
          headers: { Accept: "text/html,*/*", "User-Agent": "EnergyEditorialHub/1.0" },
        });
        if (r.ok) {
          const html = await r.text();
          radarItems.push(...extractScotParlEnergyItems(html, pageCfg, todayIso));
        }
      } catch (err) {
        console.error(`[syncer-v1] scotparl error=${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  radarItems = ensureStandingFmqAndPmq(radarItems, todayIso);

  const seenRadar = new Set();
  const dedupedRadar = radarItems.filter((item) => {
    if (isExcludedTopic(`${item.title} ${item.summary} ${item.committeeOrBody || ""}`)) return false;
    const normTitle = normalizeTopicKey(String(item.title || "").replace(/^[^:—]+(?:—|:)\s*/, ""));
    const k = `${item.parliament || ""}::${item.dateIso || ""}::${normTitle || String(item.title || "").toLowerCase()}`;
    if (seenRadar.has(k)) return false;
    seenRadar.add(k);
    return true;
  });

  const finalReportUrls = new Set();
  const cleanReports = reportItems.filter((rep) => {
    if (isExcludedTopic(`${rep.title} ${rep.summary} ${rep.committeeOrBody || ""}`)) return false;
    if (rep.url && finalReportUrls.has(rep.url)) return false;
    if (rep.url) finalReportUrls.add(rep.url);
    return true;
  });

  return {
    radarItems: dedupedRadar,
    reportItems: cleanReports,
    opredFetchedCount,
    esnzFetchedCount: esnzPubs.length,
  };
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
    if (isExcludedTopic(`${ev.title} ${ev.summary} ${ev.committeeOrBody || ""}`)) continue;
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
    if (res?.meta?.changes && res.meta.changes > 0) insertedCount += 1;
  }
  return insertedCount;
}

async function insertNewOnlyPolicyReports(db, reports, limit = 150) {
  let insertedCount = 0;
  for (const rep of reports.slice(0, limit)) {
    if (isExcludedTopic(`${rep.title} ${rep.summary} ${rep.committeeOrBody || ""}`)) continue;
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
    if (res?.meta?.changes && res.meta.changes > 0) insertedCount += 1;
  }
  return insertedCount;
}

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

function mapWpArticleSectionToBeat(post) {
  const sections = Array.isArray(post?.yoast_head_json?.articleSection)
    ? post.yoast_head_json.articleSection.map((x) => decodeHtmlText(String(x || ""))).filter(Boolean)
    : [];
  const title = decodeHtmlText(post?.title?.rendered || "");
  const excerpt = decodeHtmlText(post?.excerpt?.rendered || "");
  const url = String(post?.link || post?.url || "");

  if (/\/podcast\//i.test(url) || sections.some((s) => /podcast/i.test(s)) || /\bpodcast\b/i.test(title)) {
    return "Podcast";
  }
  const preferred = sections.find((s) => !/^all news$/i.test(s));
  return preferred || sections[0] || classifyBeatCategory(`${title} ${excerpt} ${url}`) || "News";
}

function normalizeWpTimestamp(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return s;
  return parsed.toISOString();
}

function extractRssThumbnail(block) {
  const mediaMatch =
    block.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i) ||
    block.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]*type=["']image\//i);
  return sanitizeHttpsUrl(mediaMatch?.[1] || null);
}

function mapRssCategoryToBeat(categories, title, link) {
  const joined = categories.join(" ");
  if (/\/podcast\//i.test(link) || /\bpodcast\b/i.test(joined) || /\bpodcast\b/i.test(title)) {
    return "Podcast";
  }
  const preferred = categories.find((c) => !/^all news$/i.test(c));
  return preferred || classifyBeatCategory(`${title} ${joined} ${link}`) || "News";
}

function extractAtomLink(entry) {
  const altMatch = entry.match(
    /<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["'][^>]*\/?>/i
  );
  if (altMatch?.[1]) return sanitizeHttpsUrl(decodeHtmlText(altMatch[1]));
  const hrefMatch = entry.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  if (hrefMatch?.[1]) return sanitizeHttpsUrl(decodeHtmlText(hrefMatch[1]));
  const textMatch = entry.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
  return sanitizeHttpsUrl(decodeHtmlText(textMatch?.[1] || ""));
}

async function fetchEnergyVoiceAtomFallback({ limit = 40, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("https://www.energyvoice.com/feed/atom/", {
      signal: controller.signal,
      headers: {
        ...EV_REQUEST_HEADERS,
        Accept: "application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
    });
    if (!res.ok || res.headers.get("cf-mitigated")?.toLowerCase() === "challenge") {
      const error = new Error(`Atom fallback status=${res.status}`);
      error.upstreamStatus = res.status;
      throw error;
    }

    const xml = await res.text();
    if (!/<feed\b/i.test(xml)) throw new Error("Atom fallback did not return a feed");
    const rawEntries = Array.from(xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)).slice(
      0,
      limit
    );
    const articles = [];
    let oldestDate = null;

    for (const m of rawEntries) {
      const entry = m[1] || "";
      const safeUrl = evPublishedArticleUrl(extractAtomLink(entry));
      const title = decodeHtmlText(entry.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
      if (!safeUrl || !title) continue;

      const pubRaw = decodeHtmlText(
        entry.match(/<published>([\s\S]*?)<\/published>/i)?.[1] ||
          entry.match(/<updated>([\s\S]*?)<\/updated>/i)?.[1] ||
          ""
      );
      const publishedAt = normalizeWpTimestamp(pubRaw);
      if (!publishedAt || !Number.isFinite(Date.parse(publishedAt))) continue;
      const publishedIso = publishedAt.slice(0, 10);
      if (!oldestDate || publishedIso < oldestDate) oldestDate = publishedIso;

      const author =
        decodeHtmlText(
          entry.match(/<author[^>]*>[\s\S]*?<name[^>]*>([\s\S]*?)<\/name>/i)?.[1] || ""
        ) || null;
      const summary = decodeHtmlText(
        entry.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i)?.[1] ||
          entry.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ||
          ""
      ).slice(0, 400);

      const categories = Array.from(
        entry.matchAll(/<category[^>]+term=["']([^"']+)["'][^>]*\/?>/gi)
      )
        .map((c) => decodeHtmlText(c[1] || ""))
        .filter(Boolean);

      articles.push({
        url: safeUrl,
        title,
        publishedIso,
        publishedAt,
        excerpt: summary,
        authorName: author,
        category: mapRssCategoryToBeat(categories, title, safeUrl),
        thumbnailUrl: extractRssThumbnail(entry),
        source: "Energy Voice",
      });
    }

    return { articles, oldestDate, via: "atom-fallback" };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchEnergyVoiceRssFallback({ limit = 40, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("https://www.energyvoice.com/feed/", {
      signal: controller.signal,
      headers: {
        ...EV_REQUEST_HEADERS,
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
    });
    if (!res.ok || res.headers.get("cf-mitigated")?.toLowerCase() === "challenge") {
      throw new Error(`RSS fallback status=${res.status}`);
    }

    const xml = await res.text();
    if (!/<rss\b/i.test(xml)) throw new Error("RSS fallback did not return a feed");
    const rawItems = Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)).slice(0, limit);
    const articles = [];
    let oldestDate = null;

    for (const m of rawItems) {
      const block = m[1] || "";
      const rawLink = decodeHtmlText(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1]);
      const safeUrl = evPublishedArticleUrl(rawLink);
      const title = decodeHtmlText(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
      if (!safeUrl || !title) continue;

      const pubDateRaw = decodeHtmlText(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]);
      const publishedAt = normalizeWpTimestamp(pubDateRaw);
      if (!publishedAt || !Number.isFinite(Date.parse(publishedAt))) continue;
      const publishedIso = publishedAt.slice(0, 10);
      if (!oldestDate || publishedIso < oldestDate) oldestDate = publishedIso;

      const creator =
        decodeHtmlText(block.match(/<dc:creator>([\s\S]*?)<\/dc:creator>/i)?.[1]) || null;
      const description = decodeHtmlText(
        block.match(/<description>([\s\S]*?)<\/description>/i)?.[1]
      ).slice(0, 400);

      const categories = Array.from(
        block.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)
      )
        .map((c) => decodeHtmlText(c[1] || ""))
        .filter(Boolean);

      articles.push({
        url: safeUrl,
        title,
        publishedIso,
        publishedAt,
        excerpt: description,
        authorName: creator,
        category: mapRssCategoryToBeat(categories, title, safeUrl),
        thumbnailUrl: extractRssThumbnail(block),
        source: "Energy Voice",
      });
    }

    return { articles, oldestDate, via: "rss-fallback" };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchEnergyVoiceFeedFallback({ limit = 40 } = {}) {
  try {
    return await fetchEnergyVoiceAtomFallback({ limit });
  } catch (atomErr) {
    // Only a missing Atom endpoint justifies trying RSS, not an access denial or rate limit.
    if (![404, 410].includes(atomErr?.upstreamStatus)) throw atomErr;
    console.warn(
      `[syncer-v1] Atom fallback failed (${atomErr instanceof Error ? atomErr.message : String(atomErr)}); trying RSS`
    );
    return fetchEnergyVoiceRssFallback({ limit });
  }
}

// Accept a date or a timestamp with an explicit offset. WordPress *_gmt values are UTC.
function normalizeEvFilter(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : raw;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(iso)) {
    throw new Error("Use an ISO date (YYYY-MM-DD) or UTC timestamp (YYYY-MM-DDTHH:mm:ssZ)");
  }
  const day = iso.slice(0, 10);
  const calendarDay = new Date(`${day}T00:00:00Z`);
  const parsed = new Date(iso);
  if (!Number.isFinite(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== day ||
      !Number.isFinite(parsed.getTime())) throw new Error("Invalid ISO date");
  return parsed.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function normalizeEvGmt(value) {
  if (typeof value !== "string" || !value || value.startsWith("0000-")) return null;
  const raw = value.trim();
  const withZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(raw) ? raw : `${raw}Z`;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(withZone)) return null;
  const day = raw.slice(0, 10);
  const calendarDay = new Date(`${day}T00:00:00Z`);
  const parsed = new Date(withZone);
  return Number.isFinite(parsed.getTime()) && Number.isFinite(calendarDay.getTime()) &&
    calendarDay.toISOString().slice(0, 10) === day ? parsed.toISOString() : null;
}

function evPublishedArticleUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !["www.energyvoice.com", "energyvoice.com"].includes(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function buildEvWpUrl({ page = 1, perPage = 40, afterIso = null,
  modifiedAfterIso = null, fields = EV_WP_SYNC_FIELDS } = {}) {
  const safePage = Math.max(1, Number.parseInt(String(page), 10) || 1);
  const safePerPage = Math.min(100, Math.max(1, Number.parseInt(String(perPage), 10) || 40));
  const params = new URLSearchParams({ page: String(safePage), per_page: String(safePerPage),
    status: "publish", _fields: fields });
  const after = normalizeEvFilter(afterIso);
  const modifiedAfter = normalizeEvFilter(modifiedAfterIso);
  if (after) params.set("after", after);
  if (modifiedAfter) {
    params.set("modified_after", modifiedAfter);
    params.set("orderby", "modified");
    params.set("order", "desc");
  }
  return { url: `${EV_WP_ENDPOINT}?${params.toString()}`, page: safePage, perPage: safePerPage };
}

// One bounded GET, with no redirect, retry, RSS request, credentials or database access.
// The same implementation is used by the diagnostic and normal WP sync.
async function requestEvWpJson(url) {
  const details = {
    upstreamUrl: url,
    requestUrlLength: url.length,
    upstreamStatus: null,
    cfRay: null,
    cfCacheStatus: null,
    server: null,
    responseContentLength: null,
    contentType: null,
    cfMitigated: null,
    retryAfter: null,
    totalPages: null,
    returned: null,
    elapsedMs: null,
  };
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EV_WP_TIMEOUT_MS);
  const failure = (code, message) => {
    const err = new Error(message);
    err.code = code;
    err.diagnostic = details;
    return err;
  };
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { ...EV_REQUEST_HEADERS, Accept: "application/json" },
      signal: controller.signal,
      redirect: "manual",
    });
    details.upstreamStatus = response.status;
    const safeHeader = name => response.headers.get(name)?.slice(0, 256) ?? null;
    details.contentType = safeHeader("Content-Type");
    details.cfMitigated = safeHeader("cf-mitigated");
    details.retryAfter = safeHeader("Retry-After");
    details.cfRay = safeHeader("CF-Ray");
    details.cfCacheStatus = safeHeader("CF-Cache-Status");
    details.server = safeHeader("Server");
    details.responseContentLength = safeHeader("Content-Length");
    const pages = response.headers.get("X-WP-TotalPages");
    details.totalPages = pages != null && /^\d+$/.test(pages) ? Number(pages) : null;
    if (details.cfMitigated?.toLowerCase() === "challenge" || [401, 403].includes(response.status)) {
      await response.body?.cancel();
      throw failure("access_denied", `WP REST access denied (HTTP ${response.status}); no fallback attempted`);
    }
    if (response.status === 429) {
      await response.body?.cancel();
      throw failure("rate_limited", "WP REST rate limited (HTTP 429); no fallback attempted");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw failure("http_error", `WP REST HTTP ${response.status}`);
    }
    if (!/(?:application\/(?:[\w.+-]+\+)?json|text\/json)(?:[;\s]|$)/i.test(details.contentType || "")) {
      await response.body?.cancel();
      throw failure("unexpected_content_type", "WP REST returned non-JSON content; not imported");
    }
    const bytes = Number(response.headers.get("Content-Length") || 0);
    if (bytes > EV_WP_MAX_BYTES) {
      await response.body?.cancel();
      throw failure("response_too_large", "WP REST response exceeded the 2 MiB limit");
    }
    const reader = response.body?.getReader();
    if (!reader) throw failure("invalid_json", "WP REST response was empty");
    let received = 0;
    const decoder = new TextDecoder();
    let json = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > EV_WP_MAX_BYTES) {
          await reader.cancel();
          throw failure("response_too_large", "WP REST response exceeded the 2 MiB limit");
        }
        json += decoder.decode(value, { stream: true });
      }
      json += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    let posts;
    try { posts = JSON.parse(json); }
    catch { throw failure("invalid_json", "WP REST returned invalid JSON"); }
    if (!Array.isArray(posts)) throw failure("unexpected_response", "WP REST did not return a post array");
    details.returned = posts.length;
    return { posts, details };
  } catch (error) {
    if (error?.diagnostic) throw error;
    if (controller.signal.aborted) throw failure("timeout", "WP REST request timed out");
    throw failure("network_error", "WP REST request failed before a valid response was received");
  } finally {
    clearTimeout(timeout);
    details.elapsedMs = Date.now() - started;
  }
}

function mapEvWpPost(post) {
  if (!post || post.status !== "publish" || !Number.isInteger(post.id) || post.id <= 0) return null;
  const url = evPublishedArticleUrl(post.link);
  const title = decodeHtmlText(typeof post?.title?.rendered === "string" ? post.title.rendered : "");
  const publishedAt = normalizeEvGmt(post.date_gmt);
  const modifiedAt = normalizeEvGmt(post.modified_gmt);
  if (!url || !title || !publishedAt) return null;
  const toText = (value) => typeof value === "string" ? value : "";
  const cleanPost = {
    ...post,
    excerpt: { rendered: toText(post?.excerpt?.rendered) },
  };
  return {
    wpId: post.id,
    url, title, publishedIso: publishedAt.slice(0, 10), publishedAt, modifiedAt,
    excerpt: decodeHtmlText(cleanPost.excerpt.rendered).slice(0, 400),
    authorName: decodeHtmlText(toText(post?.author_name) || toText(post?.yoast_head_json?.author)) || null,
    category: mapWpArticleSectionToBeat(cleanPost),
    thumbnailUrl: sanitizeHttpsUrl(extractThumbnailFromWpPost(post)),
    source: "Energy Voice",
  };
}

// Diagnostic is available at /backfill-ev/probe and, on this version only, /backfill-ev?dryRun=1.
// Both must be covered by the deployment's existing Cloudflare Access policy. Never touches D1.
// Default profile mirrors the successful 3-record browser test; sync profile checks the
// richer payload actually used by the writer, still with no writes or fallback.
async function probeEvWpApi({ profile = "light", modifiedAfterIso = null } = {}) {
  const after = normalizeEvFilter(modifiedAfterIso);
  const url = profile === "light" && !after
    ? `${EV_WP_ENDPOINT}?per_page=3&_fields=${EV_WP_PROBE_FIELDS}`
    : buildEvWpUrl({ perPage: 3, modifiedAfterIso: after,
        fields: profile === "light" ? EV_WP_PROBE_FIELDS : EV_WP_SYNC_FIELDS }).url;
  try {
    const { posts, details } = await requestEvWpJson(url);
    const articles = posts.map(mapEvWpPost).filter(Boolean);
    return {
      ok: posts.length === 0 || articles.length === posts.length,
      dryRun: true,
      probeVersion: EV_WP_PROBE_VERSION,
      profile,
      d1Writes: 0,
      fallbackAttempted: false,
      ...details,
      accepted: articles.length,
      rejected: posts.length - articles.length,
      ...(posts.length !== articles.length ? {
        errorCode: "invalid_post",
        error: "Response contains invalid or non-published rows; do not import until investigated",
      } : {}),
      sample: articles.slice(0, 3).map(({ wpId, title, url, publishedAt, modifiedAt }) =>
        ({ id: wpId, title, url, publishedAt, modifiedAt })),
    };
  } catch (error) {
    return {
      ok: false, dryRun: true, probeVersion: EV_WP_PROBE_VERSION,
      profile, d1Writes: 0, fallbackAttempted: false,
      ...error.diagnostic,
      errorCode: error.code || "unexpected_error",
      error: error.message,
    };
  }
}

async function fetchEnergyVoiceWpPosts({ page = 1, perPage = 40, afterIso = null, modifiedAfterIso = null } = {}) {
  const query = buildEvWpUrl({ page, perPage, afterIso, modifiedAfterIso });
  let response;
  try {
    response = await requestEvWpJson(query.url);
  } catch (error) {
    // If the API is explicitly missing (not blocked), retain the existing feed fallback
    // for a normal recent sync only. Do not use it for backfills or modification queries.
    if (error.code === "http_error" && [404, 410].includes(error.diagnostic?.upstreamStatus) &&
        !afterIso && !modifiedAfterIso && query.page === 1) {
      const fallback = await fetchEnergyVoiceFeedFallback({ limit: query.perPage });
      return { page: query.page, perPage: query.perPage, totalPages: 1,
        oldestDate: fallback.oldestDate, articles: fallback.articles,
        sourceMode: fallback.via, diagnostic: error.diagnostic };
    }
    throw error;
  }
  const articles = response.posts.map(mapEvWpPost).filter(Boolean);
  // A non-empty list with invalid/non-published records is a schema/security failure,
  // not a successful empty sync; do not write a partial or untrusted batch.
  if (articles.length !== response.posts.length) {
    const error = new Error("WP REST returned a non-published or invalid post; batch not imported");
    error.code = "invalid_post";
    error.diagnostic = response.details;
    throw error;
  }
  const oldestDate = articles.reduce((oldest, item) =>
    !oldest || item.publishedIso < oldest ? item.publishedIso : oldest, null);
  return { page: query.page, perPage: query.perPage, totalPages: response.details.totalPages,
    oldestDate, articles, sourceMode: "wp-rest", diagnostic: response.details };
}

async function upsertEvArticlesToD1(db, articles) {
  let insertedCount = 0;
  for (const art of articles) {
    let res;
    try {
      res = await db
        .prepare(
          `INSERT INTO ev_articles (
            url, title, published_iso, published_at, excerpt,
            category, source, updated_at, thumbnail_url, author_name
          ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)
          ON CONFLICT(url) DO UPDATE SET
            title = excluded.title,
            published_iso = excluded.published_iso,
            excerpt = COALESCE(NULLIF(excluded.excerpt, ''), ev_articles.excerpt),
            published_at = COALESCE(excluded.published_at, ev_articles.published_at),
            category = COALESCE(excluded.category, ev_articles.category),
            thumbnail_url = COALESCE(excluded.thumbnail_url, ev_articles.thumbnail_url),
            author_name = COALESCE(excluded.author_name, ev_articles.author_name),
            updated_at = datetime('now')`
        )
        .bind(
          art.url,
          art.title,
          art.publishedIso,
          art.publishedAt || null,
          art.excerpt || "",
          art.category || "News",
          art.source || "Energy Voice",
          art.thumbnailUrl,
          art.authorName
        )
        .run();
    } catch (error) {
      // Only fall back for the documented legacy schema, never for a write/quota error.
      if (!/no column named published_at|no such column: (?:ev_articles\.)?published_at/i.test(String(error?.message || error))) throw error;
      res = await db
        .prepare(
          `INSERT INTO ev_articles (
            url, title, published_iso, excerpt,
            category, source, updated_at, thumbnail_url, author_name
          ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)
          ON CONFLICT(url) DO UPDATE SET
            title = excluded.title,
            published_iso = excluded.published_iso,
            excerpt = COALESCE(NULLIF(excluded.excerpt, ''), ev_articles.excerpt),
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
    }
    if (res?.meta?.changes && res.meta.changes > 0) insertedCount += 1;
  }
  return insertedCount;
}

async function syncEnergyVoiceArticlesToD1(env, { page = 1, perPage = 40, afterIso = null, modifiedAfterIso = null } = {}) {
  const batch = await fetchEnergyVoiceWpPosts({ page, perPage, afterIso, modifiedAfterIso });
  if (!env?.DB) {
    return {
      d1Connected: false,
      sourceMode: batch.sourceMode || "wp-rest",
      fetched: batch.articles.length,
      insertedOrUpdated: 0,
      page: batch.page,
      totalPages: batch.totalPages,
      diagnostic: batch.diagnostic,
    };
  }
  const insertedOrUpdated = await upsertEvArticlesToD1(env.DB, batch.articles);
  const statusLabel = batch.articles.length > 0 ? batch.sourceMode || "ok" : "empty";
  await env.DB.prepare(
    `INSERT INTO feed_sync_state (feed_key, last_synced_at, item_count, status)
     VALUES ('ev_articles', datetime('now'), ?, ?)
     ON CONFLICT(feed_key) DO UPDATE SET
       last_synced_at = datetime('now'),
       item_count = excluded.item_count,
       status = excluded.status`
  )
    .bind(insertedOrUpdated, statusLabel)
    .run();
  return {
    d1Connected: true,
    sourceMode: batch.sourceMode || "wp-rest",
    fetched: batch.articles.length,
    insertedOrUpdated,
    page: batch.page,
    totalPages: batch.totalPages,
    diagnostic: batch.diagnostic,
  };
}

async function syncFeedsToD1(env, options = {}) {
  const backfillMode = Boolean(options.backfillDec1);
  const effectiveFromDate = backfillMode
    ? normalizeIsoDateParam(options.fromDate, DEFAULT_BACKFILL_FROM_DATE)
    : null;
  const runScotScrape =
    backfillMode || (await shouldRunScotParlScrape(env, Boolean(options.forceScotScrape)));
  const { radarItems, reportItems, opredFetchedCount, esnzFetchedCount } =
    await fetchRefinedFeeds({
      includeScotParl: runScotScrape,
      fromDateOverride: effectiveFromDate,
      backfillMode,
    });

  if (!env?.DB) {
    return {
      d1Connected: false,
      mode: "v1-strict-industrial",
      radarFetched: radarItems.length,
      reportsFetched: reportItems.length,
      opredFetched: opredFetchedCount,
      esnzFetched: esnzFetchedCount,
    };
  }

  const batchLimit = backfillMode ? 300 : 150;
  const radarInsertedNew = await insertNewOnlyRadarEvents(env.DB, radarItems, batchLimit);
  const reportsInsertedNew = await insertNewOnlyPolicyReports(env.DB, reportItems, batchLimit);

  const syncSql = `
    INSERT INTO feed_sync_state (feed_key, last_synced_at, item_count, status)
    VALUES (?, datetime('now'), ?, ?)
    ON CONFLICT(feed_key) DO UPDATE SET
      last_synced_at = datetime('now'),
      item_count = excluded.item_count,
      status = excluded.status
  `;
  const stmts = [
    env.DB.prepare(syncSql).bind("radar_events", radarInsertedNew, radarInsertedNew > 0 ? "ok" : "no-new-items"),
    env.DB.prepare(syncSql).bind("policy_reports", reportsInsertedNew, reportsInsertedNew > 0 ? "ok" : "no-new-items"),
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

  let evArticlesSync = { fetched: 0, insertedOrUpdated: 0, sourceMode: "error" };
  // Optional operator pause: skip EV only in the automated/full-sync path.
  // Explicit, protected manual /backfill-ev and read-only probe still available.
  if (env.EV_AUTOMATED_SYNC_PAUSED === "1") {
    evArticlesSync.sourceMode = "paused";
    console.log("[syncer-v1] EV automated sync paused; preserving existing archive");
  } else try {
    evArticlesSync = await syncEnergyVoiceArticlesToD1(env, {
      page: 1,
      perPage: backfillMode ? 60 : 30,
      afterIso: backfillMode ? "2024-12-21" : null,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    evArticlesSync = { ...evArticlesSync, error: errMsg, errorCode: err.code || "sync_error",
      diagnostic: err.diagnostic || null };
    console.error("[syncer-v1] ev_articles sync failed", {
      errorCode: err.code || "sync_error",
      // Only known public query parameters and bounded response headers.
      diagnostic: err.diagnostic || null,
      message: errMsg.slice(0, 160),
    });
    try {
      await env.DB.prepare(syncSql).bind("ev_articles", 0, `error: ${errMsg.slice(0, 80)}`).run();
    } catch {
      // Ignore secondary logging error
    }
  }

  return {
    d1Connected: true,
    mode: "v1-strict-industrial",
    evArticles: evArticlesSync,
    scotParlScrapeRan: runScotScrape,
    radarFetched: radarItems.length,
    radarInsertedNew,
    opredFetched: opredFetchedCount,
    esnzFetched: esnzFetchedCount,
    reportsFetched: reportItems.length,
    reportsInsertedNew,
  };
}

// Opt-in comparison with the exact manual sync-profile probe. No new Cron trigger.
// The configured UTC half-hour slot expires automatically; no persistent lock,
// so repeated delivery of the same scheduled event is not strictly once-only.
function isEvCronProbeSlot(controller, env) {
  const raw = env?.EV_CRON_PROBE_AT;
  if (controller.cron !== "*/30 * * * *" ||
      typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:(00|30):00Z$/.test(raw)) return false;
  const target = Date.parse(raw);
  if (!Number.isFinite(target) || new Date(target).toISOString().replace(".000Z", "Z") !== raw) return false;
  const actual = Number(controller.scheduledTime);
  return Number.isFinite(actual) && actual >= target && actual < target + 30 * 60 * 1000;
}

async function scheduledEvProbe(controller) {
  const result = await probeEvWpApi({ profile: "sync" });
  // Do not log titles, links to individual articles, bodies or any credentials.
  const { sample, ...summary } = result;
  const log = result.ok ? console.log : console.error;
  log("[syncer-v1] EV scheduled read-only probe", {
    trigger: "scheduled", cron: controller.cron,
    scheduledTime: new Date(controller.scheduledTime).toISOString(),
    otherFeedsSkipped: true, ...summary,
  });
}

export default {
  async scheduled(controller, env, ctx) {
    if (isEvCronProbeSlot(controller, env)) {
      ctx.waitUntil(scheduledEvProbe(controller));
      return;
    }
    const utcHour = new Date(controller.scheduledTime).getUTCHours();
    ctx.waitUntil(syncFeedsToD1(env, { forceScotScrape: utcHour === 2 }));
  },

  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/sync" || url.pathname === "/backfill-dec1") {
        const result = await syncFeedsToD1(env, {
          forceScotScrape: url.searchParams.get("forceScotScrape") === "1",
          backfillDec1:
            url.pathname === "/backfill-dec1" ||
            url.searchParams.get("backfillDec1") === "1" ||
            url.searchParams.get("fromDate") === "2026-12-01",
          fromDate: url.searchParams.get("fromDate") || DEFAULT_BACKFILL_FROM_DATE,
        });
        return new Response(JSON.stringify(result, null, 2), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.pathname === "/backfill-ev" || url.pathname === "/backfill-ev/probe") {
        const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body, null, 2), {
          status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
        const probePath = url.pathname === "/backfill-ev/probe";
        const isDryRun = probePath || url.searchParams.has("dryRun");
        const profile = url.searchParams.get("profile") || "light";
        if ((url.searchParams.has("dryRun") && url.searchParams.get("dryRun") !== "1") ||
            (url.searchParams.has("profile") && !isDryRun) ||
            (isDryRun && !["light", "sync"].includes(profile))) {
          return jsonResponse({ ok: false, error: "Use dryRun=1, optionally with profile=light or profile=sync" }, 400);
        }
        if (isDryRun && request.method !== "GET") {
          return jsonResponse({ ok: false, error: "Probe requires GET" }, 405);
        }
        if (isDryRun && url.searchParams.has("after")) {
          return jsonResponse({ ok: false, error: "Probe tests the latest posts or modifiedAfter; after is for imports only" }, 400);
        }
        let afterIso, modifiedAfterIso;
        try {
          modifiedAfterIso = normalizeEvFilter(url.searchParams.get("modifiedAfter"));
          afterIso = normalizeEvFilter(url.searchParams.get("after") ||
            (modifiedAfterIso ? null : "2024-12-21"));
        } catch (err) {
          return jsonResponse({ ok: false, error: err.message }, 400);
        }
        if (isDryRun) {
          const result = await probeEvWpApi({ profile, modifiedAfterIso });
          return jsonResponse(result, result.ok ? 200 : 502);
        }
        let result;
        try {
          result = await syncEnergyVoiceArticlesToD1(env, {
            page: Number.parseInt(url.searchParams.get("page") || "1", 10) || 1,
            perPage: Number.parseInt(url.searchParams.get("perPage") || "40", 10) || 40,
            afterIso, modifiedAfterIso,
          });
        } catch (err) {
          return jsonResponse({ ok: false, error: err.message, errorCode: err.code || "sync_error",
            diagnostic: err.diagnostic || null }, 502);
        }
        return new Response(JSON.stringify(result, null, 2), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("OK");
    } catch (err) {
      return new Response(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }, null, 2),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }
  },
};
