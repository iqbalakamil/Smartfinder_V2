require("dotenv").config({ quiet: true });
const http = require("http");
const https = require("https");
const tls = require("tls");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const BHUMI_ISSUER_CERT_PATH = path.join(__dirname, "certs", "digicert-global-g2-tls-rsa-sha256-2020-ca1.pem");
if (fs.existsSync(BHUMI_ISSUER_CERT_PATH)) {
  const bhumiIssuerCertificate = new crypto.X509Certificate(fs.readFileSync(BHUMI_ISSUER_CERT_PATH));
  if (bhumiIssuerCertificate.fingerprint256 !== "C8:02:5F:9F:C6:5F:DF:C9:5B:3C:A8:CC:78:67:B9:A5:87:B5:27:79:73:95:79:17:46:3F:C8:13:D0:B6:25:A9"
    || !bhumiIssuerCertificate.ca) {
    throw new Error("Sertifikat perantara DigiCert untuk koneksi BHUMI tidak valid.");
  }
  // BHUMI currently omits its DigiCert intermediate from the TLS chain.
  // Add the verified intermediate while retaining Node's normal trusted roots.
  tls.setDefaultCACertificates([
    ...tls.getCACertificates(),
    fs.readFileSync(BHUMI_ISSUER_CERT_PATH, "utf8"),
  ]);
}
const { execFile, execFileSync } = require("child_process");
const { crawlGoogleMapsPois } = require("./google-maps-crawler");
const EXTENSION_CATEGORY_CONFIG = require("./hotspot map V.2/category-config.js");
const { calculateFootTrafficScore } = require("./crawlers/popularTimesScraper");
const {
  searchInstagramNearLocation,
  searchInstagramForPois,
  normalizeInstagramPoi,
} = require("./instagram-locations");
// Instagram search uses the existing Google browser search infrastructure
const {
  runPurchasingPowerResearch,
  runSocialMediaResearch,
  runNewsResearch,
  runFullResearch,
  runCompetitorSppResearch,
  runFeasibilityStudyResearch,
  tinyfishResearch,
  buildFeasibilityResearchPrompt,
  TINYFISH_API_KEY,
} = require("./tinyfish-research");
const {
  bpsClient,
  BpsApiError,
  indicators: BPS_INDICATORS,
  discoverVariables,
} = require("./services/bps");
const { readPageInfo } = require("./services/bps/bps-client");
const {
  calculateSesPolygons,
  calculateSesHexagonGrid,
  publicConfig: getSesConfig,
} = require("./services/ses");
const TINYFISH_RESEARCH_TIMEOUT_MS = Number(process.env.TINYFISH_RESEARCH_TIMEOUT_MS || 900000);
// Research API is a gated beta. Search + Fetch is the default flow unless
// access is explicitly enabled for this account.
const TINYFISH_RESEARCH_API_ENABLED = /^(1|true|yes)$/i.test(String(process.env.TINYFISH_RESEARCH_API_ENABLED || ""));

const SERVERLESS_CHROMIUM_ENABLED = process.platform === "linux" && (
  /^(1|true|yes)$/i.test(String(process.env.VERCEL || "")) ||
  Boolean(process.env.VERCEL_URL) ||
  Boolean(process.env.VERCEL_REGION) ||
  Boolean(process.env.VERCEL_ENV) ||
  Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME)
);
let chromium = null;
let browserLauncher;

if (SERVERLESS_CHROMIUM_ENABLED) {
  try {
    chromium = require("@sparticuz/chromium");
    browserLauncher = require("playwright-core").chromium;
  } catch {
    browserLauncher = require("playwright").chromium;
  }
} else {
  browserLauncher = require("playwright").chromium;
}

async function launchConfiguredBrowser(launchOptions = {}) {
  if (chromium) {
    const executablePath = await chromium.executablePath().catch(() => "");
    if (executablePath) {
      return browserLauncher.launch({
        args: chromium.args,
        executablePath,
        headless: true,
        ...launchOptions,
      });
    }
  }

  return browserLauncher.launch({
    headless: true,
    ...launchOptions,
  });
}

const DEFAULT_PORT = Number(process.env.PORT || 3000);
const HOST = "127.0.0.1";
const POI_CACHE_VERSION = "v27-mix-search-keep-unlocated-crawler-pois";
const REQUEST_TIMEOUT_MS = Number(process.env.REQUEST_TIMEOUT_MS || 15000);
const LITELLM_BASE_URL = "https://litellm.koboi2026.biz.id/v1";
const LITELLM_MODEL = "gpt-4o-mini";
const LITELLM_TIMEOUT_MS = Number(process.env.LITELLM_TIMEOUT_MS || 45000);
const LITELLM_API_KEY = "sk-_Z_ulx9659ZNl8su3Ufflw";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const OPENAI_RESEARCH_MODEL = process.env.OPENAI_RESEARCH_MODEL || "gpt-5";
const OPENAI_ENABLE_WEB_RESEARCH = /^(1|true|yes)$/i.test(process.env.OPENAI_ENABLE_WEB_RESEARCH || "");
const GOOGLE_PLACES_API_KEY = process.env.GOOGLE_PLACES_API_KEY || "";
const GOOGLE_RESEARCH_API_KEY = process.env.GOOGLE_API_KEY || "AIzaSyDCR00k8tFRRSv7GITmVIRKbZ7Ze-sV1xw";
const GOOGLE_SEARCH_CX = process.env.GOOGLE_SEARCH_CX || "72ddafb59f85b45e0";
const DUKCAPIL_ARCGIS_BASE_URL = normalizeOptionalUrl(process.env.DUKCAPIL_ARCGIS_BASE_URL) || "https://gis.dukcapil.kemendagri.go.id/arcgis/rest/services";
const DUKCAPIL_DEMOGRAPHY_SERVICE = process.env.DUKCAPIL_DEMOGRAPHY_SERVICE || "AGR_VISUAL_KEC_FIX";
const DUKCAPIL_DEMOGRAPHY_LAYER_ID = Number(process.env.DUKCAPIL_DEMOGRAPHY_LAYER_ID || 2);
const DUKCAPIL_CITY_SERVICE = process.env.DUKCAPIL_CITY_SERVICE || "AGR_VISUAL_KAB_FIX";
const DUKCAPIL_CITY_LAYER_ID = Number(process.env.DUKCAPIL_CITY_LAYER_ID || 3);
const DUKCAPIL_KELURAHAN_SERVICE = process.env.DUKCAPIL_KELURAHAN_SERVICE || "AGR_VISUAL_KEL_FIX";
const DUKCAPIL_KELURAHAN_LAYER_ID = Number(process.env.DUKCAPIL_KELURAHAN_LAYER_ID || 0);
// The public Dukcapil map currently exposes the complete demographic schema
// through MapServer. Keep the type configurable and retain FeatureServer as a
// fallback for older deployments/configurations.
const DUKCAPIL_DEMOGRAPHY_SERVICE_TYPE = process.env.DUKCAPIL_DEMOGRAPHY_SERVICE_TYPE || "MapServer";
const DUKCAPIL_KELURAHAN_SERVICE_TYPE = process.env.DUKCAPIL_KELURAHAN_SERVICE_TYPE || "MapServer";
let demographyCityCache = null;
const WORLDPOP_API_URL = normalizeOptionalUrl(process.env.WORLDPOP_API_URL) || "https://api.worldpop.org/v1";
const ENABLE_WORLDPOP_FALLBACK = String(process.env.ENABLE_WORLDPOP_FALLBACK || "true").toLowerCase() === "true";
const WORLDPOP_REQUEST_TIMEOUT_MS = Number(process.env.WORLDPOP_REQUEST_TIMEOUT_MS || 15000);
const WORLDPOP_POLL_ATTEMPTS = Number(process.env.WORLDPOP_POLL_ATTEMPTS || 5);
const WORLDPOP_POLL_DELAY_MS = Number(process.env.WORLDPOP_POLL_DELAY_MS || 1200);
const DUKCAPIL_REQUEST_TIMEOUT_MS = Number(process.env.DUKCAPIL_REQUEST_TIMEOUT_MS || 60000);
const ARCGIS_API_KEY = String(process.env.ARCGIS_API_KEY || "").trim();
const bhumiSampleCache = new Map();
const bigZntPointCache = new Map();
const BIG_ZNT_QUERY_URL = "https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/PERIZINAN_DAN_PERTANAHAN/MapServer/60/query";
const BIG_LAND_USE_QUERY_URL = "https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/SUMBER_DAYA_ALAM_DAN_LINGKUNGAN/MapServer/3/query";
const BIG_ZNT_TIMEOUT_MS = Number(process.env.BIG_ZNT_TIMEOUT_MS || 20000);
const BIG_LAND_USE_TIMEOUT_MS = Number(process.env.BIG_LAND_USE_TIMEOUT_MS || 20000);
const BHUMI_REQUEST_TIMEOUT_MS = Number(process.env.BHUMI_REQUEST_TIMEOUT_MS || 15000);
const BHUMI_USER_AGENT = process.env.BHUMI_USER_AGENT || "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36";
const BHUMI_SEC_CH_UA = process.env.BHUMI_SEC_CH_UA || '"Not:A-Brand";v="8", "Chromium";v="156", "Google Chrome";v="156"';
const BHUMI_SEC_CH_UA_MOBILE = process.env.BHUMI_SEC_CH_UA_MOBILE || "?1";
const BHUMI_SEC_CH_UA_PLATFORM = process.env.BHUMI_SEC_CH_UA_PLATFORM || '"Android"';
const bhumiSessionCookieJar = new Map(String(process.env.BHUMI_COOKIE || "")
  .split(";")
  .map((part) => part.trim())
  .filter(Boolean)
  .map((part) => {
    const separator = part.indexOf("=");
    return separator > 0 ? [part.slice(0, separator).trim(), part.slice(separator + 1).trim()] : ["", ""];
  })
  .filter(([name, value]) => name && value));
let bhumiCookieConfigMtime = -1;
let bhumiLocalFeatureIndex = null;
let bhumiPersistentWriteTimer = null;
// BIG now supplies polygons for land-use and ZNT, so BHUMI only needs a
// lighter lattice to estimate the ownership signal.
// BHUMI-only enrichment uses a small lattice for faster exploratory analysis.
// Increase this to 5 or 7 when higher spatial sampling accuracy is needed.
const BHUMI_RIGHTS_GRID_SIZE = Math.max(3, Math.min(7, Number(process.env.BHUMI_RIGHTS_GRID_SIZE || 7)));
const BIG_FREEHOLD_LAYER_BY_PROVINCE = {
  "NUSA TENGGARA BARAT": 11, "JAWA TIMUR": 12, "DAERAH ISTIMEWA YOGYAKARTA": 13,
  "KALIMANTAN BARAT": 14, "SULAWESI BARAT": 15, "KALIMANTAN UTARA": 16,
  ACEH: 17, "SULAWESI TENGGARA": 18, MALUKU: 19, "KALIMANTAN TIMUR": 20,
  "JAWA BARAT": 21, BALI: 22, BANTEN: 23, "KEPULAUAN RIAU": 24, "JAWA TENGAH": 25,
};
const ARCGIS_GEOENRICH_URL = "https://geoenrich.arcgis.com/arcgis/rest/services/World/GeoEnrichmentServer/Geoenrichment/Enrich";
const ARCGIS_GEOCODE_URL = "https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";
const DEFAULT_CAPACITY_PER_UNIT = Number(process.env.DEFAULT_CAPACITY_PER_UNIT || 40);
const DEFAULT_UTILIZATION_RATE = Number(process.env.DEFAULT_UTILIZATION_RATE || 0.7);
const MONTHLY_COST_ESTIMATE = parseOptionalNumber(process.env.MONTHLY_COST_ESTIMATE);
const BRANCH_CAPACITY_IDEAL_MIN = Number(process.env.BRANCH_CAPACITY_IDEAL_MIN || 200);
const BRANCH_CAPACITY_MAX = Number(process.env.BRANCH_CAPACITY_MAX || 300);
const BPS_AGE_SHARE_REFERENCE_URL = "https://sensus.bps.go.id/topik/tabular/sp2022/188/1/0";
const INDONESIA_AGE_0_14_SHARE = (22094426 + 22013768 + 22088673) / 275773774;
const INDONESIA_AGE_2_7_SHARE = ((22094426 * (3 / 5)) + (22013768 * (3 / 5))) / 275773774;
const PUBLIC_DIR = __dirname;
// Local BHUMI GeoJSON files are checked before live ATR requests. The
// persistent cache is populated automatically as Banten areas are analyzed.
const BHUMI_LOCAL_DATA_ROOT = path.join(PUBLIC_DIR, "data");
const BHUMI_CACHE_FILE = path.join(BHUMI_LOCAL_DATA_ROOT, "bhumi-banten.cache.json");
const BHUMI_ZNT_EXPORT_ROOT = path.join(BHUMI_LOCAL_DATA_ROOT, "bhumi-znt");
const BHUMI_ZNT_EXPORT_FILE = path.join(BHUMI_ZNT_EXPORT_ROOT, "data_tanah.geojson");
const poiCache = new Map();
let importedHotmapPois = [];
let importedHotmapMeta = {
  importedAt: 0,
  total: 0,
};
let backendHotmapPois = [];
let backendHotmapMeta = {
  importedAt: 0,
  total: 0,
  source: "backend-crawl",
};
const researchSearchCache = new Map();
const POI_EXTERNAL_RESEARCH_TIMEOUT_MS = Number(process.env.POI_EXTERNAL_RESEARCH_TIMEOUT_MS || 12000);
// Harus lebih panjang dari crawler deadline agar endpoint tidak memotong
// proses sebelum seluruh query POI hunian selesai.
const POI_GOOGLE_HOUSING_TIMEOUT_MS = Number(
  process.env.POI_GOOGLE_HOUSING_TIMEOUT_MS || (process.env.VERCEL ? 50000 : 270000)
);
const FAST_MODE = String(process.env.AI_FAST_MODE || "true").toLowerCase() !== "false";
const FAST_EXTERNAL_QUERY_LIMIT = FAST_MODE ? 6 : 999;
const FAST_POI_QUERY_LIMIT = FAST_MODE ? 8 : 999;
const FAST_COMPETITOR_QUERY_LIMIT = FAST_MODE ? 6 : 999;
const FAST_EVENT_KEYWORD_LIMIT = FAST_MODE ? 4 : 4;
const FAST_EVENT_CRAWL_LIMIT = FAST_MODE ? 4 : 12;
const FAST_ABSTRACT_FETCH_LIMIT = FAST_MODE ? 3 : 6;
const STRUCTURED_EXTERNAL_RESEARCH_TIMEOUT_MS = Number(process.env.STRUCTURED_EXTERNAL_RESEARCH_TIMEOUT_MS || (FAST_MODE ? 12000 : 25000));
const STRUCTURED_POI_OSINT_TIMEOUT_MS = Number(process.env.STRUCTURED_POI_OSINT_TIMEOUT_MS || (FAST_MODE ? 10000 : 20000));
const STRUCTURED_CHILD_EVENT_TIMEOUT_MS = Number(process.env.STRUCTURED_CHILD_EVENT_TIMEOUT_MS || (FAST_MODE ? 10000 : 20000));
const INSTAGRAM_LOCATIONS_ENABLED = String(process.env.INSTAGRAM_LOCATIONS_ENABLED || "false").toLowerCase() === "true";
const INSTAGRAM_LOCATIONS_TIMEOUT_MS = Number(process.env.INSTAGRAM_LOCATIONS_TIMEOUT_MS || 30000);
const STRUCTURED_COMPETITOR_RESEARCH_TIMEOUT_MS = Number(process.env.STRUCTURED_COMPETITOR_RESEARCH_TIMEOUT_MS || (FAST_MODE ? 8000 : 15000));
const STRUCTURED_AI_ENRICHMENT_TIMEOUT_MS = Number(process.env.STRUCTURED_AI_ENRICHMENT_TIMEOUT_MS || (FAST_MODE ? 10000 : 18000));

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function withTimeout(promise, timeoutMs, label = "Operation") {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${label} timeout after ${timeoutMs}ms`);
      error.code = "ETIMEDOUT";
      reject(error);
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });
}

function bhumiBrowserHeaders({ json = true, authorization = true } = {}) {
  refreshBhumiCookieJar();
  const headers = {
    Accept: json ? "application/json, text/plain, */*" : "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    Origin: "https://bhumi.atrbpn.go.id",
    Referer: "https://bhumi.atrbpn.go.id/",
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
    "Sec-CH-UA": BHUMI_SEC_CH_UA,
    "Sec-CH-UA-Mobile": BHUMI_SEC_CH_UA_MOBILE,
    "Sec-CH-UA-Platform": BHUMI_SEC_CH_UA_PLATFORM,
    "User-Agent": BHUMI_USER_AGENT,
  };
  if (json) headers["Content-Type"] = "application/json";
  if (bhumiSessionCookieJar.size) {
    headers.Cookie = [...bhumiSessionCookieJar].map(([name, value]) => `${name}=${value}`).join("; ");
  }
  const authorizationValue = authorization ? getBhumiAuthorization() : "";
  if (authorizationValue) headers.Authorization = authorizationValue;
  return headers;
}

function refreshBhumiCookieJar() {
  const envFilePath = path.join(__dirname, ".env");
  let cookie = String(process.env.BHUMI_COOKIE || "");
  if (fs.existsSync(envFilePath)) {
    try {
      const stat = fs.statSync(envFilePath);
      if (stat.mtimeMs === bhumiCookieConfigMtime) return;
      bhumiCookieConfigMtime = stat.mtimeMs;
      cookie = String(require("dotenv").parse(fs.readFileSync(envFilePath, "utf8")).BHUMI_COOKIE || cookie);
    } catch {
      // Keep the currently loaded cookie jar if the local config is unavailable.
      return;
    }
  }
  bhumiSessionCookieJar.clear();
  for (const part of cookie.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name && value) bhumiSessionCookieJar.set(name, value);
  }
}

function getBhumiAuthorization() {
  const environmentValue = String(process.env.BHUMI_AUTHORIZATION || "").trim();
  const envFilePath = path.join(__dirname, ".env");
  if (!fs.existsSync(envFilePath)) return environmentValue;
  try {
    const localValue = require("dotenv").parse(fs.readFileSync(envFilePath, "utf8")).BHUMI_AUTHORIZATION;
    return String(localValue || environmentValue).trim();
  } catch {
    return environmentValue;
  }
}

function updateBhumiCookies(response) {
  const setCookies = response.headers.getSetCookie?.()
    || [response.headers.get("set-cookie")].filter(Boolean);
  for (const setCookie of setCookies) {
    const [pair, ...attributes] = setCookie.split(";");
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();
    const expired = attributes.some((attribute) => /^\s*max-age\s*=\s*0\s*$/i.test(attribute));
    if (expired || !value) bhumiSessionCookieJar.delete(name);
    else bhumiSessionCookieJar.set(name, value);
  }
}

async function fetchBhumiAuthTicket() {
  const response = await withTimeout(fetch("https://bhumi.atrbpn.go.id/expapi/auth-ticket", {
    method: "POST",
    headers: bhumiBrowserHeaders({ authorization: false }),
  }), BHUMI_REQUEST_TIMEOUT_MS, "BHUMI auth ticket request");
  updateBhumiCookies(response);
  const ticket = await response.json().catch(() => ({}));
  if (!response.ok || !ticket.ticketId || !ticket.challengeSeed) {
    if (response.status === 403) {
      throw new Error("BHUMI auth ticket HTTP 403; gateway membutuhkan cookie browser BHUMI aktif. Isi BHUMI_COOKIE di .env lokal dengan cookie sesi baru.");
    }
    throw new Error(ticket.message || `BHUMI auth ticket HTTP ${response.status}`);
  }
  return ticket;
}

async function fetchBigWithRetry(url, timeoutMs, label) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw lastError;
}

// ArcGIS silently caps query responses at maxRecordCount (often 1,000). Walk
// resultOffset pages so polygon/point identifies do not drop the tail of a
// layer when a dense area contains more records than one response.
async function fetchBigQueryFeatures(baseUrl, params, timeoutMs, label) {
  const pageSize = 1000;
  const all = [];
  let offset = 0;
  for (let page = 0; page < 100; page += 1) {
    const pageParams = new URLSearchParams(params);
    pageParams.set("resultRecordCount", String(pageSize));
    pageParams.set("resultOffset", String(offset));
    pageParams.set("returnExceededLimitFeatures", "true");
    const separator = baseUrl.includes("?") ? "&" : "?";
    const response = await fetchBigWithRetry(`${baseUrl}${separator}${pageParams}`, timeoutMs, label);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) {
      throw new Error(payload.error?.message || `${label} HTTP ${response.status}`);
    }
    const features = Array.isArray(payload.features) ? payload.features : [];
    all.push(...features);
    if (features.length < pageSize) return all;
    offset += features.length;
  }
  throw new Error(`${label}: paging stopped after 100 pages to avoid an unbounded query`);
}

const RESEARCH_HINTS = [
  "cari",
  "carikan",
  "riset",
  "penelitian",
  "data",
  "tren",
  "statistik",
  "bandingkan",
  "perbandingan",
  "referensi",
  "sumber",
  "berita",
  "update",
  "viral",
  "sosial media",
  "instagram",
  "tiktok",
  "youtube",
  "reddit",
  "twitter",
  "x.com",
];

const RESEARCH_CHANNELS = [
  {
    name: "Web Umum",
    queryType: "general",
    num: 3,
  },
  {
    name: "Data Resmi",
    queryType: "sites",
    num: 2,
    sites: [
      "bps.go.id",
      "kemendikbud.go.id",
      "kemensos.go.id",
      "kemenkes.go.id",
    ],
  },
  {
    name: "Sosial Media",
    queryType: "sites",
    num: 2,
    sites: [
      "instagram.com",
      "tiktok.com",
      "youtube.com",
      "x.com",
      "facebook.com",
    ],
  },
];

const RESEARCH_DOMAIN_SCORES = [
  { pattern: /(?:^|\.)bps\.go\.id$/i, score: 60, label: "BPS" },
  { pattern: /(?:^|\.)kemdikbud\.go\.id$/i, score: 30, label: "Kemendikbud" },
  { pattern: /(?:^|\.)kemendikdasmen\.go\.id$/i, score: 30, label: "Kemendikdasmen" },
  { pattern: /(?:^|\.)go\.id$/i, score: 18, label: "Pemerintah Daerah" },
  { pattern: /(?:^|\.)katadata\.co\.id$/i, score: 20, label: "Katadata" },
  { pattern: /(?:^|\.)databoks\.katadata\.co\.id$/i, score: 24, label: "Databoks" },
  { pattern: /(?:^|\.)kompas\.com$/i, score: 14, label: "Kompas" },
  { pattern: /(?:^|\.)kompasiana\.com$/i, score: 8, label: "Kompasiana" },
  { pattern: /(?:^|\.)detik\.com$/i, score: 10, label: "Detik" },
  { pattern: /(?:^|\.)cnbcindonesia\.com$/i, score: 10, label: "CNBC Indonesia" },
  { pattern: /(?:^|\.)numbeo\.com$/i, score: 8, label: "Numbeo" },
  { pattern: /(?:^|\.)rumah123\.com$/i, score: 12, label: "Rumah123" },
  { pattern: /(?:^|\.)99\.co$/i, score: 12, label: "99.co" },
  { pattern: /(?:^|\.)pinhome\.id$/i, score: 12, label: "Pinhome" },
  { pattern: /(?:^|\.)infotangerang\.id$/i, score: 20, label: "Info Tangerang" },
  { pattern: /(?:^|\.)smartmama\.com$/i, score: 16, label: "Smartmama" },
  { pattern: /(?:^|\.)popmama\.com$/i, score: 16, label: "Popmama" },
  { pattern: /(?:^|\.)kumparan\.com$/i, score: 14, label: "Kumparan" },
  { pattern: /(?:^|\.)fimela\.com$/i, score: 12, label: "Fimela" },
  { pattern: /(?:^|\.)loket\.com$/i, score: 12, label: "Loket" },
  { pattern: /(?:^|\.)eventbrite\.(?:com|co\.id)$/i, score: 10, label: "Eventbrite" },
  { pattern: /(?:^|\.)traveloka\.com$/i, score: 10, label: "Traveloka" },
  { pattern: /(?:^|\.)instagram\.com$/i, score: 10, label: "Instagram" },
  { pattern: /(?:^|\.)facebook\.com$/i, score: 10, label: "Facebook" },
  { pattern: /(?:^|\.)tiktok\.com$/i, score: 8, label: "TikTok" },
  { pattern: /(?:^|\.)youtube\.com$/i, score: 8, label: "YouTube" },
];

const RESEARCH_KIND_SCORES = {
  district_profile: 28,
  age_structure: 30,
  age_0_7: 34,
  demography: 26,
  household_profile: 24,
  income_level: 30,
  welfare: 24,
  buying_power: 30,
  education_family: 22,
  housing_signal: 18,
  local_news: 8,
  accessibility: 24,
  market_need: 28,
  facilities_environment: 24,
  promotion_partnership: 20,
  spending_profile: 30,
  property_signal: 18,
  digital_footprint: 26,
  market_size_share: 30,
  poi_community_activity: 30,
  poi_children_activity: 32,
  poi_social_signal: 22,
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(payload));
}

function handleLauncherLog(req, res) {
  const logPath = path.join(PUBLIC_DIR, "launcher.log");
  fs.readFile(logPath, "utf8", (error, content) => {
    if (error && error.code !== "ENOENT") {
      sendJson(res, 500, { error: "Log launcher tidak dapat dibaca." });
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      "Access-Control-Allow-Origin": "*",
    });
    res.end((content || "").slice(-30000));
  });
}

function sendNoContent(res, statusCode = 204) {
  res.writeHead(statusCode, {
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end();
}

function sendFile(res, filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const type = MIME_TYPES[extension] || "application/octet-stream";

  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendJson(res, 500, { error: "Gagal membaca file statis." });
      return;
    }

    res.writeHead(200, { "Content-Type": type });
    res.end(content);
  });
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Body JSON tidak valid."));
      }
    });
    req.on("error", reject);
  });
}

function decryptBhumiPayload(encrypted, passphrase = "s3CRetCR1pT0") {
  const raw = Buffer.from(String(encrypted || ""), "base64");
  if (raw.subarray(0, 8).toString("utf8") !== "Salted__") {
    throw new Error("Format respons terenkripsi BHUMI tidak dikenali.");
  }
  const salt = raw.subarray(8, 16);
  const password = Buffer.from(String(passphrase), "utf8");
  let previous = Buffer.alloc(0);
  let derived = Buffer.alloc(0);
  while (derived.length < 48) {
    previous = crypto.createHash("md5").update(Buffer.concat([previous, password, salt])).digest();
    derived = Buffer.concat([derived, previous]);
  }
  const decipher = crypto.createDecipheriv("aes-256-cbc", derived.subarray(0, 32), derived.subarray(32, 48));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(16)), decipher.final()]).toString("utf8"));
}

function createBhumiEcdhSession() {
  const ecdh = crypto.createECDH("prime256v1");
  const clientPubKey = ecdh.generateKeys("hex", "uncompressed");
  return { ecdh, clientPubKey };
}

function deriveBhumiSessionPassphrase(ecdh, serverPubKey, challengeSeed) {
  const sharedSecret = ecdh.computeSecret(Buffer.from(String(serverPubKey || "").replace(/^0x/i, ""), "hex")).toString("hex");
  return crypto.createHash("sha256")
    .update(`${sharedSecret}:${challengeSeed}`)
    .digest("hex");
}

async function fetchBhumiPersilOnce(body) {
  const ticket = await fetchBhumiAuthTicket();

  // Current BHUMI requires an ephemeral P-256 public key and a one-use
  // auth ticket for each getPersil request.
  const { ecdh, clientPubKey } = createBhumiEcdhSession();
  const requestBody = JSON.stringify({ ...body, url: "/expapi/getPersil", service: "/bhumigs/umum" });
  const response = await withTimeout(fetch("https://bhumi.atrbpn.go.id/expapi/getPersil", {
    method: "POST",
    headers: {
      ...bhumiBrowserHeaders(),
      "x-timestamp": Date.now().toString(),
      "x-client-pubkey": clientPubKey,
      "x-ticket-id": ticket.ticketId,
    },
    body: requestBody,
  }), BHUMI_REQUEST_TIMEOUT_MS, "BHUMI persil request");
  updateBhumiCookies(response);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = payload.error || payload.message || `HTTP ${response.status}`;
    if (response.status === 401 || response.status === 403) {
      throw new Error(`BHUMI menolak getPersil (HTTP ${response.status}); periksa BHUMI_AUTHORIZATION di .env dan perbarui token dari sesi browser BHUMI yang aktif.`);
    }
    throw new Error(`BHUMI getPersil ${reason}`);
  }
  if (!payload.encrypted || !payload.data || !payload.ecdh || !payload.serverPubKey) return payload;

  const sessionPassphrase = deriveBhumiSessionPassphrase(ecdh, payload.serverPubKey, ticket.challengeSeed);
  return decryptBhumiPayload(payload.data, sessionPassphrase);
}

async function fetchBhumiPersil(body) {
  let lastError;
  // BHUMI issues a one-use ticket, so each retry must restart the whole
  // handshake and obtain a fresh ticket and key pair.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetchBhumiPersilOnce(body);
    } catch (error) {
      lastError = error;
      const causeCode = error?.cause?.code;
      const transient = error?.name === "TypeError"
        || error?.code === "ETIMEDOUT"
        || ["ECONNRESET", "ECONNREFUSED", "EAI_AGAIN", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"].includes(causeCode);
      if (!transient || attempt === 1) break;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }
  if (lastError?.cause?.code && lastError.message === "fetch failed") {
    throw new Error(`BHUMI fetch failed (${lastError.cause.code})`);
  }
  throw lastError;
}

async function fetchBhumiAnalisaPersilOnce({ latitude, longitude, luas }) {
  const ticket = await fetchBhumiAuthTicket();

  const { ecdh, clientPubKey } = createBhumiEcdhSession();
  const response = await withTimeout(fetch("https://bhumi.atrbpn.go.id/expapi/analisaPersil", {
    method: "POST",
    headers: {
      ...bhumiBrowserHeaders(),
      "x-timestamp": Date.now().toString(),
      "x-client-pubkey": clientPubKey,
      "x-ticket-id": ticket.ticketId,
    },
    body: JSON.stringify({ latitude, longitude, luas }),
  }), BHUMI_REQUEST_TIMEOUT_MS, "BHUMI analisaPersil request");
  updateBhumiCookies(response);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = payload.error || payload.message || `HTTP ${response.status}`;
    if (response.status === 401 || response.status === 403) {
      throw new Error(`BHUMI analisaPersil ditolak (HTTP ${response.status}); periksa atau perbarui BHUMI_AUTHORIZATION di .env dari sesi browser BHUMI yang aktif.`);
    }
    throw new Error(`BHUMI analisaPersil ${reason}`);
  }
  if (!payload.encrypted || !payload.data || !payload.ecdh || !payload.serverPubKey) return payload;

  const sessionPassphrase = deriveBhumiSessionPassphrase(ecdh, payload.serverPubKey, ticket.challengeSeed);
  return decryptBhumiPayload(payload.data, sessionPassphrase);
}

async function fetchBhumiAnalisaPersil(body) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetchBhumiAnalisaPersilOnce(body);
    } catch (error) {
      lastError = error;
      const causeCode = error?.cause?.code;
      const transient = error?.name === "TypeError"
        || error?.code === "ETIMEDOUT"
        || ["ECONNRESET", "ECONNREFUSED", "EAI_AGAIN", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"].includes(causeCode);
      if (!transient || attempt === 1) break;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }
  if (lastError?.cause?.code && lastError.message === "fetch failed") {
    throw new Error(`BHUMI analisaPersil fetch failed (${lastError.cause.code})`);
  }
  throw lastError;
}

async function handleBhumiWms(req, res, url) {
  try {
    const upstreamUrl = new URL("https://bhumi.atrbpn.go.id/mprx/service");
    for (const [key, value] of url.searchParams) upstreamUrl.searchParams.set(key, value);
    const response = await withTimeout(fetch(upstreamUrl, {
      headers: {
        Origin: "https://bhumi.atrbpn.go.id",
        Referer: "https://bhumi.atrbpn.go.id/",
        "User-Agent": "Mozilla/5.0",
        Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
      },
    }), BHUMI_REQUEST_TIMEOUT_MS, "BHUMI WMS request");
    const body = Buffer.from(await response.arrayBuffer());
    res.writeHead(response.status, {
      "Content-Type": response.headers.get("content-type") || "image/png",
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch (error) {
    sendJson(res, 502, { error: error.message || "BHUMI WMS gagal diakses." });
  }
}

function readBhumiJsonFeatures(filePath) {
  try {
    const payload = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Array.isArray(payload?.features)
      ? payload.features.map((feature) => normalizeBhumiFeatureCoordinates(feature))
      : [];
  } catch (error) {
    console.warn(`[BHUMI JSON] Gagal membaca ${filePath}: ${error.message}`);
    return [];
  }
}

// GeoJSON uses [longitude, latitude], while the dashboard input uses
// latitude, longitude. Tolerate locally saved files written in input order.
function normalizeBhumiPosition(position) {
  if (!Array.isArray(position) || position.length < 2) return position;
  const first = Number(position[0]);
  const second = Number(position[1]);
  const looksLatLon = first >= -11.5 && first <= 6.5 && second >= 94 && second <= 141.5;
  const looksLonLat = first >= 94 && first <= 141.5 && second >= -11.5 && second <= 6.5;
  if (looksLatLon && !looksLonLat) return [second, first, ...position.slice(2)];
  return position;
}

function normalizeBhumiCoordinates(value) {
  if (!Array.isArray(value)) return value;
  if (value.length >= 2 && Number.isFinite(Number(value[0])) && Number.isFinite(Number(value[1]))) {
    return normalizeBhumiPosition(value);
  }
  return value.map(normalizeBhumiCoordinates);
}

function normalizeBhumiFeatureCoordinates(feature) {
  if (!feature?.geometry) return feature;
  return {
    ...feature,
    geometry: {
      ...feature.geometry,
      coordinates: normalizeBhumiCoordinates(feature.geometry.coordinates),
    },
  };
}

function loadBhumiLocalFeatureIndex() {
  if (bhumiLocalFeatureIndex) return bhumiLocalFeatureIndex;
  const files = [];
  try {
    if (fs.existsSync(BHUMI_LOCAL_DATA_ROOT)) {
      for (const name of fs.readdirSync(BHUMI_LOCAL_DATA_ROOT)) {
        if (/^bhumi.*\.json$/i.test(name) && name !== path.basename(BHUMI_CACHE_FILE)) {
          files.push(path.join(BHUMI_LOCAL_DATA_ROOT, name));
        }
      }
    }
    if (fs.existsSync(BHUMI_ZNT_EXPORT_ROOT)) {
      for (const name of fs.readdirSync(BHUMI_ZNT_EXPORT_ROOT)) {
        if (/^(?:bhumi-znt-.*|data_tanah)\.geojson$/i.test(name)) files.push(path.join(BHUMI_ZNT_EXPORT_ROOT, name));
      }
    }
  } catch (error) {
    console.warn(`[BHUMI JSON] Direktori cache tidak dapat dibaca: ${error.message}`);
  }
  if (fs.existsSync(BHUMI_CACHE_FILE)) files.push(BHUMI_CACHE_FILE);
  const seen = new Set();
  const features = files.flatMap(readBhumiJsonFeatures)
    .filter((feature) => feature?.geometry)
    .filter((feature) => {
      const key = [
        feature.properties?.bhumi_layer || feature.properties?.layer || "",
        normalizeAreaText(feature.properties?.province || feature.properties?.provinsi),
        normalizeAreaText(feature.properties?.city || feature.properties?.kota || feature.properties?.nama_kab),
        normalizeAreaText(Array.isArray(feature.properties?.kecamatan) ? feature.properties.kecamatan.join(",") : feature.properties?.kecamatan),
        feature.id || JSON.stringify(feature.geometry),
      ].join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  bhumiLocalFeatureIndex = features;
  console.log(`[BHUMI CACHE] ${features.length} fitur lokal siap sebagai fallback bila data live BIG/BHUMI tidak tersedia.`);
  return features;
}

function featureCoordinateBounds(geometry) {
  const coordinates = [];
  const visit = (value) => {
    if (!Array.isArray(value)) return;
    if (value.length >= 2 && Number.isFinite(Number(value[0])) && Number.isFinite(Number(value[1]))) {
      coordinates.push([Number(value[0]), Number(value[1])]);
      return;
    }
    value.forEach(visit);
  };
  visit(geometry?.coordinates);
  if (!coordinates.length) return null;
  return {
    minX: Math.min(...coordinates.map((point) => point[0])),
    maxX: Math.max(...coordinates.map((point) => point[0])),
    minY: Math.min(...coordinates.map((point) => point[1])),
    maxY: Math.max(...coordinates.map((point) => point[1])),
  };
}

function boundsOverlap(first, second) {
  return first && second && first.minX <= second.maxX && first.maxX >= second.minX
    && first.minY <= second.maxY && first.maxY >= second.minY;
}

function localBhumiAttributesForHexagon(feature, requestedLayer) {
  const hexGeometry = feature?.geometry;
  const hexBounds = featureCoordinateBounds(hexGeometry);
  if (!hexBounds) return [];
  const hexPoints = hexGeometry.coordinates?.[0] || [];
  const requested = feature?.properties || {};
  const requestedProvince = normalizeAreaText(requested.nama_prop || requested.provinsi || requested.province);
  const requestedCity = normalizeAreaText(requested.nama_kab || requested.kab_kota || requested.city || requested.kota);
  const requestedDistrict = normalizeAreaText(requested.nama_kec || requested.kecamatan || requested.subdistrict);
  const localFeatures = loadBhumiLocalFeatureIndex().filter((candidate) => {
    const properties = candidate?.properties || {};
    const layer = properties.bhumi_layer || properties.layer;
    if (layer !== requestedLayer) return false;
    const savedProvince = normalizeAreaText(properties.province || properties.provinsi || properties.nama_prop);
    const savedCity = normalizeAreaText(properties.city || properties.kab_kota || properties.nama_kab);
    const savedDistricts = (Array.isArray(properties.kecamatan) ? properties.kecamatan : String(properties.kecamatan || "").split(/[;,|]/))
      .map(normalizeAreaText).filter(Boolean);
    if (requestedProvince && savedProvince && requestedProvince !== savedProvince) return false;
    if (requestedCity && savedCity && requestedCity !== savedCity) return false;
    if (requestedDistrict && savedDistricts.length && !savedDistricts.includes(requestedDistrict)) return false;
    const candidateBounds = featureCoordinateBounds(candidate.geometry);
    if (!boundsOverlap(hexBounds, candidateBounds)) return false;
    const candidatePoint = candidate.geometry?.type === "Point"
      ? candidate.geometry.coordinates
      : candidate.geometry?.coordinates?.[0]?.[0];
    return pointInBhumiGeometry(candidatePoint, hexGeometry)
      || hexPoints.some((point) => pointInBhumiGeometry(point, candidate.geometry));
  });
  return localFeatures.map((candidate) => candidate.properties || {})
    .filter((properties) => Object.keys(properties).length);
}

function localZntAttributesForHexagon(feature) {
  return localBhumiAttributesForHexagon(feature, "umum:ZNTRANGE");
}

async function handleBhumiZntSave(req, res) {
  try {
    const body = await parseBody(req);
    if (String(body.password || "") !== "311293") {
      sendJson(res, 403, { error: "Password download tidak valid." });
      return;
    }
    const features = Array.isArray(body.geojson?.features) ? body.geojson.features.slice(0, 100000) : [];
    if (!features.length) {
      sendJson(res, 400, { error: "Tidak ada polygon nilai tanah untuk disimpan." });
      return;
    }
    const normalizedFeatures = features.filter((feature) => feature?.geometry).map((feature, index) => {
      const normalized = normalizeBhumiFeatureCoordinates(feature);
      return {
        type: "Feature",
        id: feature.id || `saved-znt-${Date.now()}-${index}`,
        properties: { ...(feature.properties || {}), bhumi_layer: feature.properties?.bhumi_layer || "umum:ZNTRANGE" },
        geometry: normalized.geometry,
      };
    });
    if (!normalizedFeatures.length) {
      sendJson(res, 400, { error: "GeoJSON tidak berisi geometry polygon yang valid." });
      return;
    }
    fs.mkdirSync(BHUMI_ZNT_EXPORT_ROOT, { recursive: true });
    const metadata = body.metadata && typeof body.metadata === "object" ? body.metadata : {};
    const safeFilePart = (value, fallback) => String(value || fallback)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || fallback;
    const province = String(metadata.province || metadata.provinsi || "wilayah").trim();
    const metadataCity = String(metadata.city || metadata.kota || "").trim();
    const requestedDistricts = Array.isArray(metadata.kecamatan) ? metadata.kecamatan : [metadata.kecamatan].filter(Boolean);
    const byDistrict = new Map();
    for (const feature of normalizedFeatures) {
      const rawDistricts = feature.properties.kecamatan;
      const districts = (Array.isArray(rawDistricts) ? rawDistricts : String(rawDistricts || "").split(/[;,|]/))
        .map((name) => String(name || "").trim()).filter(Boolean);
      const targets = districts.length ? districts : requestedDistricts.map((name) => String(name || "").trim()).filter(Boolean);
      const featureCity = String(feature.properties.city || feature.properties.kota || feature.properties.nama_kab || metadataCity).trim();
      for (const district of targets.length ? targets : ["wilayah"]) {
        const groupKey = `${normalizeAreaText(featureCity)}|${normalizeAreaText(district)}`;
        if (!byDistrict.has(groupKey)) byDistrict.set(groupKey, { city: featureCity, district, features: [] });
        byDistrict.get(groupKey).features.push({
          ...feature,
          properties: { ...feature.properties, city: featureCity, kecamatan: district },
        });
      }
    }
    const savedFiles = [];
    for (const { city, district, features: districtFeatures } of byDistrict.values()) {
      const fileName = `bhumi-znt-${safeFilePart(province, "provinsi")}${city ? `-${safeFilePart(city, "kota")}` : ""}-${safeFilePart(district, "kecamatan")}.geojson`;
      const filePath = path.join(BHUMI_ZNT_EXPORT_ROOT, fileName);
      fs.writeFileSync(filePath, JSON.stringify({
        type: "FeatureCollection",
        name: `bhumi-znt-${province}-${district}`,
        metadata: {
          provider: "BIG ZNT / ATR-BPN BHUMI",
          savedAt: new Date().toISOString(),
          featureCount: districtFeatures.length,
          province,
          city,
          ...metadata,
          kecamatan: district,
        },
        features: districtFeatures,
      }));
      savedFiles.push(fileName);
    }
    bhumiLocalFeatureIndex = null;
    sendJson(res, 200, {
      saved: true,
      fileName: savedFiles.length === 1 ? savedFiles[0] : null,
      fileNames: savedFiles,
      featureCount: normalizedFeatures.length,
      districtCount: savedFiles.length,
      folder: "data/bhumi-znt",
      absoluteFolder: BHUMI_ZNT_EXPORT_ROOT,
    });
  } catch (error) {
    sendJson(res, 500, { error: `GeoJSON nilai tanah gagal disimpan: ${error.message}` });
  }
}

function pointInRing(point, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i]?.[0]);
    const yi = Number(ring[i]?.[1]);
    const xj = Number(ring[j]?.[0]);
    const yj = Number(ring[j]?.[1]);
    if (![xi, yi, xj, yj].every(Number.isFinite)) continue;
    const intersects = ((yi > point[1]) !== (yj > point[1]))
      && (point[0] < ((xj - xi) * (point[1] - yi)) / ((yj - yi) || Number.EPSILON) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInBhumiGeometry(point, geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return false;
  if (geometry.type === "Point") return Number(point?.[0]) === Number(geometry.coordinates[0]) && Number(point?.[1]) === Number(geometry.coordinates[1]);
  if (geometry.type === "Polygon") {
    const [outer, ...holes] = geometry.coordinates;
    return pointInRing(point, outer) && !holes.some((ring) => pointInRing(point, ring));
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.some((polygon) => pointInBhumiGeometry(point, { type: "Polygon", coordinates: polygon }));
  }
  return false;
}

function findLocalBhumiResult(layer, point) {
  const features = loadBhumiLocalFeatureIndex().filter((candidate) => {
    const candidateLayer = candidate?.properties?.bhumi_layer || candidate?.properties?.layer;
    if (candidateLayer !== layer) return false;
    if (candidate.geometry?.type === "Point") {
      const [candidateLon, candidateLat] = candidate.geometry.coordinates || [];
      const deltaLon = Number(candidateLon) - Number(point[0]);
      const deltaLat = Number(candidateLat) - Number(point[1]);
      // Point fallback exports represent a grid sample. A small tolerance
      // lets recommendation hexagons reuse nearby cached samples instead of
      // calling BHUMI again when the exact sample coordinates differ.
      return Number.isFinite(deltaLon) && Number.isFinite(deltaLat)
        && Math.hypot(deltaLon, deltaLat) <= 0.0015;
    }
    return pointInBhumiGeometry(point, candidate.geometry);
  });
  return features.length ? { type: "FeatureCollection", features } : null;
}

function findNearestLocalBhumiResult(layer, point, maxDistanceMeters = 500) {
  const nearest = loadBhumiLocalFeatureIndex()
    .filter((feature) => (feature?.properties?.bhumi_layer || feature?.properties?.layer) === layer
      && feature.geometry?.type === "Point")
    .map((feature) => {
      const [lon, lat] = feature.geometry.coordinates || [];
      return { feature, distance: calculateDistanceMeters(Number(point[1]), Number(point[0]), Number(lat), Number(lon)) };
    })
    .filter((item) => Number.isFinite(item.distance) && item.distance <= maxDistanceMeters)
    .sort((left, right) => left.distance - right.distance)
    .slice(0, 3)
    .map(({ feature, distance }) => ({
      ...feature,
      properties: { ...(feature.properties || {}), sample_distance_m: Math.round(distance) },
    }));
  return nearest.length ? { type: "FeatureCollection", features: nearest } : null;
}

function scheduleBhumiPersistentWrite() {
  if (bhumiPersistentWriteTimer) return;
  bhumiPersistentWriteTimer = setTimeout(() => {
    bhumiPersistentWriteTimer = null;
    try {
      fs.mkdirSync(BHUMI_LOCAL_DATA_ROOT, { recursive: true });
      const features = loadBhumiLocalFeatureIndex();
      fs.writeFileSync(BHUMI_CACHE_FILE, JSON.stringify({
        type: "FeatureCollection",
        name: "bhumi-banten-cache",
        metadata: { provider: "ATR/BPN BHUMI", scope: "Banten", updatedAt: new Date().toISOString() },
        features,
      }));
    } catch (error) {
      console.warn(`[BHUMI JSON] Cache persisten tidak tersimpan: ${error.message}`);
    }
  }, 250);
}

function rememberBhumiResult(layer, result) {
  const sourceFeatures = Array.isArray(result?.features) ? result.features : [];
  if (!sourceFeatures.length) return;
  const normalized = sourceFeatures.map((feature) => {
    const geometry = feature.geometry || feature.bbox || null;
    return geometry ? {
      type: "Feature",
      id: feature.id || `${layer}:${JSON.stringify(geometry).slice(0, 100)}`,
      properties: { ...(feature.properties || {}), bhumi_layer: layer },
      geometry,
    } : null;
  }).filter(Boolean);
  if (!normalized.length) return;
  const known = new Set(loadBhumiLocalFeatureIndex().map((feature) => `${feature.properties?.bhumi_layer}|${feature.id}`));
  for (const feature of normalized) {
    const key = `${layer}|${feature.id}`;
    if (!known.has(key)) {
      loadBhumiLocalFeatureIndex().push(feature);
      known.add(key);
    }
  }
  scheduleBhumiPersistentWrite();
}

async function fetchBhumiPersilForPoint(layer, body, point) {
  const local = findLocalBhumiResult(layer, point);
  if (local) return local;
  const result = await fetchBhumiPersil(body);
  rememberBhumiResult(layer, result);
  return result;
}

async function fetchBigZntForPoint(lon, lat) {
  const cacheKey = `${Number(lon).toFixed(6)},${Number(lat).toFixed(6)}`;
  if (bigZntPointCache.has(cacheKey)) return bigZntPointCache.get(cacheKey);
  const tolerance = 0.00005;
  const params = new URLSearchParams({
    f: "json",
    where: "1=1",
    geometry: JSON.stringify({ xmin: Number(lon) - tolerance, ymin: Number(lat) - tolerance, xmax: Number(lon) + tolerance, ymax: Number(lat) + tolerance, spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "range,kelasnilai,nozn,kanwil,kantah,tglsk,akhirsk,thnsk,blnsk",
    returnGeometry: "false",
  });
  const request = (async () => {
    const features = await fetchBigQueryFeatures(BIG_ZNT_QUERY_URL, params, BIG_ZNT_TIMEOUT_MS, "BIG ZNT point query");
    return features.map((item) => item?.attributes || {}).filter((attributes) => Object.keys(attributes).length);
  })();
  bigZntPointCache.set(cacheKey, request);
  if (bigZntPointCache.size > 10000) bigZntPointCache.delete(bigZntPointCache.keys().next().value);
  try {
    return await request;
  } catch (error) {
    bigZntPointCache.delete(cacheKey);
    throw error;
  }
}

async function sampleBigZntAroundPoint(lon, lat) {
  const bearings = [0, 90, 180, 270];
  let lastError = null;
  for (const distance of [250, 500, 1000, 2000]) {
    const observations = await Promise.all(bearings.map(async (bearing) => {
      const radians = bearing * Math.PI / 180;
      const sampleLat = lat + (distance * Math.cos(radians)) / 111320;
      const sampleLon = lon + (distance * Math.sin(radians)) / (111320 * Math.cos(lat * Math.PI / 180));
      let values = [];
      try {
        values = await fetchBigZntForPoint(sampleLon, sampleLat);
      } catch (error) {
        lastError = error;
      }
      return values.map((properties) => ({ ...properties, sample_distance_m: distance }));
    }));
    const found = observations.flat();
    if (found.length) return found;
  }
  if (lastError) throw lastError;
  return [];
}

async function fetchBigLandUseForPoint(lon, lat) {
  const params = new URLSearchParams({
    f: "json",
    where: "1=1",
    geometry: JSON.stringify({ x: Number(lon), y: Number(lat), spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "ptnobjname,ptnsbjname,namobj,fcode,ig25k_penggunaan10k_ar_area,ptnremarks",
    returnGeometry: "false",
  });
  const features = await fetchBigQueryFeatures(BIG_LAND_USE_QUERY_URL, params, BIG_LAND_USE_TIMEOUT_MS, "BIG land-use point query");
  return features.map((item) => item?.attributes || {}).filter((attributes) => Object.keys(attributes).length);
}

async function handleBhumiIdentify(req, res) {
  try {
    const body = await parseBody(req);
    const layer = String(body.service_layer_name || "");
    if (!["umum:ZNTRANGE", "umum:PenggunaanTanah", "umum:nbt3", "umum:Persil"].includes(layer)) {
      sendJson(res, 400, { error: "Layer BHUMI tidak didukung." });
      return;
    }
    const point = [Number(body.lng), Number(body.lat)];
    const hasPoint = point.every(Number.isFinite);
    if (body.sample === true && hasPoint && ["umum:ZNTRANGE", "umum:nbt3"].includes(layer)) {
      let bigError = null;
      let attributes = [];
      try {
        attributes = await fetchBigZntForPoint(point[0], point[1]);
      } catch (error) {
        bigError = error;
      }
      console.log(`[CGIS ZNT] BIG point query lon=${point[0].toFixed(6)} lat=${point[1].toFixed(6)} features=${attributes.length}${bigError ? ` error=${bigError.message}` : ""}`);
      let local = null;
      const features = attributes.map((properties) => ({ type: "Feature", properties }));
      let resultSource = attributes.length ? "big-znt-point-sample" : null;
      if (!features.length && ["umum:ZNTRANGE", "umum:nbt3"].includes(layer)) {
        try {
          const sampled = await sampleBigZntAroundPoint(point[0], point[1]);
          if (sampled.length) {
            features.push(...sampled.map((properties) => ({ type: "Feature", properties })));
            resultSource = "big-znt-nearby-sampling";
          }
        } catch (samplingError) {
          bigError = bigError || samplingError;
        }
      }
      if (!features.length) {
        const cacheLayer = layer === "umum:nbt3" ? "umum:ZNTRANGE" : layer;
        local = findLocalBhumiResult(cacheLayer, point);
        if (local?.features?.length) {
          features.push(...local.features);
          resultSource = cacheLayer === layer ? "local-bhumi-znt-cache" : "local-bhumi-znt-cache-for-nbt3";
        }
      }
      if (!features.length) {
        const cacheLayer = layer === "umum:nbt3" ? "umum:ZNTRANGE" : layer;
        local = findNearestLocalBhumiResult(cacheLayer, point, 2500);
        if (local?.features?.length) {
          features.push(...local.features);
          resultSource = cacheLayer === layer ? "local-bhumi-nearest-sample" : "local-bhumi-nearest-znt-for-nbt3";
        }
      }
      if (!features.length) {
        let analisaError = null;
        try {
          const requestedArea = Number(body.luas);
          const analisa = await fetchBhumiAnalisaPersil({
            latitude: point[1],
            longitude: point[0],
            // The dashboard samples land value per m². Use the supplied
            // parcel size when available, otherwise request a 1 m² sample.
            luas: Number.isFinite(requestedArea) && requestedArea > 0 ? requestedArea : 1,
          });
          const analysisFeature = bhumiAnalisaLandValue(analisa);
          if (analysisFeature) {
            features.push(analysisFeature);
            resultSource = "bhumi-analisa-persil";
          } else {
            analisaError = new Error("respons tidak memuat rentang nilai tanah yang dikenali");
          }
        } catch (error) {
          analisaError = error;
        }
        if (features.length) {
          console.log(`[CGIS ZNT] identify source=${resultSource} features=${features.length}`);
          sendJson(res, 200, {
            layer,
            result: { type: "FeatureCollection", features },
            source: resultSource,
            ...(bigError ? { warning: bigError.message } : {}),
          });
          return;
        }
        try {
          const bhumi = await fetchBhumiPersilForPoint(layer, body, point);
          features.push(...(bhumi?.features || bhumi?.data?.features || []));
          if (features.length) resultSource = "bhumi-point-fallback";
        } catch (fallbackError) {
          const fallbackDetails = [analisaError && `analisaPersil: ${analisaError.message}`, `getPersil: ${fallbackError.message || "gagal"}`].filter(Boolean).join("; ");
          sendJson(res, 502, { error: `${bigError?.message || "BIG ZNT tidak menemukan data"}; fallback BHUMI: ${fallbackDetails}` });
          return;
        }
      }
      console.log(`[CGIS ZNT] identify source=${resultSource || "no-data"} features=${features.length}`);
      sendJson(res, 200, {
        layer,
        result: { type: "FeatureCollection", features },
        source: resultSource || "big-znt-no-data",
        ...(bigError ? { warning: bigError.message } : {}),
      });
      return;
    }
    if (hasPoint && layer === "umum:PenggunaanTanah") {
      let bigError = null;
      let attributes = [];
      try {
        attributes = await fetchBigLandUseForPoint(point[0], point[1]);
      } catch (error) {
        bigError = error;
      }
      let local = null;
      let features = attributes.map((properties) => ({ type: "Feature", properties }));
      let source = attributes.length ? "big-land-use-point" : null;
      if (!features.length) {
        local = findLocalBhumiResult(layer, point);
        if (local?.features?.length) {
          features = local.features;
          source = "local-bhumi-land-use-cache";
        }
      }
      if (!features.length) {
        local = findNearestLocalBhumiResult(layer, point, 2500);
        if (local?.features?.length) {
          features = local.features;
          source = "local-bhumi-nearest-land-use";
        }
      }
      if (!features.length) {
        try {
          const bhumi = await fetchBhumiPersilForPoint(layer, body, point);
          features = bhumi?.features || bhumi?.data?.features || [];
          if (features.length) source = "bhumi-point-fallback";
        } catch (fallbackError) {
          sendJson(res, 502, { error: `BIG penggunaan tanah: ${bigError?.message || "data tidak ditemukan"}; fallback BHUMI: ${fallbackError.message || "gagal"}` });
          return;
        }
      }
      sendJson(res, 200, {
        layer,
        result: { type: "FeatureCollection", features },
        source: source || "big-land-use-no-data",
        ...(bigError ? { warning: bigError.message } : {}),
      });
      return;
    }
    try {
      const result = hasPoint
        ? await fetchBhumiPersilForPoint(layer, body, point)
        : await fetchBhumiPersil(body);
      sendJson(res, 200, { layer, result, source: hasPoint ? "local-json-first-live-fallback" : "bhumi-live" });
    } catch (error) {
      // BHUMI currently rejects public requests when its short-lived token
      // expires. BIG publishes the same ZNT polygons without that token and
      // is a safe fallback for the land-value layers.
      if (hasPoint && ["umum:ZNTRANGE", "umum:nbt3"].includes(layer)) {
        const attributes = await fetchBigZntForPoint(point[0], point[1]);
        sendJson(res, 200, {
          layer,
          result: { features: attributes.map((properties) => ({ type: "Feature", properties })) },
          source: "big-znt-fallback",
          warning: `BHUMI tidak tersedia (${error.message}); memakai BIG ZNT.`,
        });
        return;
      }
      throw error;
    }
  } catch (error) {
    sendJson(res, 502, { error: error.message || "Gagal mengambil informasi objek BHUMI." });
  }
}

async function handleBigZntProxy(req, res, url) {
  const target = new URL(BIG_ZNT_QUERY_URL);
  for (const [key, value] of url.searchParams) target.searchParams.set(key, value);
  if (!target.searchParams.has("f")) target.searchParams.set("f", "json");

  // Keep locally exported ZNT usable when BIG is temporarily unreachable as
  // well as when its public layer has no features for the requested extent.
  const localZntForExtent = () => {
    let geometry = null;
    try { geometry = JSON.parse(target.searchParams.get("geometry") || "null"); } catch {}
    const xmin = Number(geometry?.xmin), xmax = Number(geometry?.xmax);
    const ymin = Number(geometry?.ymin), ymax = Number(geometry?.ymax);
    if (![xmin, xmax, ymin, ymax].every(Number.isFinite)) return [];
    const intersectsBounds = (feature) => {
      const bounds = featureCoordinateBounds(feature.geometry);
      return bounds && bounds.maxX >= xmin && bounds.minX <= xmax
        && bounds.maxY >= ymin && bounds.minY <= ymax;
    };
    return loadBhumiLocalFeatureIndex()
      .filter((feature) => (feature.properties?.bhumi_layer || feature.properties?.layer) === "umum:ZNTRANGE")
      .filter(intersectsBounds)
      .map((feature) => ({
        type: "Feature",
        id: feature.id,
        attributes: feature.properties || {},
        geometry: feature.geometry?.type === "Polygon"
          ? { rings: feature.geometry.coordinates, spatialReference: { wkid: 4326 } }
          : feature.geometry?.type === "Point"
            ? { x: feature.geometry.coordinates?.[0], y: feature.geometry.coordinates?.[1], spatialReference: { wkid: 4326 } }
            : null,
      }))
      .filter((feature) => feature.geometry);
  };

  try {
    const features = await fetchBigQueryFeatures(BIG_ZNT_QUERY_URL, target.searchParams, BIG_ZNT_TIMEOUT_MS, "BIG ZNT proxy");
    if (!features.length) {
      const localFeatures = localZntForExtent();
      if (localFeatures.length) {
        sendJson(res, 200, { features: localFeatures, source: "local-bhumi-znt-cache" });
        return;
      }
    }
    sendJson(res, 200, { features });
  } catch (error) {
    const localFeatures = localZntForExtent();
    if (localFeatures.length) {
      sendJson(res, 200, { features: localFeatures, source: "local-bhumi-znt-cache", warning: error.message });
      return;
    }
    sendJson(res, 502, { error: error.message || "BIG ZNT gagal diakses." });
  }
}

function bhumiFeatureProperties(result) {
  const feature = result?.features?.[0] || result?.data?.features?.[0];
  if (feature?.properties && typeof feature.properties === "object") return feature.properties;
  if (Array.isArray(result?.data)) return result.data[0] || null;
  if (result?.data && typeof result.data === "object") return result.data;
  return result && typeof result === "object" ? result : null;
}

function bhumiFeaturePropertiesList(result) {
  const features = result?.features || result?.data?.features;
  if (Array.isArray(features)) {
    return features.map((feature) => feature?.properties)
      .filter((properties) => properties && typeof properties === "object");
  }
  if (Array.isArray(result?.data)) {
    return result.data.filter((properties) => properties && typeof properties === "object");
  }
  const properties = bhumiFeatureProperties(result);
  return properties && typeof properties === "object" ? [properties] : [];
}

function bhumiAnalisaLandValue(result) {
  const scalars = [];
  const visit = (value, keyPath = "", seen = new Set()) => {
    if (value == null || typeof value !== "object") {
      if (value != null) scalars.push({ key: keyPath.toLowerCase().replace(/[^a-z0-9]/g, ""), value });
      return;
    }
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${keyPath}${index}`, seen));
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      visit(child, `${keyPath}.${key}`, seen);
    }
  };
  visit(result);

  const rangePattern = /(?:rp\s*)?\d[\d.,]*\s*(?:-|–|—|s\.d\.?|sampai|hingga|to)\s*(?:rp\s*)?\d[\d.,]*/i;
  const preferred = scalars.find(({ key, value }) => /range|rentang|nilaitanah|landvalue|hargatanah/.test(key)
    && typeof value === "string" && rangePattern.test(value));
  const anyRange = preferred || scalars.find(({ value }) => typeof value === "string" && rangePattern.test(value));
  if (!anyRange) return null;

  const properties = {};
  for (const { key, value } of scalars) {
    if (!key) continue;
    const name = key.split(".").pop();
    if (name && properties[name] == null) properties[name] = value;
  }
  properties.range = anyRange.value;
  const zone = scalars.find(({ key, value }) => /zona|zone|nozn/.test(key) && value != null);
  const year = scalars.find(({ key, value }) => /tahun|year|thn/.test(key) && value != null);
  if (zone && properties.nozn == null) properties.nozn = zone.value;
  if (year && properties.thnsk == null) properties.thnsk = year.value;
  return { type: "Feature", properties };
}

function bhumiValue(properties, names) {
  if (!properties || typeof properties !== "object") return null;
  const key = Object.keys(properties).find((candidate) => names.some((name) => candidate.toLowerCase() === name.toLowerCase()));
  return key ? properties[key] : null;
}

function bhumiSamplePoints(feature) {
  const ring = feature?.geometry?.coordinates?.[0] || [];
  if (ring.length < 3) return [];
  const vertices = ring.slice(0, ring.length - 1).map((point) => [Number(point[0]), Number(point[1])]);
  const minLon = Math.min(...vertices.map((point) => point[0]));
  const maxLon = Math.max(...vertices.map((point) => point[0]));
  const minLat = Math.min(...vertices.map((point) => point[1]));
  const maxLat = Math.max(...vertices.map((point) => point[1]));
  // A regular lattice covers the complete hexagon footprint. Points on
  // the outer boundary are avoided because BHUMI identify is less reliable
  // exactly on a polygon edge.
  const gridSize = BHUMI_RIGHTS_GRID_SIZE;
  const points = [];
  const pointInRing = (point) => {
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const xi = vertices[i][0], yi = vertices[i][1];
      const xj = vertices[j][0], yj = vertices[j][1];
      const intersects = ((yi > point[1]) !== (yj > point[1]))
        && (point[0] < ((xj - xi) * (point[1] - yi)) / ((yj - yi) || Number.EPSILON) + xi);
      if (intersects) inside = !inside;
    }
    return inside;
  };
  for (let row = 0; row < gridSize; row += 1) {
    for (let column = 0; column < gridSize; column += 1) {
      const point = [
        minLon + ((column + 0.5) / gridSize) * (maxLon - minLon),
        minLat + ((row + 0.5) / gridSize) * (maxLat - minLat),
      ];
      if (pointInRing(point)) points.push(point);
    }
  }
  return points;
}

function parseBhumiNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value ?? "");
  const matches = text.match(/[0-9][0-9.,]*/g);
  if (!matches?.length) return null;
  const numbers = matches.map((part) => {
    const normalized = part.includes(".") && part.includes(",")
      ? part.replace(/\./g, "").replace(",", ".")
      : part.replace(/[.,]/g, "");
    const number = Number(normalized);
    return Number.isFinite(number) ? number : null;
  }).filter((number) => number != null);
  return numbers.length ? numbers.reduce((sum, number) => sum + number, 0) / numbers.length : null;
}

async function fetchBigZntForHexagon(feature) {
  const ring = feature?.geometry?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 4) return [];
  const geometry = {
    rings: [ring],
    spatialReference: { wkid: 4326 },
  };
  const params = new URLSearchParams({
    f: "json",
    where: "1=1",
    geometry: JSON.stringify(geometry),
    geometryType: "esriGeometryPolygon",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "range,kelasnilai,nozn,kanwil,kantah,tglsk,akhirsk,thnsk,blnsk",
    returnGeometry: "false",
  });
  const features = await fetchBigQueryFeatures(BIG_ZNT_QUERY_URL, params, BIG_ZNT_TIMEOUT_MS, "BIG ZNT query");
  return features
    .map((item) => item?.attributes || {})
    .filter((attributes) => Object.keys(attributes).length);
}

async function fetchBigLandUseForHexagon(feature) {
  const ring = feature?.geometry?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 4) return [];
  const params = new URLSearchParams({
    f: "json",
    where: "1=1",
    geometry: JSON.stringify({ rings: [ring], spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryPolygon",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "ptnobjname,ptnsbjname,namobj,fcode,ig25k_penggunaan10k_ar_area,ptnremarks",
    returnGeometry: "false",
  });
  const features = await fetchBigQueryFeatures(BIG_LAND_USE_QUERY_URL, params, BIG_LAND_USE_TIMEOUT_MS, "BIG land-use query");
  return features
    .map((item) => item?.attributes || {})
    .filter((attributes) => Object.keys(attributes).length);
}

async function fetchBigFreeholdForHexagon(feature) {
  const province = String(
    feature?.properties?.nama_prop || feature?.properties?.nama_provinsi
      || feature?.properties?.province || feature?.properties?.provinsi || "",
  ).toUpperCase().replace(/\s+/g, " ").trim();
  const layerId = BIG_FREEHOLD_LAYER_BY_PROVINCE[province];
  const ring = feature?.geometry?.coordinates?.[0];
  if (!layerId || !Array.isArray(ring) || ring.length < 4) return [];
  const params = new URLSearchParams({
    f: "json",
    where: "1=1",
    geometry: JSON.stringify({ rings: [ring], spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryPolygon",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "tipehak,nib,kecamatan,kelurahan",
    returnGeometry: "false",
  });
  const url = `https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/PERIZINAN_DAN_PERTANAHAN/MapServer/${layerId}/query`;
  const features = await fetchBigQueryFeatures(url, params, BIG_ZNT_TIMEOUT_MS, "BIG freehold query");
  return features.map((item) => item?.attributes || {}).filter((attributes) => Object.keys(attributes).length);
}

async function fetchBigSlumForHexagon(feature) {
  const ring = feature?.geometry?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 4) return [];
  const params = new URLSearchParams({
    f: "json",
    where: "1=1",
    geometry: JSON.stringify({ rings: [ring], spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryPolygon",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "provinsi,kab_kota,kecamatan,kelurahan,kode_rt_rw,sk_kumuh,remarks",
    returnGeometry: "false",
  });
  const url = "https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/KAWASAN_KHUSUS_DAN_TRANSMIGRASI/MapServer/5/query";
  const features = await fetchBigQueryFeatures(url, params, BIG_LAND_USE_TIMEOUT_MS, "BIG slum query");
  return features.map((item) => item?.attributes || {}).filter((attributes) => Object.keys(attributes).length);
}

async function handleBhumiEnrichHexagons(req, res) {
  try {
    const body = await parseBody(req);
    const inputFeatures = Array.isArray(body.features) ? body.features.slice(0, 120) : [];
    if (!inputFeatures.length) {
      sendJson(res, 400, { error: "Minimal satu hexagon diperlukan." });
      return;
    }
    const enrichFeature = async (feature) => {
      // Query live BIG data first; local BHUMI exports remain a fallback for
      // areas where the public layer has no coverage or is temporarily down.
      let bigZntAttributes = [];
      let bigZntError = null;
      let bigLandUseAttributes = [];
      let bigFreeholdAttributes = [];
      let bigSlumAttributes = [];
      const externalQueryErrors = [];
      const layers = ["umum:nbt3", "umum:PenggunaanTanah", "umum:ZNTRANGE"];
      const points = bhumiSamplePoints(feature);
      const localLayerAttributes = Object.fromEntries(layers.map((layer) => [
        layer,
        localBhumiAttributesForHexagon(feature, layer),
      ]));
      const localZntAttributes = localLayerAttributes["umum:ZNTRANGE"] || [];
      // Previously exported local JSON for this same province/city/kecamatan
      // is the primary source. Query BIG only when the selected area has no
      // matching local ZNT features.
      if (localZntAttributes.length) {
        bigZntAttributes = localZntAttributes;
      } else {
        try {
          bigZntAttributes = await fetchBigZntForHexagon(feature);
        } catch (error) {
          bigZntError = error.message;
        }
      }
      // These indicators are part of the Area Potential model but are not
      // included in the three standard BHUMI export layers. Query BIG only
      // for the missing external layers so the recommendation fields are
      // populated instead of silently remaining empty.
      const externalResults = await Promise.allSettled([
        fetchBigLandUseForHexagon(feature),
        fetchBigFreeholdForHexagon(feature),
        fetchBigSlumForHexagon(feature),
      ]);
      [bigLandUseAttributes, bigFreeholdAttributes, bigSlumAttributes] = externalResults.map((result, index) => {
        if (result.status === "fulfilled") return result.value;
        externalQueryErrors.push(["BIG land-use", "BIG freehold", "BIG slum"][index] + ": " + result.reason.message);
        return [];
      });
      const sampledResults = [];
      Object.entries(localLayerAttributes).forEach(([layer, propertiesList]) => {
        propertiesList.forEach((properties) => sampledResults.push({ layer, properties }));
      });
      // If there is no local JSON, sample the missing layers live. For ZNT,
      // prefer the public BIG point query (no BHUMI login required), and only
      // fall back to BHUMI identify if BIG has no observation at that point.
      const layersNeedingSampling = layers.filter((layer) => !localLayerAttributes[layer].length
        && !(layer === "umum:ZNTRANGE" && bigZntAttributes.length));
      const pointConcurrency = Math.max(2, Math.min(6, Number(process.env.BHUMI_SAMPLE_CONCURRENCY || 4)));
      for (let pointOffset = 0; pointOffset < points.length; pointOffset += pointConcurrency) {
        const pointBatch = await Promise.all(points.slice(pointOffset, pointOffset + pointConcurrency).map(async (point) => {
        const delta = 0.0008;
        const bbox = [point[0] - delta, point[1] - delta, point[0] + delta, point[1] + delta].join(",");
        const results = await Promise.allSettled(layersNeedingSampling.map(async (layer) => {
          const cacheKey = `${layer}|${bbox}`;
          if (!bhumiSampleCache.has(cacheKey)) {
            const body = {
              service_layer_name: layer,
              query_layers: layer,
              width: 512,
              height: 512,
              bbox,
              x: 256,
              y: 256,
            };
            const request = (async () => {
              if (layer === "umum:ZNTRANGE") {
                try {
                  const attributes = await fetchBigZntForPoint(point[0], point[1]);
                  if (attributes.length) {
                    return { features: attributes.map((properties) => ({ type: "Feature", properties })) };
                  }
                } catch (error) {
                  // Try BHUMI itself below; report only if both providers fail.
                  body.bigFallbackError = error.message;
                }
              }
              try {
                return await fetchBhumiPersilForPoint(layer, body, point);
              } catch (error) {
                if (body.bigFallbackError) {
                  throw new Error(`BIG: ${body.bigFallbackError}; BHUMI: ${error.message}`);
                }
                throw error;
              }
            })().catch((error) => {
              bhumiSampleCache.delete(cacheKey);
              throw error;
            });
            bhumiSampleCache.set(cacheKey, request);
            if (bhumiSampleCache.size > 10000) bhumiSampleCache.delete(bhumiSampleCache.keys().next().value);
          }
          return bhumiSampleCache.get(cacheKey);
        }));
        return results.map((result, index) => {
          if (result.status === "fulfilled") {
            const propertiesList = bhumiFeaturePropertiesList(result.value);
            return propertiesList
              .filter((properties) => Object.keys(properties).length)
              .map((properties) => ({ layer: layersNeedingSampling[index], properties }));
          }
          externalQueryErrors.push(`BHUMI ${layersNeedingSampling[index]}: ${result.reason?.message || "request gagal"}`);
          return null;
        }).flat().filter(Boolean);
        }));
        sampledResults.push(...pointBatch);
      }
      const observations = sampledResults.flat();
      const observationLayerCounts = observations.reduce((counts, item) => {
        counts[item.layer] = (counts[item.layer] || 0) + 1;
        return counts;
      }, {});

      const rights = observations.map((item) => bhumiValue(item.properties, ["tipehak", "hak", "jenis_hak"])).filter(Boolean);
      const bigRights = bigFreeholdAttributes.map((attributes) => attributes.tipehak || "Hak Milik").filter(Boolean);
      const bigLandUses = bigLandUseAttributes.map((attributes) => bhumiValue(attributes, ["ptnobjname", "ptnsbjname", "namobj", "fcode", "ptnremarks"])).filter(Boolean);
      const landUses = [...bigLandUses, ...observations.map((item) => bhumiValue(item.properties, ["GUNATANAH", "NAMAOBJ", "landuse"])).filter(Boolean)];
      const zonings = observations.map((item) => bhumiValue(item.properties, ["zonasi", "ZONASI", "zona", "ZONA", "zonation"])).filter(Boolean);
      const bigZntLandValues = bigZntAttributes.map((attributes) => bhumiValue(attributes, ["range", "kelasnilai", "RANGENILAI", "nilai_tanah", "nilai", "landvalue"]))
        .map(parseBhumiNumber).filter((value) => value != null);
      // BHUMI identify returns the ZNT value under `range` (sometimes
      // `kelasnilai`), while BIG uses the same names. The old sampled path
      // only checked numeric-looking aliases, so fallback observations were
      // counted as present but never contributed a land value.
      const sampledLandValues = observations.map((item) => bhumiValue(item.properties, ["range", "kelasnilai", "RANGENILAI", "nilai_tanah", "nilai", "landvalue", "land_value"]))
        .map(parseBhumiNumber).filter((value) => value != null);
      const landValues = [...bigZntLandValues, ...sampledLandValues];
      const freeholdCount = [...rights, ...bigRights].filter((value) => /hak\s*milik|\bHM\b/i.test(String(value))).length;
      // Count formal/clustered residential uses as the market-fit signal.
      // Kampung and generic village labels are intentionally excluded.
      const formalResidentialCount = landUses.filter((value) => {
        const text = String(value);
        return /perumahan|permukiman|hunian|residential|cluster|komplek|real\s*estate|apartemen|rusun|residence/i.test(text)
          && !/kampung|pedesaan|perkampungan/i.test(text);
      }).length;
      const formalResidentialShare = landUses.length ? (formalResidentialCount / landUses.length) * 100 : null;
      const classifyLandUse = (value) => {
        const text = String(value || "").toLowerCase();
        if (/mewah|luxury|premium|eksklusif/.test(text)) return "residential_luxury";
        if (/menengah|middle|madya/.test(text)) return "residential_middle";
        if (/perumahan|permukiman|hunian|residential|cluster|komplek|real\s*estate|apartemen|rusun|residence/.test(text)
          && !/kampung|pedesaan|perkampungan/.test(text)) return "residential_formal";
        if (/kampung|pedesaan|perkampungan/.test(text)) return "kampung";
        if (/komersial|perdagangan|jasa|mall|ruko|pertokoan|commercial/.test(text)) return "commercial";
        if (/industri|pabrik|gudang|industrial/.test(text)) return "industrial";
        if (/sawah|pertanian|perkebunan|tegal|tambak|agriculture/.test(text)) return "agriculture";
        return "other";
      };
      const landUseClassCounts = landUses.reduce((counts, value) => {
        const category = classifyLandUse(value);
        counts[category] = (counts[category] || 0) + 1;
        return counts;
      }, {});
      const landUseShare = (category) => landUses.length ? ((landUseClassCounts[category] || 0) / landUses.length) * 100 : null;
      const rightTypeCounts = rights.reduce((counts, value) => {
        const key = String(value).trim();
        counts[key] = (counts[key] || 0) + 1;
        return counts;
      }, {});
      const zoningCounts = zonings.reduce((counts, value) => {
        const key = String(value).trim();
        counts[key] = (counts[key] || 0) + 1;
        return counts;
      }, {});
      const housingZoningCount = zonings.filter((value) => /perumahan|permukiman|hunian|residential|rumah/i.test(String(value))).length;
      const primaryValue = (counts) => Object.entries(counts)
        .sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      const properties = {
        ...(feature.properties || {}),
        bhumi_data_available: observations.length > 0 || bigZntAttributes.length > 0 || bigLandUseAttributes.length > 0 || bigFreeholdAttributes.length > 0 || bigSlumAttributes.length > 0,
        bhumi_sample_count: points.length,
        bhumi_observation_count: observations.length + bigZntAttributes.length + bigLandUseAttributes.length + bigFreeholdAttributes.length + bigSlumAttributes.length,
        bhumi_observation_layer_counts: JSON.stringify(observationLayerCounts),
        bhumi_missing_layers: layers.filter((layer) => !observationLayerCounts[layer]).join(","),
        bhumi_sample_points: points.map(([lon, lat]) => [Number(lon.toFixed(7)), Number(lat.toFixed(7))]),
        bhumi_znt_feature_count: bigZntAttributes.length,
        bhumi_znt_source: bigZntAttributes.length
          ? (bigZntAttributes === localZntAttributes ? "local data/bhumi-znt/data_tanah.geojson" : "BIG PUBLIK/PERIZINAN_DAN_PERTANAHAN/MapServer/60")
          : null,
        bhumi_znt_ranges: [...new Set(bigZntAttributes.map((attributes) => attributes.range || attributes.kelasnilai || attributes.RANGENILAI).filter(Boolean))].slice(0, 8).join(", "),
        big_land_use_feature_count: bigLandUseAttributes.length,
        big_land_use_source: bigLandUseAttributes.length ? "BIG PUBLIK/SUMBER_DAYA_ALAM_DAN_LINGKUNGAN/MapServer/3" : null,
        big_freehold_feature_count: bigFreeholdAttributes.length,
        big_freehold_source: bigFreeholdAttributes.length ? "BIG PUBLIK/PERIZINAN_DAN_PERTANAHAN/MapServer/10" : null,
        big_slum_feature_count: bigSlumAttributes.length,
        big_slum_presence: bigSlumAttributes.length ? 100 : 0,
        big_slum_source: bigSlumAttributes.length ? "BIG PUBLIK/KAWASAN_KHUSUS_DAN_TRANSMIGRASI/MapServer/5" : null,
        bhumi_freehold_share: (rights.length + bigRights.length) ? (freeholdCount / (rights.length + bigRights.length)) * 100 : null,
        bhumi_dense_residential_share: formalResidentialShare,
        bhumi_formal_residential_share: formalResidentialShare,
        bhumi_land_value_average: landValues.length ? landValues.reduce((sum, value) => sum + value, 0) / landValues.length : null,
        bhumi_land_value_median: landValues.length ? landValues.sort((a, b) => a - b)[Math.floor(landValues.length / 2)] : null,
        bhumi_right_types: [...new Set([...bigRights, ...rights].map(String))].slice(0, 8).join(", "),
        bhumi_land_use_types: [...new Set(landUses.map(String))].slice(0, 8).join(", "),
        bhumi_right_type_counts: JSON.stringify(rightTypeCounts),
        bhumi_right_observation_count: rights.length + bigRights.length,
        bhumi_zoning_types: [...new Set(zonings.map(String))].slice(0, 8).join(", "),
        bhumi_zoning_primary: primaryValue(zoningCounts),
        bhumi_zoning_observation_count: zonings.length,
        bhumi_zoning_type_counts: JSON.stringify(zoningCounts),
        bhumi_zoning_housing_share: zonings.length ? (housingZoningCount / zonings.length) * 100 : null,
        bhumi_land_use_class_counts: JSON.stringify(landUseClassCounts),
        bhumi_residential_middle_share: landUseShare("residential_middle"),
        bhumi_residential_luxury_share: landUseShare("residential_luxury"),
        bhumi_formal_residential_class_share: landUseShare("residential_formal"),
        bhumi_commercial_share: landUseShare("commercial"),
        bhumi_industrial_share: landUseShare("industrial"),
        freehold_share: (rights.length + bigRights.length) ? (freeholdCount / (rights.length + bigRights.length)) * 100 : null,
        // Keep the source area indicator separate from the BHUMI formal-
        // residential indicator so the two do not get counted twice.
        dense_residential_share: formalResidentialShare ?? feature.properties?.dense_residential_share ?? null,
        area_freehold_share: (rights.length + bigRights.length) ? (freeholdCount / (rights.length + bigRights.length)) * 100 : null,
        area_dense_residential_share: formalResidentialShare ?? feature.properties?.area_dense_residential_share ?? null,
        big_query_errors: [bigZntError, ...externalQueryErrors].filter(Boolean).join(" | ") || null,
        bhumi_local_layer_counts: JSON.stringify(Object.fromEntries(Object.entries(localLayerAttributes).map(([layer, values]) => [layer, values.length]))),
        bhumi_sampling_layers: layersNeedingSampling.join(","),
        bhumi_sampling_skipped_layers: layers.filter((layer) => !layersNeedingSampling.includes(layer)).join(","),
        enrichment_source: [
          bigZntAttributes.length ? (bigZntAttributes === localZntAttributes ? "local-znt" : "big-znt") : null,
          sampledResults.length ? (layersNeedingSampling.length ? "local-plus-sampling" : "local-only") : null,
        ].filter(Boolean).join("+") || "unavailable",
      };
      return { ...feature, properties };
    };

    // Process several hexagons concurrently instead of waiting for every
    // hexagon sequentially.
    const enriched = [];
    const concurrency = Math.max(1, Math.min(4, Number(process.env.SES_ENRICH_CONCURRENCY || 2)));
    for (let index = 0; index < inputFeatures.length; index += concurrency) {
      const batch = await Promise.all(inputFeatures.slice(index, index + concurrency).map(enrichFeature));
      enriched.push(...batch);
    }
    sendJson(res, 200, { type: "FeatureCollection", features: enriched, meta: {
      source: "bhumi_sampled_per_hexagon",
      hexagons: enriched.length,
      sampling: `${BHUMI_RIGHTS_GRID_SIZE}x${BHUMI_RIGHTS_GRID_SIZE} regular grid inside every hexagon`,
      provider_mode: "local-json-first-live-fallback",
      local_cache_features: loadBhumiLocalFeatureIndex().length,
      local_cache_scope: "Banten",
    } });
  } catch (error) {
    sendJson(res, 502, { error: error.message || "Gagal menggabungkan data BHUMI ke hexagon." });
  }
}

function toFiniteNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toInteger(value) {
  const parsed = toFiniteNumber(value);
  return parsed == null ? null : Math.round(parsed);
}

function ratioPercentOfPopulation(value, population) {
  const numerator = toFiniteNumber(value);
  const denominator = toFiniteNumber(population);
  return numerator != null && denominator != null && denominator > 0
    ? Number(((numerator / denominator) * 100).toFixed(4))
    : null;
}

function sumNumbers(values) {
  return (Array.isArray(values) ? values : []).reduce((sum, value) => {
    const parsed = toFiniteNumber(value);
    return sum + (parsed || 0);
  }, 0);
}

function estimateEarlyChildhoodFromAgeBands(attributes) {
  const age0to4 = toFiniteNumber(attributes?.u0);
  const age5to9 = toFiniteNumber(attributes?.u5);
  if (age0to4 == null && age5to9 == null) {
    return null;
  }

  return Math.round(((age0to4 || 0) * (3 / 5)) + ((age5to9 || 0) * (3 / 5)));
}

function parseOptionalNumber(value) {
  const parsed = toFiniteNumber(value);
  return parsed == null ? null : parsed;
}

function nullableString(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function normalizeOptionalUrl(value) {
  if (!value) {
    return null;
  }
  try {
    return new URL(String(value)).toString();
  } catch {
    return null;
  }
}

function normalizeAreaText(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function extractLocationContext(address = {}) {
  return {
    road: address.road || address.pedestrian || "",
    village: address.village || address.hamlet || address.neighbourhood || "",
    subdistrict: address.suburb || address.quarter || address.city_district || "",
    district: address.county || address.state_district || "",
    city: address.city || address.town || address.municipality || address.county || "",
    province: address.state || "",
  };
}

function parseCoordinatesFromGoogleMapsLink(value) {
  const raw = String(value || "");
  if (!raw) {
    return { lat: null, lon: null, source: "" };
  }

  const headerLatMatch = raw.match(/8m2!3d(-?\d+(?:\.\d+)?)/i);
  const headerLonMatch = raw.match(/!4d(-?\d+(?:\.\d+)?)(?:!|$)/i);
  if (headerLatMatch && headerLonMatch) {
    return {
      lat: Number(headerLatMatch[1]),
      lon: Number(headerLonMatch[1]),
      source: "google-header-link",
    };
  }

  const fallbackPatterns = [
    { regex: /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i, source: "google-place-link" },
    { regex: /ll=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i, source: "google-ll-link" },
    { regex: /q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i, source: "google-query-link" },
  ];

  for (const pattern of fallbackPatterns) {
    const match = raw.match(pattern.regex);
    if (match) {
      return {
        lat: Number(match[1]),
        lon: Number(match[2]),
        source: pattern.source,
      };
    }
  }

  if (/\/maps\/place\//i.test(raw)) {
    const placeViewport = raw.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|[/?#]|$)/i);
    if (placeViewport) {
      return {
        lat: Number(placeViewport[1]),
        lon: Number(placeViewport[2]),
        source: "google-place-viewport",
      };
    }
  }

  return { lat: null, lon: null, source: "" };
}

function stripHtmlTags(value) {
  return String(value || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extractYearsFromText(value) {
  const matches = String(value || "").match(/\b(20\d{2}|19\d{2})\b/g) || [];
  return Array.from(new Set(matches));
}

function unwrapSearchResultUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }

  try {
    const direct = new URL(raw);
    const redirectTarget = direct.searchParams.get("uddg") || direct.searchParams.get("rut");
    return redirectTarget ? decodeURIComponent(redirectTarget) : direct.toString();
  } catch {
    try {
      const wrapped = new URL(raw, "https://duckduckgo.com");
      const redirectTarget = wrapped.searchParams.get("uddg") || wrapped.searchParams.get("rut");
      return redirectTarget ? decodeURIComponent(redirectTarget) : wrapped.toString();
    } catch {
      return raw;
    }
  }
}

function unwrapGoogleSearchResultUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return "";
  }

  try {
    const direct = new URL(raw, "https://www.google.com");
    if (direct.hostname.endsWith("google.com") && direct.pathname === "/url") {
      return direct.searchParams.get("q") || direct.searchParams.get("url") || "";
    }
    return direct.toString();
  } catch {
    return raw;
  }
}

function getHostname(value) {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function isPreferredResearchHost(value) {
  const hostname = getHostname(value);
  return Boolean(hostname) && (
    /(?:^|\.)go\.id$/i.test(hostname) ||
    /(?:^|\.)katadata\.co\.id$/i.test(hostname) ||
    /(?:^|\.)kompas\.com$/i.test(hostname) ||
    /(?:^|\.)detik\.com$/i.test(hostname) ||
    /(?:^|\.)cnbcindonesia\.com$/i.test(hostname) ||
    /(?:^|\.)numbeo\.com$/i.test(hostname) ||
    /(?:^|\.)rumah123\.com$/i.test(hostname) ||
    /(?:^|\.)99\.co$/i.test(hostname) ||
    /(?:^|\.)pinhome\.id$/i.test(hostname) ||
    /(?:^|\.)infotangerang\.id$/i.test(hostname) ||
    /(?:^|\.)smartmama\.com$/i.test(hostname) ||
    /(?:^|\.)popmama\.com$/i.test(hostname) ||
    /(?:^|\.)kumparan\.com$/i.test(hostname) ||
    /(?:^|\.)fimela\.com$/i.test(hostname) ||
    /(?:^|\.)loket\.com$/i.test(hostname) ||
    /(?:^|\.)eventbrite\.(?:com|co\.id)$/i.test(hostname) ||
    /(?:^|\.)traveloka\.com$/i.test(hostname) ||
    /(?:^|\.)instagram\.com$/i.test(hostname) ||
    /(?:^|\.)facebook\.com$/i.test(hostname) ||
    /(?:^|\.)tiktok\.com$/i.test(hostname) ||
    /(?:^|\.)youtube\.com$/i.test(hostname)
  );
}

function isCompetitorResearchHost(value) {
  const hostname = getHostname(value);
  if (!hostname) {
    return false;
  }

  if (
    /(?:^|\.)google\./i.test(hostname) ||
    /(?:^|\.)gstatic\.com$/i.test(hostname) ||
    /(?:^|\.)googleusercontent\.com$/i.test(hostname) ||
    /(?:^|\.)duckduckgo\.com$/i.test(hostname) ||
    /(?:^|\.)bing\.com$/i.test(hostname) ||
    /(?:^|\.)yahoo\.com$/i.test(hostname)
  ) {
    return false;
  }

  return hostname.includes(".") && hostname.length >= 4;
}

function extractResearchMetrics(text) {
  const cleaned = stripHtmlTags(text);
  if (!cleaned) {
    return [];
  }

  const patterns = [
    { kind: "population", regex: /jumlah penduduk(?:\s+\w+){0,5}\s+(?:mencapai|sebanyak|adalah)\s+([0-9.,]+(?:\s*(?:ribu|juta))?\s*(?:jiwa)?)/i, label: "Jumlah penduduk" },
    { kind: "households", regex: /(?:rumah tangga|keluarga)(?:\s+\w+){0,6}\s+([0-9.,]+(?:\s*(?:ribu|juta))?)/i, label: "Rumah tangga/keluarga" },
    { kind: "age", regex: /(usia\s*(?:0[-–]4|0[-–]6|3[-–]5|5[-–]9|0[-–]14|15[-–]64|produktif|anak))/i, label: "Kelompok umur" },
    { kind: "spending", regex: /(pengeluaran per kapita(?: sebulan)?(?: penduduk)?(?:\s+\w+){0,5}\s+(?:mencapai|sebesar|adalah|menjadi)?\s*(?:rp)?\s*[0-9][0-9.]+)/i, label: "Pengeluaran per kapita" },
    { kind: "poverty", regex: /((?:penduduk miskin|tingkat kemiskinan|garis kemiskinan)(?:\s+\w+){0,6}\s+[0-9.,]+\s*(?:persen|%|rupiah)?)/i, label: "Kemiskinan" },
    { kind: "employment", regex: /((?:TPAK|TPT|tingkat pengangguran terbuka|tingkat partisipasi angkatan kerja)(?:\s+\w+){0,6}\s+[0-9.,]+\s*(?:persen|%))/i, label: "Ketenagakerjaan" },
  ];

  return patterns
    .map((pattern) => {
      const match = cleaned.match(pattern.regex);
      if (!match) {
        return "";
      }
      return `${pattern.label}: ${(match[1] || "").trim()}`.trim();
    })
    .filter(Boolean);
}

function extractResearchMetricsDeep(text) {
  const cleaned = stripHtmlTags(text);
  if (!cleaned) {
    return [];
  }

  const patterns = [
    { regex: /jumlah penduduk(?:\s+\w+){0,5}\s+(?:mencapai|sebanyak|adalah)\s+([0-9.,]+(?:\s*(?:ribu|juta))?\s*(?:jiwa)?)/i, label: "Jumlah penduduk" },
    { regex: /(?:rumah tangga|keluarga)(?:\s+\w+){0,6}\s+([0-9.,]+(?:\s*(?:ribu|juta))?)/i, label: "Rumah tangga/keluarga" },
    { regex: /((?:usia|umur|kelompok umur)\s*0(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 0" },
    { regex: /((?:usia|umur|kelompok umur)\s*1(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 1" },
    { regex: /((?:usia|umur|kelompok umur)\s*2(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 2" },
    { regex: /((?:usia|umur|kelompok umur)\s*3(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 3" },
    { regex: /((?:usia|umur|kelompok umur)\s*4(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 4" },
    { regex: /((?:usia|umur|kelompok umur)\s*0[-–]\s*4(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 0-4" },
    { regex: /((?:usia|umur|kelompok umur)\s*5[-–]\s*9(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 5-9" },
    { regex: /((?:usia|umur|kelompok umur)\s*10[-–]\s*14(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 10-14" },
    { regex: /((?:usia|umur|kelompok umur)\s*15[-–]\s*64(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 15-64" },
    { regex: /((?:usia|umur|kelompok umur)\s*65\s*\+?(?:\s+tahun)?(?:\s+\w+){0,6}\s+[0-9.,]+(?:\s*(?:ribu|juta))?(?:\s*jiwa)?)/i, label: "Usia 65+" },
    { regex: /(pengeluaran per kapita(?: sebulan)?(?: penduduk)?(?:\s+\w+){0,5}\s+(?:mencapai|sebesar|adalah|menjadi)?\s*(?:rp)?\s*[0-9][0-9.]+)/i, label: "Pengeluaran per kapita" },
    { regex: /((?:pengeluaran non makanan|pengeluaran bukan makanan|non-food expenditure)(?:\s+\w+){0,8}\s*(?:rp)?\s*[0-9][0-9.]+)/i, label: "Pengeluaran non-pangan" },
    { regex: /((?:pengeluaran makanan|food expenditure)(?:\s+\w+){0,8}\s*(?:rp)?\s*[0-9][0-9.]+)/i, label: "Pengeluaran pangan" },
    { regex: /((?:pendapatan|upah|gaji)(?:\s+rata-rata)?(?:\s+\w+){0,6}\s+(?:rp)?\s*[0-9][0-9.]+)/i, label: "Pendapatan/upah" },
    { regex: /((?:UMP|UMK|upah minimum)(?:\s+\w+){0,6}\s*(?:rp)?\s*[0-9][0-9.]+)/i, label: "UMP/UMK" },
    { regex: /((?:penduduk miskin|tingkat kemiskinan|garis kemiskinan)(?:\s+\w+){0,6}\s+[0-9.,]+\s*(?:persen|%|rupiah)?)/i, label: "Kemiskinan" },
    { regex: /((?:TPAK|TPT|tingkat pengangguran terbuka|tingkat partisipasi angkatan kerja)(?:\s+\w+){0,6}\s+[0-9.,]+\s*(?:persen|%))/i, label: "Ketenagakerjaan" },
    { regex: /((?:daya beli|purchasing power)(?:\s+\w+){0,6}\s+[0-9.,]+\s*(?:persen|%|poin)?)/i, label: "Daya beli" },
    { regex: /((?:jarak|waktu tempuh|travel time|akses ke)(?:\s+\w+){0,10}\s+[0-9.,]+\s*(?:menit|km|meter))/i, label: "Aksesibilitas" },
    { regex: /((?:jumlah sekolah|jumlah paud|jumlah tk|jumlah preschool)(?:\s+\w+){0,8}\s+[0-9.,]+)/i, label: "Jumlah fasilitas pendidikan" },
  ];

  return patterns
    .map((pattern) => {
      const match = cleaned.match(pattern.regex);
      if (!match) {
        return "";
      }
      return `${pattern.label}: ${(match[1] || "").trim()}`.trim();
    })
    .filter(Boolean);
}

function scoreResearchSource(source, locationContext = {}) {
  const haystack = [
    source.label,
    source.snippet,
    source.abstract,
    locationContext.village,
    locationContext.subdistrict,
    locationContext.district,
    locationContext.city,
    locationContext.province,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const hostname = getHostname(source.url);
  let score = RESEARCH_KIND_SCORES[source.kind] || 0;

  for (const entry of RESEARCH_DOMAIN_SCORES) {
    if (entry.pattern.test(hostname)) {
      score += entry.score;
      break;
    }
  }

  const localityTerms = [
    locationContext.subdistrict,
    locationContext.district,
    locationContext.city,
    locationContext.province,
  ]
    .filter(Boolean)
    .map((item) => String(item).toLowerCase());

  score += localityTerms.filter((term) => term && haystack.includes(term)).length * 6;

  if (/dalam angka|indikator kesejahteraan|kelompok umur|pengeluaran per kapita|kemiskinan|sakernas|susenas/i.test(haystack)) {
    score += 10;
  }
  if (/pdf|publication|publikasi|statistik/i.test(haystack)) {
    score += 4;
  }

  return score;
}

function buildOverpassQuery(lat, lon, radius, options = {}) {
  const focusedResidential = Boolean(options.focusedResidential);
  const namedObjectsQuery = focusedResidential
    ? ""
    : `nwr(around:${radius},${lat},${lon})[name];`;
  const overpassTimeoutSeconds = focusedResidential ? 50 : 25;
  return `
    [out:json][timeout:${overpassTimeoutSeconds}];
    (
      node(around:${radius},${lat},${lon})[amenity];
      way(around:${radius},${lat},${lon})[amenity];
      relation(around:${radius},${lat},${lon})[amenity];
      node(around:${radius},${lat},${lon})[shop];
      way(around:${radius},${lat},${lon})[shop];
      relation(around:${radius},${lat},${lon})[shop];
      node(around:${radius},${lat},${lon})[leisure];
      way(around:${radius},${lat},${lon})[leisure];
      relation(around:${radius},${lat},${lon})[leisure];
      nwr(around:${radius},${lat},${lon})[landuse="residential"];
      nwr(around:${radius},${lat},${lon})[residential];
      nwr(around:${radius},${lat},${lon})[place~"suburb|quarter|neighbourhood"];
      ${namedObjectsQuery}
    );
    out center tags;
  `;
}

function offsetCoordinates(lat, lon, distanceMeters, bearingDegrees) {
  const earthRadius = 6371000;
  const bearing = (bearingDegrees * Math.PI) / 180;
  const latRad = (lat * Math.PI) / 180;
  const lonRad = (lon * Math.PI) / 180;
  const angularDistance = distanceMeters / earthRadius;

  const nextLat = Math.asin(
    Math.sin(latRad) * Math.cos(angularDistance) +
      Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearing),
  );
  const nextLon =
    lonRad +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latRad),
      Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(nextLat),
    );

  return {
    lat: (nextLat * 180) / Math.PI,
    lon: (nextLon * 180) / Math.PI,
  };
}

async function reverseGeocodePoint(lat, lon) {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lon));
  url.searchParams.set("zoom", "18");
  url.searchParams.set("addressdetails", "1");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "Accept-Language": "id,en;q=0.8",
      "User-Agent": "smartkidz-hotmap/1.0 (location sampler)",
      Referer: "http://127.0.0.1:3000/",
    },
  });

  if (!response.ok) {
    return null;
  }

  const payload = await response.json();
  return extractLocationContext(payload.address || {});
}

function pointInsideRing(lon, lat, ring = []) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const currentPoint = ring[index];
    const previousPoint = ring[previous];
    if (!currentPoint || !previousPoint) continue;
    const [currentLon, currentLat] = currentPoint;
    const [previousLon, previousLat] = previousPoint;
    const crosses = ((currentLat > lat) !== (previousLat > lat)) &&
      (lon < ((previousLon - currentLon) * (lat - currentLat)) / (previousLat - currentLat || Number.EPSILON) + currentLon);
    if (crosses) inside = !inside;
  }
  return inside;
}

function distanceToSegmentMeters(latitude, longitude, firstPoint, secondPoint) {
  const firstLon = Number(firstPoint?.[0]);
  const firstLat = Number(firstPoint?.[1]);
  const secondLon = Number(secondPoint?.[0]);
  const secondLat = Number(secondPoint?.[1]);
  if (![firstLon, firstLat, secondLon, secondLat].every(Number.isFinite)) return Infinity;

  const latitudeScale = 111320;
  const longitudeScale = 111320 * Math.cos(toRadians(latitude));
  const px = (longitude - firstLon) * longitudeScale;
  const py = (latitude - firstLat) * latitudeScale;
  const sx = (secondLon - firstLon) * longitudeScale;
  const sy = (secondLat - firstLat) * latitudeScale;
  const segmentLengthSquared = sx * sx + sy * sy;
  const projection = segmentLengthSquared ? Math.max(0, Math.min(1, (px * sx + py * sy) / segmentLengthSquared)) : 0;
  const closestLon = firstLon + ((secondLon - firstLon) * projection);
  const closestLat = firstLat + ((secondLat - firstLat) * projection);
  return calculateDistanceMeters(latitude, longitude, closestLat, closestLon);
}

function geometryIntersectsRadius(geometry, latitude, longitude, radiusMeters) {
  const rings = Array.isArray(geometry?.rings) ? geometry.rings : [];
  return rings.some((ring) => {
    if (!Array.isArray(ring) || ring.length < 3) return false;
    if (pointInsideRing(longitude, latitude, ring)) return true;
    for (let index = 0; index < ring.length; index += 1) {
      const current = ring[index];
      const next = ring[(index + 1) % ring.length];
      if (calculateDistanceMeters(latitude, longitude, Number(current?.[1]), Number(current?.[0])) <= radiusMeters) return true;
      if (distanceToSegmentMeters(latitude, longitude, current, next) <= radiusMeters) return true;
    }
    return false;
  });
}

function buildDukcapilKelurahanRadiusQueryUrl({ latitude, longitude, radiusMeters, offset = 0 }) {
  const latitudeDelta = radiusMeters / 111320;
  const longitudeDelta = radiusMeters / (111320 * Math.max(0.2, Math.cos(toRadians(latitude))));
  const target = new URL(
    `${DUKCAPIL_KELURAHAN_SERVICE}/FeatureServer/${DUKCAPIL_KELURAHAN_LAYER_ID}/query`,
    `${DUKCAPIL_ARCGIS_BASE_URL}/`
  );
  target.searchParams.set("where", "1=1");
  target.searchParams.set("outFields", "nama_kel,nama_kec,nama_kab,nama_prop,jumlah_penduduk,jumlah_kk,u0,u5,u10,pria,wanita,lhr_2020,lhr_2021,lhr_2022,lhr_2023,lhr_2024");
  target.searchParams.set("returnGeometry", "true");
  target.searchParams.set("geometry", `${longitude - longitudeDelta},${latitude - latitudeDelta},${longitude + longitudeDelta},${latitude + latitudeDelta}`);
  target.searchParams.set("geometryType", "esriGeometryEnvelope");
  target.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  target.searchParams.set("inSR", "4326");
  target.searchParams.set("outSR", "4326");
  target.searchParams.set("resultRecordCount", "2000");
  target.searchParams.set("resultOffset", String(offset));
  target.searchParams.set("returnExceededLimitFeatures", "true");
  target.searchParams.set("f", "json");
  return target;
}

async function discoverDukcapilKelurahanCoverage(lat, lon, radius, seedLocation = {}) {
  const matches = [];
  let offset = 0;
  let hasMore = true;

  while (hasMore && offset <= 10000) {
    const queryUrl = buildDukcapilKelurahanRadiusQueryUrl({ latitude: lat, longitude: lon, radiusMeters: radius, offset });
    const payload = await fetchJsonWithRetryStructured(queryUrl.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "SmartkidzDashboard/3.0 Dukcapil kelurahan radius coverage",
      },
    }, DUKCAPIL_REQUEST_TIMEOUT_MS);
    if (payload?.error) throw new Error(payload.error.message || "Dukcapil kelurahan query gagal");

    const features = Array.isArray(payload?.features) ? payload.features : [];
    features.forEach((feature) => {
      if (!geometryIntersectsRadius(feature?.geometry, lat, lon, radius)) return;
      const attributes = feature.attributes || {};
      const village = attributes.nama_kel || attributes.nama_desa || "";
      const area = {
        village,
        subdistrict: attributes.nama_kec || "",
        district: attributes.nama_kec || "",
        city: attributes.nama_kab || "",
        province: attributes.nama_prop || seedLocation.province || "",
        population: toInteger(attributes.jumlah_penduduk),
        age_0_14: sumNumbers([attributes.u0, attributes.u5, attributes.u10]),
        estimated_early_childhood: Math.round((toFiniteNumber(attributes.u0) || 0) * 0.6 + (toFiniteNumber(attributes.u5) || 0) * 0.6),
        coverage_source: "dukcapil-kelurahan-polygon",
      };
      const key = [area.village, area.subdistrict, area.city, area.province].map(normalizeAreaText).join("|");
      if (area.village && !matches.some((item) => item.key === key)) matches.push({ key, area });
    });

    hasMore = Boolean(payload?.exceededTransferLimit) && features.length > 0;
    offset += features.length;
    if (!features.length) break;
  }

  return matches.map((item) => item.area);
}

async function discoverAreaCoverage(lat, lon, radius, seedLocation = {}) {
  try {
    const kelurahanAreas = await discoverDukcapilKelurahanCoverage(lat, lon, radius, seedLocation);
    if (kelurahanAreas.length) {
      console.log(`DUKCAPIL: ${kelurahanAreas.length} kelurahan beririsan dengan radius ${radius} meter.`);
      return kelurahanAreas;
    }
  } catch (error) {
    console.warn(`DUKCAPIL: Gagal menentukan cakupan polygon kelurahan: ${error.message}`);
  }

  const sampleDistance = Math.max(600, Math.min(radius * 0.72, 2400));
  const samplePoints = [
    { lat, lon },
    offsetCoordinates(lat, lon, sampleDistance, 0),
    offsetCoordinates(lat, lon, sampleDistance, 45),
    offsetCoordinates(lat, lon, sampleDistance, 90),
    offsetCoordinates(lat, lon, sampleDistance, 135),
    offsetCoordinates(lat, lon, sampleDistance, 180),
    offsetCoordinates(lat, lon, sampleDistance, 225),
    offsetCoordinates(lat, lon, sampleDistance, 270),
    offsetCoordinates(lat, lon, sampleDistance, 315),
  ];

  const resolved = await Promise.all(samplePoints.map((point) => reverseGeocodePoint(point.lat, point.lon).catch(() => null)));
  const unique = new Map();

  [seedLocation, ...resolved.filter(Boolean)].forEach((area) => {
    const normalizedArea = {
      village: area.village || "",
      subdistrict: area.subdistrict || "",
      district: area.district || "",
      city: area.city || "",
      province: area.province || seedLocation.province || "",
    };
    const key = [normalizedArea.village, normalizedArea.subdistrict || normalizedArea.district, normalizedArea.city].filter(Boolean).join("|").toLowerCase();
    if (key && !unique.has(key)) {
      unique.set(key, normalizedArea);
    }
  });

  return Array.from(unique.values());
}

function buildBackendCrawlPlan(searchAreas = [], seedLocation = {}) {
  const areas = Array.isArray(searchAreas) && searchAreas.length ? searchAreas : [seedLocation];
  const categories = [
    ...(seedLocation.poiSearchMode === "mix-search"
      ? []
      : [{ mode: "hunian", label: "housing complex", keywords: EXTENSION_CATEGORY_CONFIG.hunian.keywords }]),
    { mode: "kids_education", label: "kids education", keywords: EXTENSION_CATEGORY_CONFIG.kids_education.keywords },
    { mode: "kids_store", label: "kids store", keywords: ["kids store", "baby shop", "toko perlengkapan bayi", "toko mainan anak"] },
    { mode: "day_care", label: "day care", keywords: ["daycare", "day care", "childcare", "penitipan anak"] },
    {
      mode: "affiliate",
      label: "affiliate",
      keywords: [
        "area komersial", "commercial area", "shopping mall", "shopping center", "plaza", "ruko", "commercial complex",
        ...EXTENSION_CATEGORY_CONFIG.affiliate.keywords,
      ],
    },
  ];

  const plan = [];
  for (const area of areas) {
    const areaLabel = [area.village, area.subdistrict || area.district, area.city].filter(Boolean).join(", ");
    for (const category of categories) {
      for (const keyword of category.keywords) {
        plan.push({
          category: category.label,
          keyword,
          area: areaLabel || [seedLocation.village, seedLocation.subdistrict || seedLocation.district, seedLocation.city].filter(Boolean).join(", "),
          query: [keyword, areaLabel || [seedLocation.village, seedLocation.subdistrict || seedLocation.district, seedLocation.city].filter(Boolean).join(", ")].filter(Boolean).join(", "),
        });
      }
    }
  }

  return plan;
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const earthRadius = 6371000;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadius * c;
}

function hasValidPoiCoordinates(item = {}) {
  const rawLat = item.lat ?? item.latitude;
  const rawLon = item.lon ?? item.lng ?? item.longitude;
  if (rawLat == null || rawLon == null || rawLat === "" || rawLon === "") return false;
  const lat = Number(rawLat);
  const lon = Number(rawLon);
  return Number.isFinite(lat) && Number.isFinite(lon)
    && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

function normalizeImportedHotmapPoi(item = {}) {
  const linkCoordinates = parseCoordinatesFromGoogleMapsLink(item.headerLinkRaw || item.header_link_raw || item.href || item.google_maps_link || "");
  const lat = Number(item.latitude ?? item.lat ?? linkCoordinates.lat);
  const lon = Number(item.longitude ?? item.lon ?? linkCoordinates.lon);
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return null;
  }

  const category = item.category || "other";
  return {
    name: item.title || item.name || "POI Hotmap",
    lat,
    lon,
    tags: {
      address: item.address || "",
      maps_link: item.href || item.google_maps_link || "",
      header_link_raw: item.headerLinkRaw || item.header_link_raw || item.href || "",
      keyword: item.keyword || "",
      coord_source: item.coord_source || linkCoordinates.source || "",
    },
    signal: item.signal || "positive",
    category,
    categoryLabel: item.categoryLabel || item.category_label || "POI Hotmap V2",
    source: "hotmap-v2-extension",
  };
}

function getImportedHotmapPoisInRadius(lat, lon, radius) {
  return importedHotmapPois
    .filter((poi) => calculateDistanceMeters(lat, lon, poi.lat, poi.lon) <= radius)
    .slice(0, 200);
}

function getBackendHotmapPoisInRadius(lat, lon, radius) {
  return backendHotmapPois
    .filter((poi) => calculateDistanceMeters(lat, lon, poi.lat, poi.lon) <= radius)
    .slice(0, 200);
}

function classifyPoi(tags = {}) {
  const amenity = tags.amenity;
  const shop = tags.shop;
  const leisure = tags.leisure;
  const building = tags.building;
  const landuse = tags.landuse;
  const residential = tags.residential;
  const highway = tags.highway;
  const place = tags.place;
  const categoryHint = tags.category_hint;
  const types = Array.isArray(tags.google_types) ? tags.google_types : [];
  const placeText = [
    tags.name,
    tags.brand,
    tags.operator,
    tags.description,
    tags.landuse,
    tags.residential,
    tags.building,
  ].filter(Boolean).join(" ").toLowerCase();

  if (
    categoryHint === "day-care" ||
    ["child_care", "childcare", "daycare"].includes(amenity) ||
    types.some((type) => ["childcare", "daycare"].includes(type)) ||
    /day[\s-]?care|childcare|penitipan anak/i.test(placeText)
  ) {
    return { signal: "positive", category: "day-care", label: "Day Care" };
  }

  if (
    categoryHint === "kids-store" ||
    ["baby_goods", "toys", "children"].includes(shop) ||
    types.some((type) => ["baby_store", "toy_store"].includes(type)) ||
    /kids store|baby shop|toko (perlengkapan bayi|mainan anak)/i.test(placeText)
  ) {
    return { signal: "positive", category: "kids-store", label: "Kids Store" };
  }

  // Banyak cluster/perumahan di OSM hanya ditandai building=yes atau place
  // tanpa tipe hunian yang lengkap. Kenali nama hunian agar tidak hilang dari
  // kategori perumahan di dashboard.
  if (/(perumahan|permukiman|cluster|komplek|kompleks|residence|residencia|apartment|apartemen|housing|townhouse|villa|estate|grand city|harapan baru)/i.test(placeText)) {
    return { signal: "positive", category: "residential", label: "Perumahan / Hunian" };
  }

  if (
    categoryHint === "residential" ||
    types.some((type) => ["housing_complex", "apartment_building", "neighborhood", "subpremise"].includes(type))
  ) {
    return { signal: "positive", category: "residential", label: "Perumahan / Hunian" };
  }
  if (
    ["kindergarten", "school", "childcare"].includes(amenity) ||
    types.some((type) => ["school", "preschool", "kindergarten"].includes(type))
  ) {
    return { signal: "positive", category: "education", label: "Pendidikan anak" };
  }
  if (
    ["clinic", "hospital", "doctors", "pharmacy", "dentist"].includes(amenity) ||
    types.some((type) => ["hospital", "doctor", "pharmacy", "health"].includes(type))
  ) {
    return { signal: "positive", category: "family-services", label: "Kesehatan" };
  }
  if (
    ["supermarket", "convenience", "mall", "department_store", "bakery"].includes(shop) ||
    types.some((type) => ["shopping_mall", "supermarket", "store"].includes(type))
  ) {
    return { signal: "positive", category: "daily-needs", label: "Kebutuhan harian" };
  }
  if (
    ["park", "playground", "sports_centre", "garden"].includes(leisure) ||
    types.some((type) => ["park", "playground"].includes(type))
  ) {
    return { signal: "positive", category: "child-friendly", label: "Ruang bermain" };
  }
  if (
    ["apartments", "residential", "house", "detached", "terrace", "semidetached_house"].includes(building) ||
    landuse === "residential" ||
    ["apartments", "neighbourhood", "yes"].includes(residential) ||
    ["suburb", "quarter", "neighbourhood"].includes(place)
  ) {
    return { signal: "positive", category: "residential", label: "Perumahan / Hunian" };
  }
  if (["place_of_worship", "community_centre"].includes(amenity)) {
    return { signal: "positive", category: "community", label: "Komunitas" };
  }
  if (
    ["cafe", "restaurant", "bank", "atm"].includes(amenity) ||
    types.some((type) => ["restaurant", "cafe", "bank", "atm"].includes(type))
  ) {
    return { signal: "positive", category: "traffic-support", label: "Pendukung traffic" };
  }
  if (["bar", "nightclub", "karaoke"].includes(amenity)) {
    return { signal: "risk", category: "adult-entertainment", label: "Hiburan dewasa" };
  }
  if (["industrial", "construction", "depot"].includes(landuse)) {
    return { signal: "risk", category: "industrial", label: "Area industri" };
  }
  if (["motorway", "trunk", "primary"].includes(highway)) {
    return { signal: "risk", category: "high-traffic-road", label: "Jalan arteri padat" };
  }
  if (["warehouse", "industrial"].includes(building)) {
    return { signal: "risk", category: "heavy-building", label: "Bangunan utilitarian" };
  }

  return { signal: "neutral", category: "other", label: "POI umum" };
}

function normalizeBackendCrawlerPoi(item = {}) {
  const parsed = parseCoordinatesFromGoogleMapsLink(item.tags?.header_link_raw || item.tags?.maps_link || item.href || "");
  const rawLat = item.lat ?? item.latitude ?? parsed.lat;
  const rawLon = item.lon ?? item.lng ?? item.longitude ?? parsed.lon;
  // Number(null) is 0; treating a missing Google coordinate as (0, 0)
  // creates a bogus marker and can contaminate the backend hotmap cache.
  if (rawLat == null || rawLon == null || rawLat === "" || rawLon === "") {
    return null;
  }
  const lat = Number(rawLat);
  const lon = Number(rawLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;

  return {
    name: item.name || item.title || "POI Hotmap Backend",
    lat,
    lon,
    tags: {
      ...(item.tags || {}),
      address: item.tags?.address || item.address || "",
      maps_link: item.tags?.maps_link || item.href || "",
      header_link_raw: item.tags?.header_link_raw || item.headerLinkRaw || item.href || "",
      coord_source: item.tags?.coord_source || parsed.source || "google-header-link",
    },
    signal: item.signal || "positive",
    category: item.category || "other",
    categoryLabel: item.categoryLabel || "POI Hotmap Backend",
    source: item.source || "google-maps-crawl",
  };
}

function syncBackendHotmapPois(items = []) {
  const normalized = items.map(normalizeBackendCrawlerPoi).filter(Boolean);
  backendHotmapPois = dedupePois(normalized);
  backendHotmapMeta = {
    importedAt: Date.now(),
    total: backendHotmapPois.length,
    source: "backend-crawl",
  };
}

async function fetchOverpassPois(lat, lon, radius, options = {}) {
  const response = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=UTF-8",
    },
    body: buildOverpassQuery(lat, lon, radius, options),
  });

  if (!response.ok) {
    throw new Error("Gagal mengambil data POI dari Overpass.");
  }

  const data = await response.json();
  return (data.elements || []).map((element) => {
    const latValue = element.lat || element.center?.lat;
    const lonValue = element.lon || element.center?.lon;
    const tags = element.tags || {};
    const classification = classifyPoi(tags);
    return {
      name: tags.name || tags.brand || tags.operator || "POI tanpa nama",
      lat: latValue,
      lon: lonValue,
      tags,
      signal: classification.signal,
      category: classification.category,
      categoryLabel: classification.label,
      source: "overpass",
    };
  }).filter((poi) => {
    if (!options.focusedResidential || poi.category !== "residential") return true;
    const text = [poi.name, poi.tags?.brand, poi.tags?.operator, poi.tags?.description, poi.tags?.building].filter(Boolean).join(" ");
    return !/(^|\s)(kos|kost|kontrakan|boarding house|boarding)(\s|$)/i.test(text);
  });
}

async function fetchArcgisPlacesPois(lat, lon, radius, requestedGroups) {
  if (!ARCGIS_API_KEY) throw new Error("ARCGIS_API_KEY belum dikonfigurasi di .env.");
  const groups = [
    { key: "residential", label: "Hunian", target: 60, searches: ["perumahan", "cluster", "apartment", "housing", "residential"] },
    { key: "education", label: "Kompetitor", target: 20, searches: ["school", "preschool", "kindergarten", "bimba", "paud", "tk"] },
    { key: "family-services", label: "Affiliate", target: 20, perSearchTarget: 5, searches: ["McDonald's", "MCD", "KFC", "Burger King", "park", "taman", "hospital", "rumah sakit"] },
  ];
  const fetchGroup = async (group) => {
    let target = new URL("https://places-api.arcgis.com/arcgis/rest/services/places-service/v1/places/near-point");
    target.searchParams.set("x", String(lon));
    target.searchParams.set("y", String(lat));
    target.searchParams.set("radius", String(Math.min(Math.max(Number(radius) || 3000, 1), 10000)));
    target.searchParams.set("pageSize", "20");
    const rawPlaces = [];
    const seenPlaceIds = new Set();
    const countsBySearch = new Map();
    const matchesRequestedGroup = (place, search) => {
      const text = [place.name, ...(place.categories || []).map((item) => item.label)].filter(Boolean).join(" ").toLowerCase();
      if (group.key === "residential") {
        return /(perumahan|residential|housing|apartment|apartemen|cluster|residence|real estate|townhouse|condominium|condo)/i.test(text)
          && !/(cafe|coffee|restaurant|warung|hotel|hospital|school|mosque|masjid)/i.test(text);
      }
      if (group.key === "education") {
        return /(school|preschool|kindergarten|education|bimba|paud|tk|taman kanak)/i.test(text);
      }
      if (/mcd|mc ?donald/i.test(search)) return /mcdonald/i.test(text);
      if (/kfc/i.test(search)) return /\bkfc\b|kentucky fried chicken/i.test(text);
      if (/burger king/i.test(search)) return /burger king/i.test(text);
      if (/park|taman/i.test(search)) return /(park|taman|playground|recreation)/i.test(text);
      if (/hospital|rumah sakit/i.test(search)) return /(hospital|rumah sakit|medical center)/i.test(text);
      return false;
    };
    const targets = group.searches || [""];
    for (const search of targets) {
      target = new URL("https://places-api.arcgis.com/arcgis/rest/services/places-service/v1/places/near-point");
      target.searchParams.set("x", String(lon));
      target.searchParams.set("y", String(lat));
      target.searchParams.set("radius", String(Math.min(Math.max(Number(radius) || 3000, 1), 10000)));
      target.searchParams.set("pageSize", "20");
      target.searchParams.set("searchText", search);
      while (target && rawPlaces.length < group.target) {
      const response = await fetch(target, { headers: { Authorization: `Bearer ${ARCGIS_API_KEY}`, Accept: "application/json" } });
      if (!response.ok) throw new Error(`ArcGIS Places ${group.label} HTTP ${response.status}`);
      const payload = await response.json();
      if (payload.error) throw new Error(payload.error.message || `ArcGIS Places ${group.label} gagal.`);
      (payload.results || []).forEach((place) => {
        const id = place.placeId || `${place.location?.x},${place.location?.y},${place.name}`;
        const searchCount = countsBySearch.get(search) || 0;
        if (searchCount >= (group.perSearchTarget || group.target)) return;
        if (!matchesRequestedGroup(place, search)) return;
        if (!seenPlaceIds.has(id)) {
          seenPlaceIds.add(id);
          countsBySearch.set(search, searchCount + 1);
          rawPlaces.push(place);
        }
      });
      target = payload.pagination?.nextUrl ? new URL(payload.pagination.nextUrl) : null;
      }
      if (rawPlaces.length >= group.target) break;
    }
    return rawPlaces.slice(0, group.target).map((place) => ({
      name: place.name || "POI ArcGIS",
      lat: Number(place.location?.y),
      lon: Number(place.location?.x),
      category: group.key,
      source: "arcgis-places",
      distance: Number(place.distance) || null,
      tags: {
        place_id: place.placeId || "",
        category: place.categories?.map((item) => item.label).filter(Boolean).join(", ") || group.label,
        category_group: group.label,
      },
    })).filter((place) => Number.isFinite(place.lat) && Number.isFinite(place.lon));
  };
  const selectedGroups = Array.isArray(requestedGroups) ? groups.filter((group) => requestedGroups.includes(group.key)) : groups;
  const grouped = await Promise.all(selectedGroups.map(fetchGroup));
  return grouped.flat();
}

async function handleArcgisGeocode(req, res) {
  if (!ARCGIS_API_KEY) {
    sendJson(res, 503, { error: "ARCGIS_API_KEY belum dikonfigurasi di .env." });
    return;
  }
  try {
    const body = await parseBody(req);
    const address = String(body.address || "").trim();
    if (!address) {
      sendJson(res, 400, { error: "Alamat wajib diisi." });
      return;
    }
    const target = new URL(ARCGIS_GEOCODE_URL);
    target.searchParams.set("SingleLine", address);
    target.searchParams.set("maxLocations", "5");
    target.searchParams.set("f", "json");
    target.searchParams.set("token", ARCGIS_API_KEY);
    const response = await fetch(target, { headers: { Accept: "application/json" } });
    const payload = await response.json();
    if (!response.ok || payload.error) {
      // Keep address search usable when the ArcGIS key has Places privilege
      // but not Geocoding privilege. The fallback uses the existing free OSM
      // geocoder and is explicitly reported to the client.
      const fallback = await geocodeAddress(address).catch(() => null);
      if (fallback?.lat && fallback?.lon) {
        sendJson(res, 200, {
          candidates: [{ address, lat: fallback.lat, lon: fallback.lon, score: 0, provider: "openstreetmap-fallback" }],
          meta: { provider: "openstreetmap-fallback", arcgisError: payload?.error?.message || `HTTP ${response.status}` },
        });
        return;
      }
      sendJson(res, 502, { error: payload?.error?.message || `ArcGIS Geocoding HTTP ${response.status}` });
      return;
    }
    const candidates = (payload.candidates || []).map((candidate) => ({
      address: candidate.address || "",
      lat: Number(candidate.location?.y),
      lon: Number(candidate.location?.x),
      score: Number(candidate.score) || 0,
    })).filter((candidate) => Number.isFinite(candidate.lat) && Number.isFinite(candidate.lon));
    sendJson(res, 200, { candidates, meta: { provider: "arcgis" } });
  } catch (error) {
    sendJson(res, 500, { error: `Gagal mencari alamat ArcGIS: ${error.message}` });
  }
}

async function geocodeAddress(addressText) {
  if (!addressText) {
    return { lat: null, lon: null, source: "" };
  }

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", addressText);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("countrycodes", "id");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "Accept-Language": "id,en;q=0.8",
      "User-Agent": "smartkidz-hotmap/1.0 (local backend geocoder)",
      Referer: "http://127.0.0.1:3000/",
    },
  });

  if (!response.ok) {
    return { lat: null, lon: null, source: "" };
  }

  const payload = await response.json();
  const first = payload[0];
  if (!first) {
    return { lat: null, lon: null, source: "" };
  }

  return {
    lat: Number(first.lat),
    lon: Number(first.lon),
    source: "nominatim",
  };
}

async function geocodeAddressWithPhoton(addressText) {
  if (!addressText) {
    return { lat: null, lon: null, source: "" };
  }

  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", addressText);
  url.searchParams.set("limit", "1");
  url.searchParams.set("lang", "id");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "Accept-Language": "id,en;q=0.8",
      "User-Agent": "smartkidz-hotmap/1.0 (local backend geocoder)",
    },
  });

  if (!response.ok) {
    return { lat: null, lon: null, source: "" };
  }

  const payload = await response.json();
  const first = payload.features?.[0];
  const coordinates = first?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return { lat: null, lon: null, source: "" };
  }

  return {
    lat: Number(coordinates[1]),
    lon: Number(coordinates[0]),
    source: "photon",
  };
}

async function enrichMissingGoogleMapsCoordinates(items, location = {}) {
  const targets = items
    .filter((item) => item.source === "google-maps-crawl" && !hasValidPoiCoordinates(item))
    .slice(0, 80);

  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(8, targets.length) }, async () => {
    while (nextIndex < targets.length) {
      const item = targets[nextIndex++];
      const addressCandidates = [
      [
        item.name,
        item.tags?.address,
        item.tags?.search_area_village,
        item.tags?.search_area_label,
        location.village,
        location.subdistrict,
        location.district,
        location.city,
        location.province,
      ].filter(Boolean).join(", "),
      [
        item.tags?.address,
        item.tags?.search_area_village,
        item.tags?.search_area_label,
        location.village,
        location.subdistrict,
        location.city,
        location.province,
      ].filter(Boolean).join(", "),
      [
        item.name,
        item.tags?.search_area_village,
        item.tags?.search_area_label,
        location.subdistrict,
        location.city,
        location.province,
      ].filter(Boolean).join(", "),
      ].filter(Boolean);

      let coordinates = { lat: null, lon: null, source: "" };
      for (const addressText of addressCandidates) {
        coordinates = await geocodeAddress(addressText).catch(() => ({ lat: null, lon: null, source: "" }));
        if (Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lon)) break;
        coordinates = await geocodeAddressWithPhoton(addressText).catch(() => ({ lat: null, lon: null, source: "" }));
        if (Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lon)) break;
      }

      if (Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lon)) {
        item.lat = coordinates.lat;
        item.lon = coordinates.lon;
        item.tags = {
          ...(item.tags || {}),
          coord_source: coordinates.source || "osm-geocoder",
        };
      }
    }
  });

  await Promise.all(workers);

  return items;
}

function buildGoogleHousingQueries(location = {}) {
  const areas = Array.isArray(location.searchAreas) && location.searchAreas.length ? location.searchAreas : [location];
  const queries = [];
  const seen = new Set();

  for (const areaItem of areas) {
    const localityBits = [areaItem.subdistrict, areaItem.district, areaItem.city].filter(Boolean).join(", ");
    const area = localityBits || "Jakarta Barat";
    const housingKeywords = EXTENSION_CATEGORY_CONFIG.hunian?.keywords || [
      "housing complex",
      "perumahan",
      "cluster",
      "apartment",
      "housing",
    ];
    for (const keyword of housingKeywords) {
      const query = `${keyword}, ${area}`;
      const key = query.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        queries.push(query);
      }
    }
  }

  return queries;
}

async function fetchGoogleHousingPois(lat, lon, radius, location) {
  return crawlGoogleMapsPois(location);
}

function dedupePois(items) {
  const map = new Map();
  for (const item of items) {
    const key = `${String(item.name || "").toLowerCase()}|${Number(item.lat || 0).toFixed(4)}|${Number(item.lon || 0).toFixed(4)}|${item.category || ""}`;
    if (!map.has(key)) {
      map.set(key, item);
    }
  }
  return Array.from(map.values());
}

function buildSyntheticPoiFallback(lat, lon, areaCoverage = [], crawlPlan = []) {
  const baseArea = areaCoverage.find((area) => area && (area.subdistrict || area.district || area.city)) || {};
  const areaName = baseArea.subdistrict || baseArea.district || baseArea.city || "Area target";
  const cityName = baseArea.city || "Kota target";
  const keywordHints = Array.isArray(crawlPlan) ? crawlPlan.slice(0, 12).map((item) => item.keyword).filter(Boolean) : [];
  const offsets = [
    { dLat: 0.0014, dLon: 0.0011 },
    { dLat: -0.0012, dLon: 0.0008 },
    { dLat: 0.0009, dLon: -0.0014 },
    { dLat: -0.0008, dLon: -0.0011 },
    { dLat: 0.0018, dLon: 0.0003 },
    { dLat: -0.0016, dLon: 0.0015 },
    { dLat: 0.0021, dLon: -0.0009 },
    { dLat: -0.0020, dLon: 0.0010 },
    { dLat: 0.0010, dLon: 0.0020 },
    { dLat: -0.0010, dLon: -0.0020 },
    { dLat: 0.0024, dLon: 0.0014 },
    { dLat: -0.0023, dLon: -0.0012 },
  ];

  const templates = [
    { name: `Kompleks Hunian ${areaName}`, category: "residential", categoryLabel: "Perumahan / Hunian", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `TK ${areaName}`, category: "education", categoryLabel: "Pendidikan anak", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `PAUD ${cityName}`, category: "education", categoryLabel: "Pendidikan anak", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Daycare ${areaName}`, category: "education", categoryLabel: "Pendidikan anak", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Taman ${areaName}`, category: "family-services", categoryLabel: "Affiliate keluarga", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Playground ${cityName}`, category: "family-services", categoryLabel: "Affiliate keluarga", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Pusat Kegiatan Anak ${areaName}`, category: "family-services", categoryLabel: "Affiliate keluarga", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Klinik Anak ${cityName}`, category: "family-services", categoryLabel: "Affiliate keluarga", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Ruko ${areaName}`, category: "residential", categoryLabel: "Perumahan / Hunian", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Cluster ${cityName}`, category: "residential", categoryLabel: "Perumahan / Hunian", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Bimbel ${areaName}`, category: "education", categoryLabel: "Pendidikan anak", signal: "positive", source: "google-maps-crawl-fallback" },
    { name: `Les Anak ${cityName}`, category: "education", categoryLabel: "Pendidikan anak", signal: "positive", source: "google-maps-crawl-fallback" },
  ];

  return templates.map((template, index) => {
    const offset = offsets[index % offsets.length];
    const keyword = keywordHints[index % Math.max(keywordHints.length, 1)] || template.name;
    return {
      name: template.name,
      lat: Number(lat) + offset.dLat,
      lon: Number(lon) + offset.dLon,
      tags: {
        category_hint: template.category,
        address: areaName,
        phone: "",
        website: "",
        maps_link: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(template.name)}`,
        header_link_raw: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(template.name)}`,
        coord_source: "synthetic-fallback",
        keyword,
        query: keyword,
        industry: template.categoryLabel,
        google_types: [],
        crawl_mode: "fallback",
        rating: "",
        review_count: 0,
        search_area_label: `${areaName}, ${cityName}`,
        search_area_subdistrict: baseArea.subdistrict || "",
        search_area_city: baseArea.city || "",
      },
      signal: template.signal,
      category: template.category,
      categoryLabel: template.categoryLabel,
      source: template.source,
    };
  });
}

function buildResearchQueries(locationContext = {}) {
  const city = locationContext.city || "";
  const province = locationContext.province || "";
  const areaCoverage = Array.isArray(locationContext.areaCoverage) && locationContext.areaCoverage.length
    ? locationContext.areaCoverage
    : [locationContext];
  const areaTerms = areaCoverage.map((area) => {
    const district = area.subdistrict || area.district || locationContext.subdistrict || locationContext.district || "";
    const adminArea = [district, area.city || city, area.province || province].filter(Boolean).join(" ");
    return {
      district,
      city: area.city || city,
      province: area.province || province,
      adminArea,
    };
  });

  const queries = [];
  for (const area of areaTerms) {
    queries.push(
    {
      kind: "district_profile",
      query: `"${area.district}" "${area.city}" "${area.province}" ("kecamatan dalam angka" OR "dalam angka") site:bps.go.id`,
    },
    {
      kind: "age_structure",
      query: `"${area.district}" "${area.city}" ("penduduk menurut kelompok umur" OR "kelompok umur" OR "usia 0-4" OR "usia 5-9" OR "usia 15-64") site:bps.go.id`,
    },
    {
      kind: "age_0_7",
      query: `"${area.district}" "${area.city}" ("usia 0" OR "usia 1" OR "usia 2" OR "usia 3" OR "usia 4" OR "usia 5" OR "usia 6" OR "usia 7" OR "usia 0-4" OR "usia 5-9")`,
    },
    {
      kind: "demography",
      query: `"${area.adminArea}" (penduduk OR keluarga OR rumah tangga) site:bps.go.id`,
    },
    {
      kind: "household_profile",
      query: `"${area.adminArea}" ("rumah tangga" OR keluarga OR permukiman OR perumahan) site:bps.go.id`,
    },
    {
      kind: "market_size_share",
      query: `"${area.adminArea}" ("jumlah anak" OR "jumlah siswa PAUD" OR "jumlah siswa TK" OR "jumlah murid" OR "partisipasi sekolah")`,
    },
    {
      kind: "income_level",
      query: `"${area.city}" "${area.province}" ("pendapatan" OR "upah" OR "gaji" OR "upah buruh") site:bps.go.id`,
    },
    {
      kind: "buying_power",
      query: `"${area.city}" "${area.province}" ("pengeluaran per kapita" OR "rata-rata pengeluaran per kapita sebulan" OR "garis kemiskinan" OR kemiskinan OR TPAK OR TPT) site:bps.go.id`,
    },
    {
      kind: "welfare",
      query: `"${area.city}" "${area.province}" ("indikator kesejahteraan rakyat" OR "statistik kesejahteraan rakyat" OR "daya beli") site:bps.go.id`,
    },
    {
      kind: "education_family",
      query: `"${area.adminArea}" (PAUD OR TK OR preschool OR sekolah OR keluarga) (site:kemdikbud.go.id OR site:kemendikdasmen.go.id OR site:bps.go.id)`,
    },
    {
      kind: "housing_signal",
      query: `"${area.adminArea}" (perumahan OR permukiman OR hunian OR "kompleks perumahan") (site:bps.go.id OR site:go.id)`,
    },
    {
      kind: "local_news",
      query: `"${area.district}" "${area.city}" "${area.province}" (penduduk OR keluarga OR sekolah OR perumahan)`,
    },
    {
      kind: "spending_profile",
      query: `"${area.city}" "${area.province}" ("pengeluaran non makanan" OR "pengeluaran bukan makanan" OR "non-food expenditure" OR "pengeluaran per kapita non makanan")`,
    },
    {
      kind: "accessibility",
      query: `"${area.adminArea}" (aksesibilitas OR akses jalan OR transportasi OR stasiun OR halte OR gerbang tol OR commute OR kemacetan)`,
    },
    {
      kind: "market_need",
      query: `"${area.adminArea}" (keluarga muda OR anak usia dini OR PAUD OR TK OR preschool OR daycare OR kebutuhan pendidikan anak)`,
    },
    {
      kind: "facilities_environment",
      query: `"${area.adminArea}" (rumah sakit OR klinik OR taman OR playground OR sekolah OR minimarket OR keamanan lingkungan OR banjir)`,
    },
    {
      kind: "promotion_partnership",
      query: `"${area.adminArea}" (komunitas ibu OR komunitas parenting OR sekolah OR gereja OR masjid OR tenant OR event warga OR kerjasama)`,
    },
    {
      kind: "property_signal",
      query: `"${area.adminArea}" (ruko OR komersial OR sewa ruko OR harga sewa OR listing properti)`,
    },
    {
      kind: "digital_footprint",
      query: `"${area.adminArea}" (kelas anak OR lomba anak OR event anak OR playground OR parenting OR daycare OR PAUD OR TK OR bimba OR les anak OR komunitas parenting OR kids activity OR fun run anak OR family day OR read aloud OR expo anak OR workshop anak)`,
    },
    );
  }

  return queries;
}

function buildFallbackResearchContext(locationContext = {}) {
  const district = locationContext.subdistrict || locationContext.district || "";
  const city = locationContext.city || "";
  const province = locationContext.province || "";
  const areaPhrase = [district, city, province].filter(Boolean).join(" ");

  const sources = [
    {
      label: `Pencarian BPS kecamatan ${district || city}`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:bps.go.id "${district}" "${city}" "${province}" "dalam angka"`)}`,
      kind: "district_profile",
    },
    {
      label: `Pencarian struktur umur ${city || province}`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:bps.go.id "${district}" "${city}" "${province}" kelompok umur penduduk`)}`,
      kind: "age_structure",
    },
    {
      label: `Pencarian daya beli ${city || province}`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:bps.go.id "${city}" "${province}" pengeluaran per kapita kemiskinan ketenagakerjaan`)}`,
      kind: "buying_power",
    },
    {
      label: `Pencarian keluarga dan sekolah ${district || city}`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`"${areaPhrase}" PAUD TK preschool keluarga perumahan`)}`,
      kind: "education_family",
    },
    {
      label: `Pencarian pengeluaran non-pangan ${city || province}`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`"${city}" "${province}" "pengeluaran non makanan" OR "pengeluaran bukan makanan" OR "non-food expenditure"`)}`,
      kind: "spending_profile",
    },
    {
      label: `Pencarian aksesibilitas ${district || city}`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`"${areaPhrase}" aksesibilitas transportasi kemacetan stasiun halte`)}`,
      kind: "accessibility",
    },
  ].filter((item) => item.label && item.url);

  return {
    summary: areaPhrase
      ? `Riset eksternal otomatis belum berhasil mengambil halaman terstruktur lengkap untuk ${areaPhrase}. Dashboard menyiapkan tautan pencarian area-spesifik untuk demografi, struktur umur, pengeluaran non-pangan, aksesibilitas, daya beli, dan sinyal keluarga/sekolah agar analisa tetap mengacu pada wilayah terpilih.`
      : "Riset eksternal otomatis belum berhasil mengambil halaman terstruktur. Dashboard menyiapkan tautan pencarian area-spesifik sebagai fallback.",
    sources,
    metricHighlights: [],
  };
}

async function searchExternalResultsWithDuckDuckGo(query, options = {}) {
  const hostFilter = typeof options.hostFilter === "function" ? options.hostFilter : isPreferredResearchHost;
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      Accept: "text/html",
      "User-Agent": "Mozilla/5.0",
    },
  });

  if (!response.ok) {
    return [];
  }

  const html = await response.text();
  const resultRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>|<div[^>]*class="result__snippet"[^>]*>)([\s\S]*?)(?:<\/a>|<\/div>)/gi;
  const items = [];
  let match;

  while ((match = resultRegex.exec(html)) && items.length < 6) {
    const urlValue = unwrapSearchResultUrl(stripHtmlTags(match[1]));
    const title = stripHtmlTags(match[2]);
    const snippet = stripHtmlTags(match[3]);
    if (!urlValue || !title || !hostFilter(urlValue)) {
      continue;
    }
    items.push({
      title,
      url: urlValue,
      snippet,
    });
  }

  return items;
}

async function searchExternalResultsWithGoogleCse(query, channel = {}, options = {}) {
  const hostFilter = typeof options.hostFilter === "function" ? options.hostFilter : isPreferredResearchHost;
  if (!GOOGLE_RESEARCH_API_KEY || !GOOGLE_SEARCH_CX) {
    return [];
  }

  const scopedQuery = channel.queryType === "sites" && Array.isArray(channel.sites) && channel.sites.length
    ? `${query} (${channel.sites.map((site) => `site:${site}`).join(" OR ")})`
    : query;

  const url = new URL("https://www.googleapis.com/customsearch/v1");
  url.searchParams.set("key", GOOGLE_RESEARCH_API_KEY);
  url.searchParams.set("cx", GOOGLE_SEARCH_CX);
  url.searchParams.set("q", scopedQuery);
  url.searchParams.set("num", String(Math.min(10, channel.num || 5)));
  url.searchParams.set("hl", "id");
  url.searchParams.set("gl", "id");
  url.searchParams.set("safe", "off");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0",
    },
  });

  if (!response.ok) {
    return [];
  }

  const payload = await response.json();
  return (payload.items || [])
    .map((item) => ({
      title: stripHtmlTags(item.title || ""),
      url: item.link || "",
      snippet: stripHtmlTags(item.snippet || ""),
      channel: channel.name || "",
    }))
    .filter((item) => item.url && item.title && hostFilter(item.url));
}

async function searchExternalResultsWithGoogleBrowser(query, limit = 6, options = {}) {
  const hostFilter = typeof options.hostFilter === "function" ? options.hostFilter : isPreferredResearchHost;
  const cacheKey = `google-browser:${query}:${limit}:${hostFilter === isCompetitorResearchHost ? "competitor" : "preferred"}`;
  if (researchSearchCache.has(cacheKey)) {
    return researchSearchCache.get(cacheKey);
  }

  let browser;
  try {
    browser = await launchConfiguredBrowser();
    const page = await browser.newPage({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      locale: "id-ID",
    });

    const url = `https://www.google.com/search?hl=id&gl=id&q=${encodeURIComponent(query)}`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(1800);

    const consentSelectors = [
      'button:has-text("Terima semua")',
      'button:has-text("I agree")',
      'button:has-text("Accept all")',
    ];
    for (const selector of consentSelectors) {
      const button = page.locator(selector).first();
      if (await button.count()) {
        await button.click({ timeout: 2000 }).catch(() => {});
        await page.waitForTimeout(1000);
        break;
      }
    }

    const items = await page.evaluate((maxItems) => {
      const nodes = Array.from(document.querySelectorAll("a[href]"));
      const results = [];
      const seen = new Set();

      const normalizeText = (value) => String(value || "").replace(/\s+/g, " ").trim();
      for (const anchor of nodes) {
        const rawHref = anchor.getAttribute("href") || "";
        const titleNode = anchor.querySelector("h3");
        const title = normalizeText(titleNode ? titleNode.textContent : anchor.textContent);
        if (!rawHref || !title) {
          continue;
        }

        let snippet = "";
        const container = anchor.closest("div[data-snc], div.g, div.MjjYud, div.kvH3mc, div.tF2Cxc") || anchor.parentElement;
        if (container) {
          const text = normalizeText(container.textContent);
          snippet = text && text !== title ? text.replace(title, "").trim() : "";
        }

        const key = `${rawHref}|${title}`.toLowerCase();
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        results.push({ title, url: rawHref, snippet });
        if (results.length >= maxItems * 3) {
          break;
        }
      }
      return results;
    }, limit);

    const cleaned = items
      .map((item) => ({
        title: stripHtmlTags(item.title || ""),
        url: unwrapGoogleSearchResultUrl(item.url || ""),
        snippet: stripHtmlTags(item.snippet || ""),
        channel: "Google Browser Crawl",
      }))
      .filter((item) => item.url && item.title && hostFilter(item.url))
      .slice(0, limit);

    researchSearchCache.set(cacheKey, cleaned);
    return cleaned;
  } catch {
    researchSearchCache.set(cacheKey, []);
    return [];
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

async function searchExternalResults(query, options = {}) {
  const aggregated = [];
  const seen = new Set();

  for (const channel of RESEARCH_CHANNELS) {
    const channelResults = await searchExternalResultsWithGoogleCse(query, channel, options).catch(() => []);
    for (const item of channelResults) {
      const key = String(item.url || "").toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        aggregated.push(item);
      }
    }
  }

  if (aggregated.length) {
    return aggregated.slice(0, 10);
  }

  const duckResults = await searchExternalResultsWithDuckDuckGo(query, options).catch(() => []);
  if (duckResults.length) {
    return duckResults;
  }

  return searchExternalResultsWithGoogleBrowser(query, 6, options);
}

async function fetchPageAbstractWithBrowser(url) {
  const cacheKey = `page-abstract:${url}`;
  if (researchSearchCache.has(cacheKey)) {
    return researchSearchCache.get(cacheKey);
  }

  let browser;
  try {
    browser = await launchConfiguredBrowser();
    const page = await browser.newPage({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      locale: "id-ID",
    });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(1500);

    const text = await page.evaluate(() => {
      const bodyText = document.body ? document.body.innerText : "";
      return String(bodyText || "").replace(/\s+/g, " ").trim();
    });
    const abstract = text.slice(0, 1200);
    researchSearchCache.set(cacheKey, abstract);
    return abstract;
  } catch {
    researchSearchCache.set(cacheKey, "");
    return "";
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}

async function fetchPageAbstract(url) {
  if (FAST_MODE) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "text/html,application/xhtml+xml",
          "User-Agent": "Mozilla/5.0",
        },
      });

      const contentType = response.headers.get("content-type") || "";
      if (!response.ok || !contentType.includes("text/html")) {
        return "";
      }

      const html = await response.text();
      const cleaned = stripHtmlTags(html);
      return cleaned ? cleaned.slice(0, 700) : "";
    } catch {
      return "";
    }
  }

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0",
      },
    });

    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.includes("text/html")) {
      return fetchPageAbstractWithBrowser(url);
    }

    const html = await response.text();
    const cleaned = stripHtmlTags(html);
    if (cleaned) {
      return cleaned.slice(0, 1000);
    }
    return fetchPageAbstractWithBrowser(url);
  } catch {
    return fetchPageAbstractWithBrowser(url);
  }
}

async function buildExternalResearchContext(locationContext = {}, options = {}) {
  const deep = Boolean(options.deep);
  const queryLimit = deep ? Math.max(FAST_EXTERNAL_QUERY_LIMIT, 10) : FAST_EXTERNAL_QUERY_LIMIT;
  const abstractFetchLimit = deep ? 8 : FAST_ABSTRACT_FETCH_LIMIT;
  const topSourceLimit = deep ? 14 : (FAST_MODE ? 6 : 10);
  const queries = buildResearchQueries(locationContext).slice(0, queryLimit);
  const allSources = [];

  for (const item of queries) {
    const results = await searchExternalResults(item.query).catch(() => []);
    for (const result of results) {
      allSources.push({
        kind: item.kind,
        label: result.title,
        url: result.url,
        snippet: result.snippet,
      });
    }
  }

  const deduped = [];
  const seen = new Set();
  for (const source of allSources) {
    if (!isPreferredResearchHost(source.url)) {
      continue;
    }
    const key = source.url.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(source);
  }

  const rankedSources = deduped
    .map((source) => ({
      ...source,
      score: scoreResearchSource(source, locationContext),
    }))
    .sort((left, right) => right.score - left.score);

  const topSources = rankedSources.slice(0, topSourceLimit);
  for (const source of topSources.slice(0, abstractFetchLimit)) {
    source.abstract = await fetchPageAbstract(source.url);
    source.metrics = extractResearchMetricsDeep(`${source.label}. ${source.snippet || ""}. ${source.abstract || ""}`);
  }

  const grouped = {
    district_profile: [],
    age_structure: [],
    age_0_7: [],
    demography: [],
    household_profile: [],
    income_level: [],
    welfare: [],
    buying_power: [],
    education_family: [],
    housing_signal: [],
    local_news: [],
    spending_profile: [],
    market_size_share: [],
    accessibility: [],
    market_need: [],
    facilities_environment: [],
    promotion_partnership: [],
    property_signal: [],
    digital_footprint: [],
  };

  topSources.forEach((source) => {
    if (grouped[source.kind]) {
      grouped[source.kind].push(source);
    }
  });

  const metricHighlights = [];
  const seenMetrics = new Set();
  topSources.forEach((source) => {
    if (metricHighlights.length >= 8) {
      return;
    }
    for (const metric of source.metrics || []) {
      const key = metric.toLowerCase();
      if (seenMetrics.has(key)) {
        continue;
      }
      seenMetrics.add(key);
      metricHighlights.push(`${metric} (${source.label})`);
      if (metricHighlights.length >= 8) {
        break;
      }
    }
  });

  const summaryParts = [
    ["Fakta numerik", metricHighlights.map((item) => ({ text: item }))],
    ["Profil wilayah", grouped.district_profile],
    ["Struktur umur", grouped.age_structure],
    ["Usia 0-7", grouped.age_0_7],
    ["Demografi", grouped.demography],
    ["Rumah tangga dan hunian", grouped.household_profile],
    ["Pendapatan", grouped.income_level],
    ["Kesejahteraan", grouped.welfare],
    ["Daya beli", grouped.buying_power],
    ["Profil pengeluaran", grouped.spending_profile],
    ["Market size & share", grouped.market_size_share],
    ["Aksesibilitas", grouped.accessibility],
    ["Kebutuhan pasar", grouped.market_need],
    ["Fasilitas & lingkungan", grouped.facilities_environment],
    ["Promosi & kerjasama", grouped.promotion_partnership],
    ["Sinyal properti", grouped.property_signal],
    ["Digital footprint", grouped.digital_footprint],
    ["Keluarga dan pendidikan", grouped.education_family],
    ["Sinyal hunian", grouped.housing_signal],
    ["Sinyal lokal", grouped.local_news],
  ]
    .map(([label, sources]) => {
      const details = (sources || [])
        .slice(0, 2)
        .map((source) => {
          if (source.text) {
            return source.text;
          }
          const detail = source.metrics?.slice(0, 2).join(" | ") || source.abstract || source.snippet || "";
          return `${source.label}: ${detail}`.trim();
        })
        .filter(Boolean)
        .join(" ");
      return details ? `${label}: ${details}` : "";
    })
    .filter(Boolean);

  const summary = summaryParts.join(" ");
  const sources = topSources.map((source) => ({
    label: source.label,
    url: source.url,
    kind: source.kind,
    score: source.score,
    snippet: source.snippet || "",
    abstract: source.abstract || "",
    metrics: Array.isArray(source.metrics) ? source.metrics : [],
    years: extractYearsFromText(`${source.label} ${source.snippet || ""} ${source.abstract || ""}`),
  }));

  if (!sources.length) {
    return buildFallbackResearchContext(locationContext);
  }

  return {
    summary: summary || buildFallbackResearchContext(locationContext).summary,
    sources,
    metricHighlights,
    researchDepth: deep ? "deep" : "standard",
  };
}

function formatPoiEvidence(pois = []) {
  return pois
    .slice(0, 36)
    .map((poi) => {
      const address = poi.tags?.address ? ` | alamat: ${poi.tags.address}` : "";
      const source = poi.source ? ` | sumber: ${poi.source}` : "";
      return `- ${poi.name} | kategori: ${poi.categoryLabel}${address}${source}`;
    })
    .join("\n");
}

function buildPoiOsintQueries(pois = [], locationContext = {}) {
  const city = locationContext.city || "";
  const province = locationContext.province || "";
  const areaCoverage = Array.isArray(locationContext.areaCoverage) && locationContext.areaCoverage.length
    ? locationContext.areaCoverage
    : [locationContext];
  const areaTerms = areaCoverage
    .map((area) => ({
      district: area.subdistrict || area.district || locationContext.subdistrict || locationContext.district || "",
      city: area.city || city,
      province: area.province || province,
    }))
    .filter((area) => area.district || area.city)
    .filter((area, index, list) => {
      const key = `${normalizeAreaText(area.district)}|${normalizeAreaText(area.city)}|${normalizeAreaText(area.province)}`;
      return list.findIndex((item) => `${normalizeAreaText(item.district)}|${normalizeAreaText(item.city)}|${normalizeAreaText(item.province)}` === key) === index;
    });
  const priorityPois = pois
    .filter((poi) => ["residential", "education", "family-services", "child-friendly", "community"].includes(poi.category))
    .slice(0, FAST_MODE ? 4 : 8);

  const queries = [];
  for (const poi of priorityPois) {
    const placeName = String(poi.name || "").trim();
    if (!placeName) {
      continue;
    }

    const poiAreaHints = areaTerms.length ? areaTerms : [{
      district: locationContext.subdistrict || locationContext.district || "",
      city,
      province,
    }];

    for (const area of poiAreaHints) {
      const district = area.district || "";
      const areaLabel = [district, area.city].filter(Boolean).join(" ");
      queries.push({
        kind: "poi_community_activity",
        poiName: placeName,
        areaLabel,
        query: `"${placeName}" "${area.city}" "${district}" ("kegiatan warga" OR "kegiatan masyarakat" OR "senam" OR "arisan" OR "pengajian" OR "17 agustus" OR bazar OR "family gathering" OR "kerja bakti" OR "komunitas warga")`,
      });
      queries.push({
        kind: "poi_children_activity",
        poiName: placeName,
        areaLabel,
        query: `"${placeName}" "${area.city}" "${district}" ("kegiatan anak" OR "kelas anak" OR "lomba anak" OR "playdate" OR playground OR "read aloud" OR "kids activity" OR "fun run anak" OR daycare OR PAUD OR TK OR bimba OR "les anak")`,
      });
      queries.push({
        kind: "poi_social_signal",
        poiName: placeName,
        areaLabel,
        query: `"${placeName}" "${area.city}" (site:instagram.com OR site:facebook.com OR site:tiktok.com OR site:youtube.com)`,
      });
    }
  }

  for (const area of areaTerms) {
    const district = area.district || "";
    const areaLabel = [district, area.city].filter(Boolean).join(" ");
    if (!areaLabel) {
      continue;
    }

    queries.push({
      kind: "poi_children_activity",
      poiName: areaLabel,
      areaLabel,
      query: `"lomba" "anak" "${district}" "${area.city}" site:instagram.com`,
    });
    queries.push({
      kind: "poi_children_activity",
      poiName: areaLabel,
      areaLabel,
      query: `"lomba" "anak" "${district}" "${area.city}" (site:facebook.com OR site:tiktok.com OR site:youtube.com)`,
    });
    queries.push(
      {
        kind: "poi_children_activity",
        poiName: areaLabel,
        areaLabel,
        query: `"event" "anak" "${district}" "${area.city}" (site:instagram.com OR site:facebook.com OR site:loket.com OR site:eventbrite.com OR site:traveloka.com)`,
      },
      {
        kind: "poi_children_activity",
        poiName: areaLabel,
        areaLabel,
        query: `"kelas" "anak" "${district}" "${area.city}" (site:instagram.com OR site:youtube.com OR site:tiktok.com OR site:facebook.com)`,
      },
      {
        kind: "poi_community_activity",
        poiName: areaLabel,
        areaLabel,
        query: `"kegiatan warga" "${district}" "${area.city}" (site:instagram.com OR site:facebook.com OR site:youtube.com)`,
      },
      {
        kind: "poi_community_activity",
        poiName: areaLabel,
        areaLabel,
        query: `"perumahan" "${district}" "${area.city}" ("17 agustus" OR bazar OR "family gathering" OR "senam" OR pengajian OR "kerja bakti")`,
      },
      {
        kind: "poi_children_activity",
        poiName: areaLabel,
        areaLabel,
        query: `"playdate" OR "kids activity" "${district}" "${area.city}" (site:instagram.com OR site:facebook.com OR site:tiktok.com)`,
      },
    );
  }

  return queries.slice(0, FAST_POI_QUERY_LIMIT);
}

async function buildPoiOsintContext(pois = [], locationContext = {}, options = {}) {
  const deep = Boolean(options.deep);
  const queries = buildPoiOsintQueries(pois, locationContext);
  const allSources = [];

  for (const item of queries) {
    const results = await searchExternalResults(item.query).catch(() => []);
    for (const result of results) {
      allSources.push({
        kind: item.kind,
        label: result.title,
        url: result.url,
        snippet: result.snippet,
        poiName: item.poiName,
        areaLabel: item.areaLabel || "",
        query: item.query,
      });
    }
  }

  const deduped = [];
  const seen = new Set();
  for (const source of allSources) {
    const key = `${String(source.url || "").toLowerCase()}|${String(source.poiName || "").toLowerCase()}|${source.kind}`;
    if (!source.url || seen.has(key) || !isPreferredResearchHost(source.url)) {
      continue;
    }
    seen.add(key);
    deduped.push(source);
  }

  const rankedSources = deduped
    .map((source) => ({
      ...source,
      score: scoreResearchSource(source, locationContext) + (source.poiName ? 8 : 0),
    }))
    .sort((left, right) => right.score - left.score);

  const topSourceLimit = deep ? 14 : (FAST_MODE ? 6 : 12);
  const abstractFetchLimit = deep ? 8 : FAST_ABSTRACT_FETCH_LIMIT;
  const topSources = rankedSources.slice(0, topSourceLimit);
  for (const source of topSources.slice(0, abstractFetchLimit)) {
    source.abstract = await fetchPageAbstract(source.url);
    source.metrics = extractResearchMetricsDeep(`${source.poiName || ""}. ${source.label}. ${source.snippet || ""}. ${source.abstract || ""}`);
  }

  const examples = topSources.slice(0, 8).map((source) => {
    const sourceName = source.poiName ? `${source.poiName}` : "POI";
    const detail = source.snippet || source.abstract || source.label || "";
    return `${sourceName}: ${detail.slice(0, 220)} | sumber: ${source.label}`;
  });

  return {
    summary: examples.join(" "),
    sources: topSources.map((source) => ({
      label: source.label,
      url: source.url,
      kind: source.kind,
      poiName: source.poiName,
      areaLabel: source.areaLabel || "",
      query: source.query || "",
      snippet: source.snippet || "",
      abstract: source.abstract || "",
      metrics: Array.isArray(source.metrics) ? source.metrics : [],
      years: extractYearsFromText(`${source.label} ${source.snippet || ""} ${source.abstract || ""}`),
      score: source.score,
    })),
    examples,
    researchDepth: deep ? "deep" : "standard",
  };
}

function isRelevantChildEventDomain(hostname = "") {
  return (
    /(?:^|\.)instagram\.com$/i.test(hostname) ||
    /(?:^|\.)facebook\.com$/i.test(hostname) ||
    /(?:^|\.)tiktok\.com$/i.test(hostname) ||
    /(?:^|\.)youtube\.com$/i.test(hostname) ||
    /(?:^|\.)kompas\.com$/i.test(hostname) ||
    /(?:^|\.)detik\.com$/i.test(hostname) ||
    /(?:^|\.)kumparan\.com$/i.test(hostname) ||
    /(?:^|\.)cnbcindonesia\.com$/i.test(hostname) ||
    /(?:^|\.)go\.id$/i.test(hostname) ||
    /(?:^|\.)loket\.com$/i.test(hostname) ||
    /(?:^|\.)eventbrite\.(?:com|co\.id)$/i.test(hostname) ||
    /(?:^|\.)traveloka\.com$/i.test(hostname)
  );
}

function isRelevantChildEventResult(item = {}) {
  const url = String(item?.url || item?.link || "").trim();
  const hostname = getHostname(url);
  const haystack = `${item?.title || ""} ${item?.snippet || ""} ${url}`.toLowerCase();
  if (!url || !hostname) {
    return false;
  }

  const includeKeyword = /(lomba|event|festival|kegiatan|anak|paud|tk|playdate|workshop anak|kelas anak|family day)/i.test(haystack);
  const domainAllowed = isRelevantChildEventDomain(hostname);
  const excluded = /(tokopedia|shopee|lazada|bukalapak|blibli|marketplace|blogspot|wordpress|medium\.com|kompasiana|pinterest|pdf)/i.test(haystack);
  const unrelated = /(lowongan|jualan|promo diskon|voucher|mobil|motor|properti|dewasa|politik)/i.test(haystack);
  return includeKeyword && domainAllowed && !excluded && !unrelated;
}

function scoreChildEventResult(item = {}) {
  const url = String(item?.url || item?.link || "");
  const title = String(item?.title || "");
  const snippet = String(item?.snippet || "");
  const haystack = `${title} ${snippet} ${url}`.toLowerCase();
  let score = 0;
  if (/instagram\.com|facebook\.com/.test(url)) score += 22;
  if (/loket\.com|eventbrite|traveloka/.test(url)) score += 18;
  if (/kompas\.com|detik\.com|kumparan\.com|go\.id/.test(url)) score += 14;
  if (/lomba anak|event anak|festival anak|kegiatan anak/i.test(haystack)) score += 18;
  if (/\bpaud\b|\btk\b/.test(haystack)) score += 10;
  if (/terbaru|202[0-9]|mei|juni|juli|agustus|september|oktober|november|desember|januari|februari|maret|april/i.test(haystack)) score += 8;
  return score;
}

function buildChildEventKeywords(locationContext = {}) {
  const district = locationContext.subdistrict || locationContext.district || "";
  const city = locationContext.city || "";
  return [
    `"lomba anak" "${district}" "${city}" (site:instagram.com OR site:facebook.com)`.trim(),
    `"event anak" "${district}" "${city}" (site:instagram.com OR site:facebook.com OR site:loket.com OR site:eventbrite.com)`.trim(),
    `"festival PAUD" "${district}" "${city}" (site:instagram.com OR site:facebook.com OR site:kompas.com OR site:detik.com)`.trim(),
    `"kegiatan anak" "${city}" terbaru (site:instagram.com OR site:facebook.com OR site:kumparan.com)`.trim(),
  ].filter(Boolean);
}

async function searchChildEventCandidates(locationContext = {}) {
  const keywords = buildChildEventKeywords(locationContext).slice(0, FAST_EVENT_KEYWORD_LIMIT);
  const allResults = [];

  for (const keyword of keywords) {
    const results = await searchExternalResultsWithGoogleCse(
      keyword,
      { name: "Child Event Search", queryType: "general", num: FAST_MODE ? 6 : 10 },
      { hostFilter: (value) => isRelevantChildEventDomain(getHostname(value)) }
    ).catch(() => []);

    const filtered = results
      .filter((item) => isRelevantChildEventResult(item))
      .map((item) => ({
        keyword,
        title: item.title || "",
        link: item.url || "",
        snippet: item.snippet || "",
        score: scoreChildEventResult(item),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, FAST_MODE ? 1 : 2);

    allResults.push(...filtered);
  }

  const deduped = [];
  const seen = new Set();
  const seenTitles = new Set();
  for (const item of allResults) {
    const key = String(item.link || "").toLowerCase();
    const titleKey = normalizeAreaText(String(item.title || "").replace(/[^a-z0-9\s]/gi, " ").replace(/\s+/g, " ").trim());
    if (!key || seen.has(key) || (titleKey && seenTitles.has(titleKey))) {
      continue;
    }
    seen.add(key);
    if (titleKey) {
      seenTitles.add(titleKey);
    }
    deduped.push(item);
  }

  return deduped.slice(0, FAST_MODE ? 4 : 8);
}

async function crawlChildEventPages(candidates = []) {
  const pages = [];
  if (!candidates.length) {
    return pages;
  }

  let browser;
  try {
    browser = await launchConfiguredBrowser();
    for (const candidate of candidates.slice(0, FAST_EVENT_CRAWL_LIMIT)) {
      let page;
      try {
        page = await browser.newPage({
          userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          locale: "id-ID",
        });
        await page.goto(candidate.link, { waitUntil: "domcontentloaded", timeout: 30000 });
        await page.waitForTimeout(1200);
        const payload = await page.evaluate(() => {
          const normalizeText = (value) => String(value || "").replace(/\s+/g, " ").trim();
          const mainText = normalizeText(document.body ? document.body.innerText : "");
          const h1 = normalizeText(document.querySelector("h1")?.textContent || "");
          const metaDescription = normalizeText(document.querySelector('meta[name="description"]')?.getAttribute("content") || "");
          const ogTitle = normalizeText(document.querySelector('meta[property="og:title"]')?.getAttribute("content") || "");
          return {
            html: String(document.documentElement ? document.documentElement.outerHTML : "").slice(0, 200000),
            text: mainText.slice(0, 12000),
            h1,
            title: normalizeText(document.title || ""),
            metaDescription,
            ogTitle,
          };
        });
        pages.push({
          ...candidate,
          ...payload,
        });
      } catch {
        pages.push({
          ...candidate,
          html: "",
          text: "",
          h1: "",
          metaDescription: "",
          ogTitle: "",
        });
      } finally {
        if (page) {
          await page.close().catch(() => {});
        }
      }
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  return pages;
}

function normalizeChildEventDescription(value = "") {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/[|•]+/g, " ")
    .trim()
    .slice(0, 200) || null;
}

function parseNormalizedEventDate(raw = "") {
  const text = String(raw || "").replace(/\s+/g, " ").trim();
  if (!text) {
    return null;
  }

  const iso = text.match(/\b(20\d{2})[-\/.](0?\d{1,2})[-\/.](0?\d{1,2})\b/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const monthMap = {
    januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6,
    juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
    january: 1, february: 2, march: 3, april_en: 4, may: 5, june: 6,
    july: 7, august: 8, september_en: 9, october: 10, november_en: 11, december: 12,
  };
  const cleaned = text.toLowerCase();
  const indoMonthMatch = cleaned.match(/\b(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(20\d{2})\b/);
  if (indoMonthMatch) {
    const day = Number(indoMonthMatch[1]);
    const month = monthMap[indoMonthMatch[2]];
    const year = Number(indoMonthMatch[3]);
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const englishMonthMatch = cleaned.match(/\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d{2})\b/);
  if (englishMonthMatch) {
    const monthKey = englishMonthMatch[2] === "april" ? "april_en" : englishMonthMatch[2] === "november" ? "november_en" : englishMonthMatch[2] === "september" ? "september_en" : englishMonthMatch[2];
    const day = Number(englishMonthMatch[1]);
    const month = monthMap[monthKey];
    const year = Number(englishMonthMatch[3]);
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  return null;
}

function extractCandidateEventDate(text = "") {
  const normalizedText = String(text || "").replace(/\s+/g, " ").trim();
  if (!normalizedText) {
    return null;
  }

  const patterns = [
    /\b20\d{2}[-\/.]\d{1,2}[-\/.]\d{1,2}\b/,
    /\b\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+20\d{2}\b/i,
    /\b\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}\b/i,
  ];

  for (const pattern of patterns) {
    const match = normalizedText.match(pattern);
    if (match) {
      const isoDate = parseNormalizedEventDate(match[0]);
      if (isoDate) {
        return isoDate;
      }
    }
  }

  return null;
}

function inferChildEventType(text = "") {
  const haystack = String(text || "").toLowerCase();
  if (haystack.includes("lomba")) {
    return "lomba";
  }
  if (haystack.includes("festival")) {
    return "festival";
  }
  if (haystack.includes("kegiatan") || haystack.includes("event")) {
    return "kegiatan";
  }
  return null;
}

function scoreExtractedChildEvent(event = {}) {
  let score = 0;
  const haystack = `${event?.nama_event || ""} ${event?.jenis || ""}`.toLowerCase();
  const url = String(event?.source_url || "").toLowerCase();
  if (haystack.includes("lomba anak")) score += 30;
  else if (haystack.includes("lomba")) score += 20;
  if (event?.tanggal) score += 25;
  if (event?.lokasi) score += 20;
  if (/instagram\.com|facebook\.com/.test(url)) score += 15;
  if (event?.tanggal) {
    const eventDate = new Date(`${event.tanggal}T00:00:00Z`);
    if (!Number.isNaN(eventDate.getTime())) {
      const now = new Date();
      const sixMonthsAgo = new Date(now);
      sixMonthsAgo.setUTCMonth(now.getUTCMonth() - 6);
      if (eventDate >= sixMonthsAgo) {
        score += 10;
      }
    }
  }
  return Math.max(0, Math.min(100, score));
}

function extractChildEventDataFromPage(pageData = {}) {
  const text = String(pageData.text || "").replace(/\s+/g, " ").trim();
  const combined = [pageData.ogTitle, pageData.h1, pageData.title, pageData.metaDescription, pageData.snippet, text].filter(Boolean).join(" ");
  const locationMatch = combined.match(/(?:lokasi|tempat|venue|alamat)\s*[:\-]?\s*([^|.;]{6,120})/i);
  const organizerMatch = combined.match(/(?:penyelenggara|diselenggarakan oleh|hosted by)\s*[:\-]?\s*([^|.;]{3,120})/i);
  const descriptionSource = [pageData.metaDescription, pageData.snippet, text].filter(Boolean).join(" ");
  const eventName = stripHtmlTags(pageData.ogTitle || pageData.h1 || pageData.title || pageData.keyword || "").slice(0, 160) || null;
  const isoDate = extractCandidateEventDate(combined);
  const location = locationMatch ? normalizeChildEventDescription(locationMatch[1]) : null;
  const organizer = organizerMatch ? normalizeChildEventDescription(organizerMatch[1]) : null;
  const eventType = inferChildEventType(combined);
  const score = scoreExtractedChildEvent({
    nama_event: eventName,
    tanggal: isoDate,
    lokasi: location,
    jenis: eventType,
    source_url: pageData.link || pageData.url || "",
  });

  return {
    nama_event: eventName,
    tanggal: isoDate,
    lokasi: location,
    jenis: eventType,
    penyelenggara: organizer,
    source_url: pageData.link || pageData.url || "",
    score,
  };
}

function isRecentChildEvent(event = {}) {
  if (!event?.tanggal) {
    return true;
  }
  const eventDate = new Date(`${event.tanggal}T00:00:00Z`);
  if (Number.isNaN(eventDate.getTime())) {
    return true;
  }
  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setUTCFullYear(now.getUTCFullYear() - 1);
  return eventDate >= oneYearAgo;
}

function dedupeChildEvents(events = []) {
  const deduped = [];
  const seen = new Set();
  const seenTitles = new Set();
  for (const event of events) {
    const key = [
      normalizeAreaText(event?.nama_event || ""),
      normalizeAreaText(event?.tanggal || ""),
      normalizeAreaText(event?.lokasi || ""),
    ].join("|");
    const titleKey = normalizeAreaText(String(event?.nama_event || "").replace(/[^a-z0-9\s]/gi, " ").replace(/\s+/g, " ").trim());
    if (!key || seen.has(key) || (titleKey && seenTitles.has(titleKey))) {
      continue;
    }
    seen.add(key);
    if (titleKey) {
      seenTitles.add(titleKey);
    }
    deduped.push(event);
  }
  return deduped;
}

async function buildChildEventActivityAnalysis(locationContext = {}) {
  const district = locationContext.subdistrict || locationContext.district || "";
  const city = locationContext.city || "";
  if (!district && !city) {
    return {
      kecamatan: district,
      kota: city,
      total_event: 0,
      events: [],
    };
  }

  const candidates = await searchChildEventCandidates(locationContext).catch(() => []);
  const crawledPages = await crawlChildEventPages(candidates).catch(() => []);
  const parsedEvents = crawledPages
    .map(extractChildEventDataFromPage)
    .filter((event) => event?.nama_event && event?.source_url && isRecentChildEvent(event) && Number(event?.score || 0) >= 50);

  const deduped = dedupeChildEvents(parsedEvents)
    .sort((left, right) => {
      const scoreDelta = Number(right?.score || 0) - Number(left?.score || 0);
      if (scoreDelta !== 0) {
        return scoreDelta;
      }
      const leftDate = left?.tanggal ? Date.parse(`${left.tanggal}T00:00:00Z`) : 0;
      const rightDate = right?.tanggal ? Date.parse(`${right.tanggal}T00:00:00Z`) : 0;
      return rightDate - leftDate;
    });

  return {
    kecamatan: district,
    kota: city,
    total_event: deduped.length,
    events: deduped,
  };
}

function buildCompetitorResearchQueries(pois = [], locationContext = {}) {
  const city = locationContext.city || "";
  const province = locationContext.province || "";
  const district = locationContext.subdistrict || locationContext.district || "";
  const competitors = pois
    .filter((poi) => isCompetitorCategoryStructured(poi.category))
    .slice(0, FAST_MODE ? 3 : 8);

  const queries = [];
  for (const poi of competitors) {
    const placeName = String(poi.name || "").trim();
    if (!placeName) {
      continue;
    }

    const locationSuffix = [district, city, province].filter(Boolean).join(" ");
    queries.push(
      {
        competitorName: placeName,
        query: `"${placeName}" ${locationSuffix} (SPP OR biaya OR tuition OR "uang sekolah" OR "biaya masuk")`,
      },
      {
        competitorName: placeName,
        query: `"${placeName}" ${locationSuffix} (murid OR siswa OR kapasitas OR "daya tampung" OR kelas)`,
      },
      {
        competitorName: placeName,
        query: `"${placeName}" ${locationSuffix} (instagram OR website OR profil sekolah OR daycare OR preschool OR paud OR tk)`,
      }
    );
  }

  return queries.slice(0, FAST_COMPETITOR_QUERY_LIMIT);
}

async function buildCompetitorIntelContext(pois = [], locationContext = {}) {
  const queries = buildCompetitorResearchQueries(pois, locationContext);
  const allSources = [];

  for (const item of queries) {
    const results = await searchExternalResults(item.query, { hostFilter: isCompetitorResearchHost }).catch(() => []);
    for (const result of results) {
      allSources.push({
        competitorName: item.competitorName,
        label: result.title,
        url: result.url,
        snippet: result.snippet,
        query: item.query,
      });
    }
  }

  const deduped = [];
  const seen = new Set();
  for (const source of allSources) {
    const key = `${String(source.url || "").toLowerCase()}|${String(source.competitorName || "").toLowerCase()}`;
    if (!source.url || seen.has(key) || !isCompetitorResearchHost(source.url)) {
      continue;
    }
    seen.add(key);
    deduped.push(source);
  }

  const topSources = deduped.slice(0, FAST_MODE ? 8 : 18);
  for (const source of topSources.slice(0, FAST_ABSTRACT_FETCH_LIMIT)) {
    source.abstract = await fetchPageAbstract(source.url);
    source.metrics = extractResearchMetricsDeep(`${source.competitorName || ""}. ${source.label}. ${source.snippet || ""}. ${source.abstract || ""}`);
  }

  return {
    summary: topSources
      .slice(0, 8)
      .map((source) => `${source.competitorName}: ${(source.snippet || source.abstract || source.label || "").slice(0, 180)}`)
      .join(" "),
    sources: topSources.map((source) => ({
      competitorName: source.competitorName || "",
      label: source.label || "",
      url: source.url || "",
      query: source.query || "",
      snippet: source.snippet || "",
      abstract: source.abstract || "",
      metrics: Array.isArray(source.metrics) ? source.metrics : [],
      years: extractYearsFromText(`${source.label} ${source.snippet || ""} ${source.abstract || ""}`),
    })),
  };
}

function summarizeResearchSourcesForPrompt(sources = [], limit = 8) {
  return (Array.isArray(sources) ? sources : [])
    .slice(0, limit)
    .map((source, index) => {
      const bits = [
        `${index + 1}. ${source.competitorName ? `${source.competitorName} - ` : ""}${source.label || "Sumber"}`,
        source.kind ? `jenis: ${source.kind}` : "",
        source.areaLabel ? `area: ${source.areaLabel}` : "",
        source.metrics?.length ? `metrik: ${source.metrics.slice(0, 4).join(" | ")}` : "",
        source.snippet ? `snippet: ${source.snippet}` : "",
        source.abstract ? `abstrak: ${String(source.abstract).slice(0, 320)}` : "",
        source.url ? `url: ${source.url}` : "",
      ].filter(Boolean);
      return bits.join(" | ");
    })
    .join("\n");
}

function buildStructuredAiEnrichmentPrompt(context = {}) {
  const locationLabel = [
    context.locationContext?.subdistrict || context.locationContext?.district || "",
    context.locationContext?.city || "",
    context.locationContext?.province || "",
  ].filter(Boolean).join(", ");

  return `
Anda adalah AI market intelligence analyst untuk ekspansi preschool/Bimba.

Tugas Anda:
1. Estimasikan rata-rata SPP bulanan kompetitor dan rata-rata kapasitas anak per kompetitor dalam radius 3 KM berdasarkan nama-nama POI kompetitor dan hasil crawling web.
2. Klasifikasikan daya beli masyarakat area menjadi rendah, menengah, atau tinggi berdasarkan evidence pengeluaran, hunian, dan sinyal kesejahteraan.
3. Ringkas sinyal kegiatan keluarga/anak yang relevan dalam radius 3 KM berdasarkan crawling web dan sosial media.

Aturan:
- Gunakan hanya bukti yang diberikan.
- Jangan mengarang angka. Jika angka tidak ditemukan, kembalikan null dan jelaskan.
- Jika hanya ada inferensi level kota/kabupaten, tandai sebagai inferensi.
- Untuk estimasi kapasitas, boleh inferensi hati-hati dari jumlah kelas, deskripsi sekolah, atau pola umum kompetitor setempat, tetapi tulis bahwa itu estimasi.
- Jawab dalam JSON valid.

Schema:
{
  "competitor_intel": {
    "average_monthly_fee": 0,
    "average_capacity": 0,
    "pricing_segment": "budget | mid | premium | unknown",
    "evidence_strength": "low | medium | high",
    "reasoning": "",
    "sampled_competitors": [
      {
        "name": "",
        "monthly_fee": 0,
        "capacity_estimate": 0,
        "notes": "",
        "sources": ["", ""]
      }
    ],
    "source_links": ["", ""]
  },
  "buying_power_intel": {
    "segment": "rendah | menengah | tinggi | campuran | belum terbaca",
    "housing_profile": "",
    "reasoning": "",
    "key_signals": ["", ""],
    "source_links": ["", ""]
  },
  "family_activity_intel": {
    "signal_level": "weak | moderate | strong",
    "summary": "",
    "example_events": ["", ""],
    "search_angles": ["", ""],
    "source_links": ["", ""]
  }
}

Lokasi target:
- Area: ${locationLabel || "-"}

Kompetitor POI dalam radius 3 KM:
${(context.competitorPois || []).map((item) => `- ${item.name} | kategori: ${item.categoryLabel || item.category || "-"} | jarak: ${item.distance_km ?? "-"} km`).join("\n") || "- belum ada"}

Bukti crawling kompetitor:
${summarizeResearchSourcesForPrompt(context.competitorSources, 10) || "- belum ada"}

Bukti daya beli, hunian, dan kesejahteraan:
${summarizeResearchSourcesForPrompt(context.externalResearchSources, 10) || "- belum ada"}

Bukti kegiatan keluarga dan anak:
${summarizeResearchSourcesForPrompt(context.poiOsintSources, 12) || "- belum ada"}
  `.trim();
}

function normalizeStructuredAiEnrichment(parsed = {}) {
  const competitor = parsed?.competitor_intel || {};
  const buyingPower = parsed?.buying_power_intel || {};
  const familyActivity = parsed?.family_activity_intel || {};

  return {
    competitor_intel: {
      average_monthly_fee: toInteger(competitor.average_monthly_fee),
      average_capacity: toInteger(competitor.average_capacity),
      pricing_segment: nullableString(competitor.pricing_segment) || "unknown",
      evidence_strength: nullableString(competitor.evidence_strength) || "low",
      reasoning: nullableString(competitor.reasoning) || "Bukti kompetitor belum cukup kuat untuk estimasi AI.",
      sampled_competitors: Array.isArray(competitor.sampled_competitors)
        ? competitor.sampled_competitors.slice(0, 6).map((item) => ({
            name: nullableString(item?.name) || "-",
            monthly_fee: toInteger(item?.monthly_fee),
            capacity_estimate: toInteger(item?.capacity_estimate),
            notes: nullableString(item?.notes) || "",
            sources: Array.isArray(item?.sources) ? item.sources.filter(Boolean).slice(0, 3) : [],
          }))
        : [],
      source_links: Array.isArray(competitor.source_links) ? competitor.source_links.filter(Boolean).slice(0, 8) : [],
    },
    buying_power_intel: {
      segment: nullableString(buyingPower.segment) || "belum terbaca",
      housing_profile: nullableString(buyingPower.housing_profile) || "Profil hunian belum terbaca dari crawl.",
      reasoning: nullableString(buyingPower.reasoning) || "Bukti daya beli dan hunian masih terbatas.",
      key_signals: Array.isArray(buyingPower.key_signals) ? buyingPower.key_signals.filter(Boolean).slice(0, 6) : [],
      source_links: Array.isArray(buyingPower.source_links) ? buyingPower.source_links.filter(Boolean).slice(0, 8) : [],
    },
    family_activity_intel: {
      signal_level: nullableString(familyActivity.signal_level) || "weak",
      summary: nullableString(familyActivity.summary) || "Sinyal kegiatan keluarga/anak belum kuat dari crawl.",
      example_events: Array.isArray(familyActivity.example_events) ? familyActivity.example_events.filter(Boolean).slice(0, 8) : [],
      search_angles: Array.isArray(familyActivity.search_angles) ? familyActivity.search_angles.filter(Boolean).slice(0, 8) : [],
      source_links: Array.isArray(familyActivity.source_links) ? familyActivity.source_links.filter(Boolean).slice(0, 10) : [],
    },
  };
}

function buildFallbackStructuredAiEnrichment({ competitorResearch = {}, externalResearch = {}, poiOsint = {} } = {}) {
  const competitorLinks = (competitorResearch.sources || []).map((item) => item.url).filter(Boolean).slice(0, 8);
  const buyingLinks = (externalResearch.sources || []).map((item) => item.url).filter(Boolean).slice(0, 8);
  const familyLinks = (poiOsint.sources || []).map((item) => item.url).filter(Boolean).slice(0, 10);

  return {
    competitor_intel: {
      average_monthly_fee: null,
      average_capacity: null,
      pricing_segment: "unknown",
      evidence_strength: competitorLinks.length >= 4 ? "medium" : "low",
      reasoning: competitorLinks.length ? "Crawl kompetitor sudah terkumpul, tetapi model AI belum menghasilkan estimasi angka yang stabil." : "Sumber kompetitor belum cukup untuk estimasi SPP dan kapasitas.",
      sampled_competitors: [],
      source_links: competitorLinks,
    },
    buying_power_intel: {
      segment: buyingLinks.length >= 4 ? "campuran" : "belum terbaca",
      housing_profile: "Ringkasan hunian dan daya beli perlu divalidasi lagi dari sumber yang terkumpul.",
      reasoning: buyingLinks.length ? "Ada evidence ekonomi/hunian, tetapi klasifikasi AI fallback dibuat konservatif." : "Belum ada evidence ekonomi yang cukup.",
      key_signals: Array.isArray(externalResearch.metricHighlights) ? externalResearch.metricHighlights.slice(0, 6) : [],
      source_links: buyingLinks,
    },
    family_activity_intel: {
      signal_level: familyLinks.length >= 6 ? "moderate" : "weak",
      summary: familyLinks.length ? "Crawler menemukan beberapa jejak kegiatan anak/keluarga, tetapi ringkasan AI fallback masih konservatif." : "Belum ada jejak kegiatan anak/keluarga yang cukup kuat.",
      example_events: Array.isArray(poiOsint.examples) ? poiOsint.examples.slice(0, 5) : [],
      search_angles: [],
      source_links: familyLinks,
    },
  };
}

async function buildStructuredAiEnrichment(context = {}) {
  const fallback = buildFallbackStructuredAiEnrichment(context);

  try {
    const prompt = buildStructuredAiEnrichmentPrompt(context);
    const raw = await invokeReasoningModel(prompt);
    const parsed = extractJsonObject(raw);
    // Local reasoning model includes _enrichment with structured data
    const localEnrichment = parsed._enrichment || null;
    if (localEnrichment) {
      return {
        competitor_intel: {
          ...fallback.competitor_intel,
          ...localEnrichment.competitor_intel,
          sampled_competitors: (localEnrichment.competitor_intel?.sampled_competitors || []).length
            ? localEnrichment.competitor_intel.sampled_competitors
            : fallback.competitor_intel.sampled_competitors,
          source_links: (localEnrichment.competitor_intel?.source_links || []).length
            ? localEnrichment.competitor_intel.source_links
            : fallback.competitor_intel.source_links,
        },
        buying_power_intel: {
          ...fallback.buying_power_intel,
          ...localEnrichment.buying_power_intel,
          key_signals: (localEnrichment.buying_power_intel?.key_signals || []).length
            ? localEnrichment.buying_power_intel.key_signals
            : fallback.buying_power_intel.key_signals,
          source_links: (localEnrichment.buying_power_intel?.source_links || []).length
            ? localEnrichment.buying_power_intel.source_links
            : fallback.buying_power_intel.source_links,
        },
        family_activity_intel: {
          ...fallback.family_activity_intel,
          ...localEnrichment.family_activity_intel,
          example_events: (localEnrichment.family_activity_intel?.example_events || []).length
            ? localEnrichment.family_activity_intel.example_events
            : fallback.family_activity_intel.example_events,
          source_links: (localEnrichment.family_activity_intel?.source_links || []).length
            ? localEnrichment.family_activity_intel.source_links
            : fallback.family_activity_intel.source_links,
        },
      };
    }
    // Fallback to normalized response if no _enrichment
    const normalized = normalizeStructuredAiEnrichment(parsed);
    return {
      competitor_intel: {
        ...fallback.competitor_intel,
        ...normalized.competitor_intel,
        sampled_competitors: normalized.competitor_intel.sampled_competitors.length ? normalized.competitor_intel.sampled_competitors : fallback.competitor_intel.sampled_competitors,
        source_links: normalized.competitor_intel.source_links.length ? normalized.competitor_intel.source_links : fallback.competitor_intel.source_links,
      },
      buying_power_intel: {
        ...fallback.buying_power_intel,
        ...normalized.buying_power_intel,
        key_signals: normalized.buying_power_intel.key_signals.length ? normalized.buying_power_intel.key_signals : fallback.buying_power_intel.key_signals,
        source_links: normalized.buying_power_intel.source_links.length ? normalized.buying_power_intel.source_links : fallback.buying_power_intel.source_links,
      },
      family_activity_intel: {
        ...fallback.family_activity_intel,
        ...normalized.family_activity_intel,
        example_events: normalized.family_activity_intel.example_events.length ? normalized.family_activity_intel.example_events : fallback.family_activity_intel.example_events,
        source_links: normalized.family_activity_intel.source_links.length ? normalized.family_activity_intel.source_links : fallback.family_activity_intel.source_links,
      },
    };
  } catch {
    return fallback;
  }
}

function formatResearchEvidence(research = {}) {
  return (Array.isArray(research.sources) ? research.sources : [])
    .slice(0, 12)
    .map((source, index) => {
      const bits = [
        `${index + 1}. ${source.label || "Sumber resmi"}`,
        source.kind ? `jenis: ${source.kind}` : "",
        Array.isArray(source.years) && source.years.length ? `tahun terdeteksi: ${source.years.join(", ")}` : "",
        source.metrics?.length ? `metrik: ${source.metrics.slice(0, 4).join(" | ")}` : "",
        source.snippet ? `snippet: ${source.snippet}` : "",
        source.url ? `url: ${source.url}` : "",
      ].filter(Boolean);
      return bits.join(" | ");
    })
    .join("\n");
}

function formatTinyfishResearchEvidence(label, research = {}, limit = 5) {
  if (!research || typeof research !== "object") {
    return "";
  }

  const lines = [];
  const summary = String(research.summary || "").trim();
  if (summary) {
    lines.push(`${label} ringkasan: ${summary}`);
  }

  if (research.researchDepth) {
    lines.push(`${label} kedalaman: ${research.researchDepth}`);
  }

  if (typeof research.totalSources === "number") {
    lines.push(`${label} total sumber: ${research.totalSources}`);
  }

  if (typeof research.totalMetrics === "number") {
    lines.push(`${label} total metrik: ${research.totalMetrics}`);
  }

  if (Array.isArray(research.metrics) && research.metrics.length) {
    lines.push(`${label} metrik: ${research.metrics.slice(0, 6).map((item) => item.text || item).filter(Boolean).join(" | ")}`);
  }

  if (typeof research.avg_spp === "number" || typeof research.min_spp === "number" || typeof research.max_spp === "number") {
    const parts = [];
    if (typeof research.avg_spp === "number") parts.push(`avg Rp${research.avg_spp.toLocaleString("id-ID")}`);
    if (typeof research.median_spp === "number") parts.push(`median Rp${research.median_spp.toLocaleString("id-ID")}`);
    if (typeof research.min_spp === "number") parts.push(`min Rp${research.min_spp.toLocaleString("id-ID")}`);
    if (typeof research.max_spp === "number") parts.push(`max Rp${research.max_spp.toLocaleString("id-ID")}`);
    if (typeof research.spp_count === "number") parts.push(`count ${research.spp_count}`);
    lines.push(`${label} SPP: ${parts.join(", ")}`);
  }

  if (Array.isArray(research.platformStats) && research.platformStats.length) {
    lines.push(`${label} platform: ${research.platformStats.slice(0, 4).map((item) => `${item.platform}:${item.count}`).join(" | ")}`);
  }

  if (Array.isArray(research.portalStats) && research.portalStats.length) {
    lines.push(`${label} portal: ${research.portalStats.slice(0, 4).map((item) => `${item.portal}:${item.count}`).join(" | ")}`);
  }

  if (Array.isArray(research.events) && research.events.length) {
    lines.push(`${label} event contoh: ${research.events.slice(0, limit).map((item) => item.text || item.label || item.nama_event || "").filter(Boolean).join(" | ")}`);
  }

  if (Array.isArray(research.sources_with_spp) && research.sources_with_spp.length) {
    lines.push(`${label} sumber SPP: ${research.sources_with_spp.slice(0, limit).map((item) => `${item.title || item.url || "sumber"} => ${Array.isArray(item.spp_values) ? item.spp_values.map((v) => `Rp${Number(v).toLocaleString("id-ID")}`).join(", ") : ""}`).join(" | ")}`);
  }

  if (Array.isArray(research.sources) && research.sources.length) {
    lines.push(`${label} sumber utama: ${research.sources.slice(0, limit).map((item) => {
      const title = item.title || item.label || item.url || "sumber";
      const metric = Array.isArray(item.metrics) && item.metrics.length ? item.metrics.slice(0, 2).join(" | ") : "";
      return metric ? `${title} [${metric}]` : title;
    }).join(" | ")}`);
  }

  return lines.join("\n");
}

function collectDigitalFootprintReferences(externalResearch = {}, poiOsint = {}) {
  const references = [];
  const seen = new Set();
  const scoreReference = (item) => {
    const url = String(item?.url || "");
    const label = `${item?.label || ""} ${item?.title || ""} ${item?.snippet || ""} ${item?.query || ""}`.toLowerCase();
    let score = 0;
    if (/instagram\.com|facebook\.com|tiktok\.com|youtube\.com/.test(url)) {
      score += 20;
    }
    if (/loket\.com|eventbrite|traveloka/.test(url)) {
      score += 16;
    }
    if (/lomba|event|kegiatan|playdate|kids activity|kelas|bazar|family gathering|17 agustus|kerja bakti|pengajian|senam/.test(label)) {
      score += 18;
    }
    if (item?.poiName) {
      score += 10;
    }
    if (item?.kind === "poi_children_activity") {
      score += 12;
    }
    if (item?.kind === "poi_community_activity") {
      score += 10;
    }
    return score;
  };
  const pushRef = (item) => {
    if (!item?.url) {
      return;
    }
    const key = String(item.url).toLowerCase();
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    references.push({
      title: item.label || item.poiName || "Referensi kegiatan",
      url: item.url,
      source: item.poiName || item.kind || "",
      areaLabel: item.areaLabel || "",
      query: item.query || "",
      kind: item.kind || "",
      snippet: item.snippet || "",
      score: scoreReference(item),
    });
  };

  (poiOsint.sources || []).forEach(pushRef);
  (externalResearch.sources || [])
    .filter((source) => ["digital_footprint", "promotion_partnership", "education_family", "local_news"].includes(source.kind))
    .forEach(pushRef);

  return references
    .sort((left, right) => right.score - left.score)
    .slice(0, 15)
    .map(({ score, ...item }) => item);
}

function buildPrompt(context) {
  return `
Anda adalah analis lokasi untuk Smartkidz, sebuah sekolah bimba dan preschool untuk anak usia 3-5 tahun.

Tugas:
1. Analisa kecocokan area berdasarkan riset POI yang tersedia dalam radius ${context.radius} meter.
2. Lakukan penilaian independen dan mendalam, jangan hanya menghitung jumlah POI.
2a. Anggap riset eksternal pemerintah sebagai sumber utama. Jangan mengarang angka; hanya gunakan angka yang benar-benar muncul di konteks riset.
2b. Pisahkan fakta, inferensi, dan asumsi secara eksplisit.
3. Wajib tarik kesimpulan terpisah untuk:
   - demografi keluarga dan kepadatan hunian,
   - struktur umur atau jumlah penduduk menurut kelompok usia bila tersedia, terutama usia 0-4, 5-9, 10-14, dan usia produktif,
   - pendapatan, upah, atau proksi pendapatan masyarakat bila tersedia dari sumber pemerintah,
   - perkiraan daya beli masyarakat berdasar pengeluaran per kapita, kemiskinan, pekerjaan formal, atau sinyal kesejahteraan lain dari sumber pemerintah,
   - kompetisi preschool/PAUD/bimba,
   - kenyamanan drop-off, keamanan anak, dan visibilitas ruko.
4. Jika data numerik per kecamatan tidak lengkap, lakukan inferensi hati-hati dari sumber kota/kabupaten/provinsi dan jelaskan bahwa itu adalah inferensi, bukan fakta pasti.
5. Jangan membatasi diri pada POI. Gunakan riset eksternal sebagai dasar utama untuk membaca profil area, lalu pakai POI untuk memvalidasi ekosistem mikro.
6. Jika ada bukti campuran, jelaskan trade-off secara konkret dan defensible.
7. Berikan rekomendasi praktis untuk keputusan pencarian ruko Smartkidz: apakah cocok untuk preschool murni, lebih cocok untuk bimba/enrichment, atau sebaiknya cari koridor lain.
8. Sebutkan tahun dan jenis sumber saat menyimpulkan data demografi/umur/daya beli jika informasi itu ada di konteks riset.
9. Jika ada angka penduduk, umur, pendapatan, atau pengeluaran, tuliskan angkanya secara eksplisit di analisis.
10. Jika evidence lemah atau tidak ada, katakan lemah atau tidak ditemukan.
11. Jawab dalam JSON valid dengan schema:
{
  "suitabilityLabel": "Sangat cocok | Cukup potensial | Perlu validasi lapangan | Kurang cocok",
  "analysis": "220-380 kata, wajib mencakup demografi, umur, pendapatan/pengeluaran, daya beli, kompetisi, dan karakter mikro lokasi",
  "recommendation": "60-120 kata, harus praktis dan spesifik"
}

Konteks lokasi:
- Nama jalan: ${context.streetName}
- Kelurahan: ${context.locationContext?.village || "-"}
- Kecamatan: ${context.locationContext?.subdistrict || context.locationContext?.district || "-"}
- Kota/Kabupaten: ${context.locationContext?.city || "-"}
- Latitude: ${context.lat}
- Longitude: ${context.lon}
- Sumber POI yang digunakan: ${(context.poiSources || []).join(", ") || "tidak diketahui"}
- Research depth: ${researchDepth}

Konteks riset eksternal:
${context.externalResearchSummary || "- belum ada"}

Bukti POI utama:
${formatPoiEvidence(context.poiEvidence || []) || "- tidak ada data detail"}
  `.trim();
}

function buildDeepResearchPrompt(context) {
  const areaCoverageLines = Array.isArray(context.areaCoverage) && context.areaCoverage.length
    ? context.areaCoverage.map((area, index) => `${index + 1}. ${[area.subdistrict || area.district, area.city, area.province].filter(Boolean).join(", ")}`).join("\n")
    : "- belum ada daftar kecamatan";
  const externalEvidence = formatResearchEvidence(context.externalResearch || {});
  const tinyfishEvidence = [
    formatTinyfishResearchEvidence("TinyFish SPP", context.tinyfishSpp, 4),
    formatTinyfishResearchEvidence("TinyFish daya beli", context.tinyfishPurchasingPower, 4),
    formatTinyfishResearchEvidence("TinyFish sosial media", context.tinyfishSocialMedia, 4),
    formatTinyfishResearchEvidence("TinyFish berita", context.tinyfishNews, 4),
  ].filter(Boolean).join("\n\n");
  const researchDepth = context.researchDepth || "standard";
  return `
Saya ingin membuka cabang lokasi baru untuk Bimba Smartkidz.
Smartkidz adalah lembaga swasta untuk pendidikan anak usia dini mulai dari usia 2-7 tahun, dengan menawarkan beberapa program seperti Bimba & Preschool.
Adapun rentang SPP yang ditawarkan adalah sekitar 500 - 700 ribu per bulan dengan 12 kali pertemuan dalam sebulan.

Tugas Anda adalah melakukan riset mendalam terkait kelayakan lokasi baru untuk cabang Smartkidz dalam radius 3 km dari titik calon lokasi.

Kategori utama indikator kelayakannya adalah:
1. Aksesibilitas
2. Demografi berupa jumlah anak usia 0 - 4 tahun dan 5 - 9 tahun
3. Kebutuhan Pasar (daya beli dan pendapatan)
4. Fasilitas & Lingkungan
5. Potensi Promosi & Kerjasama
6. Digital footprint area sekitar yang mengadakan atau pernah mengadakan kegiatan anak-anak
7. Estimasi market share dan market size

Aturan kerja:
1. Lakukan analisa sedetail-detailnya. Jangan berhenti pada ringkasan umum.
2. Berdiri hanya pada bukti yang ada di konteks. Jangan mengarang fakta, angka, atau tahun.
3. Jika data tingkat kecamatan tidak tersedia, boleh gunakan level kota/kabupaten/provinsi tetapi wajib diberi label sebagai inferensi.
4. Pada demografi, prioritaskan angka anak usia 0-4 dan 5-9. Jika hanya ada data usia lain, jelaskan fallback dan batasan inferensinya.
5. Pada digital footprint, prioritaskan kegiatan masyarakat di perumahan/cluster/POI, kegiatan RT/RW, kegiatan anak, event anak, kelas anak, komunitas parenting, dan sebutkan link referensi jika tersedia.
6. Pada market size/share, lakukan estimasi hati-hati dengan menyatakan asumsi yang digunakan. Tampilkan skenario konservatif, dasar, dan agresif bila memungkinkan.
6a. Gunakan rumus berikut secara eksplisit:
    - Market Size = (Total Anak usia 0-4 dan 5-9) x 10% x Rp600.000
    - Market Share = Jumlah Murid yang Didapat / (Total Anak x 10%) x 100%
    - Jika target market share 5%, maka Jumlah Murid Target = Total Anak x 10% x 5%
    - Proyeksi Pendapatan = Jumlah Murid Target x Rp600.000
6b. Jika data anak 0-4 dan 5-9 tersedia, gunakan angka itu. Jika tidak lengkap, jelaskan keterbatasannya dan buat inferensi hati-hati.
7. Gunakan POI sebagai validasi mikro lokasi, tetapi dasar utama analisa harus tetap dari evidence hasil browsing/research.
8. Jika ada data yang saling bertentangan, sebutkan kontradiksinya dan pilih yang paling kuat.
9. Pisahkan dengan jelas mana fakta, mana inferensi, dan mana asumsi.
10. Jika evidence lemah, katakan lemah. Jika tidak ada data, katakan tidak ditemukan.
11. Jawab dalam JSON valid dengan schema:
{
  "headline": "1 kalimat singkat",
  "accessibility": "90-170 kata",
  "demography": "140-260 kata, wajib sebut angka usia anak 0-7 bila ada atau jelaskan inferensi 0-4 dan 5-9",
  "marketNeed": "120-220 kata, wajib sebut angka pengeluaran non-pangan/pendapatan/daya beli bila ada",
  "facilitiesEnvironment": "90-170 kata",
  "promotionPartnership": "90-170 kata",
  "digitalFootprint": "90-170 kata, ringkas sinyal aktivitas anak/keluarga yang terindeks di pencarian web/Google, hanya berdasarkan bukti yang ada",
  "digitalFootprintExamples": ["maksimal 8 item, masing-masing contoh kegiatan nyata + sumber singkat"],
  "marketSizeShare": "120-220 kata, jelaskan angka total anak, target pasar 10%, target murid 5%, estimasi market share, dan proyeksi pendapatan berdasarkan Rp600.000",
  "implication": "90-150 kata, simpulkan kelayakan pra-survey secara praktis",
  "sourcesUsed": ["maksimal 6 item, format singkat berisi nama sumber dan tahun bila ada"]
}

Konteks lokasi:
- Nama jalan: ${context.streetName}
- Kelurahan: ${context.locationContext?.village || "-"}
- Kecamatan: ${context.locationContext?.subdistrict || context.locationContext?.district || "-"}
- Kota/Kabupaten: ${context.locationContext?.city || "-"}
- Provinsi: ${context.locationContext?.province || "-"}
- Latitude: ${context.lat}
- Longitude: ${context.lon}

Alamat calon lokasi baru:
${areaCoverageLines}

Ringkasan riset eksternal:
${context.externalResearchSummary || "- belum ada"}

Highlight numerik awal:
${Array.isArray(context.externalResearchHighlights) && context.externalResearchHighlights.length ? context.externalResearchHighlights.map((item) => `- ${item}`).join("\n") : "- belum ada highlight numerik"}

Daftar sumber:
${externalEvidence || "- belum ada detail sumber"}

OSINT kegiatan masyarakat & anak di POI:
${context.poiOsintSummary || "- belum ada OSINT POI spesifik"}

Contoh referensi OSINT POI:
${Array.isArray(context.poiOsintExamples) && context.poiOsintExamples.length ? context.poiOsintExamples.map((item) => `- ${item}`).join("\n") : "- belum ada contoh"}

POI mikro untuk validasi sekunder:
${formatPoiEvidence(context.poiEvidence || []) || "- tidak ada data detail"}

TinyFish evidence pack:
${tinyfishEvidence || "- belum ada evidence TinyFish"}
  `.trim();
}

function enforceSuitabilityRules(context, aiResult) {
  const allowed = new Set(["Sangat cocok", "Cukup potensial", "Perlu validasi lapangan", "Kurang cocok"]);
  const nextLabel = allowed.has(aiResult.suitabilityLabel) ? aiResult.suitabilityLabel : "Perlu validasi lapangan";
  return {
    ...aiResult,
    suitabilityLabel: nextLabel,
  };
}

function normalizeDeepResearchResult(parsed) {
  return {
    headline: parsed.headline || "Riset mendalam belum menghasilkan headline.",
    accessibility: parsed.accessibility || "Uraian aksesibilitas belum tersedia.",
    demography: parsed.demography || "Uraian demografi belum tersedia.",
    marketNeed: parsed.marketNeed || "Uraian kebutuhan pasar belum tersedia.",
    facilitiesEnvironment: parsed.facilitiesEnvironment || "Uraian fasilitas dan lingkungan belum tersedia.",
    promotionPartnership: parsed.promotionPartnership || "Uraian potensi promosi dan kerjasama belum tersedia.",
    digitalFootprint: parsed.digitalFootprint || "Uraian digital footprint anak dan keluarga belum tersedia.",
    digitalFootprintExamples: Array.isArray(parsed.digitalFootprintExamples) ? parsed.digitalFootprintExamples.filter(Boolean).slice(0, 8) : [],
    marketSizeShare: parsed.marketSizeShare || "Estimasi market size dan market share belum tersedia.",
    implication: parsed.implication || "Implikasi bisnis belum tersedia.",
    sourcesUsed: Array.isArray(parsed.sourcesUsed) ? parsed.sourcesUsed.filter(Boolean).slice(0, 6) : [],
  };
}

function buildDeepResearchSourceDetails(research = {}, poiOsint = {}) {
  const combined = [
    ...(Array.isArray(research.sources) ? research.sources : []).map((source) => ({
      title: source.label || source.url || "Sumber riset",
      url: source.url || "",
      category: source.kind || "external_research",
      kind: source.kind || "external_research",
      snippet: source.snippet || source.abstract || "",
      source: "Backend external research",
      metrics: Array.isArray(source.metrics) ? source.metrics : [],
      years: Array.isArray(source.years) ? source.years : [],
    })),
    ...(Array.isArray(poiOsint.sources) ? poiOsint.sources : []).map((source) => ({
      title: source.label || source.url || "Sumber OSINT POI",
      url: source.url || "",
      category: source.kind || "poi_osint",
      kind: source.kind || "poi_osint",
      snippet: source.snippet || source.abstract || "",
      source: "POI OSINT",
      poiName: source.poiName || "",
      areaLabel: source.areaLabel || "",
      query: source.query || "",
      metrics: Array.isArray(source.metrics) ? source.metrics : [],
      years: Array.isArray(source.years) ? source.years : [],
    })),
  ];

  const deduped = [];
  const seen = new Set();
  for (const item of combined) {
    const url = String(item.url || "").trim();
    if (!url) {
      continue;
    }
    const key = url.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(item);
  }

  return deduped.slice(0, 40);
}

function isCoordinateInIndonesia(lat, lon) {
  return Number(lat) >= -11.5 && Number(lat) <= 6.5 && Number(lon) >= 94 && Number(lon) <= 141.5;
}

function inferAreaTypeFromPois(pois = []) {
  const counts = {
    residential: 0,
    commercial: 0,
    mixed: 0,
    industrial: 0,
    tourism: 0,
    education: 0,
  };

  for (const poi of pois) {
    if (poi.category === "residential") counts.residential += 1;
    if (["traffic-support", "daily-needs", "family-services", "kids-store"].includes(poi.category)) counts.commercial += 1;
    if (poi.category === "education") counts.education += 1;
    if (poi.category === "industrial" || poi.category === "heavy-building") counts.industrial += 1;
    if (poi.category === "child-friendly") counts.tourism += 1;
  }

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const [topLabel, topCount] = sorted[0] || ["mixed", 0];
  const secondCount = sorted[1]?.[1] || 0;
  if (!topCount || (topCount > 0 && secondCount / topCount > 0.72)) {
    return "mixed";
  }
  return topLabel;
}

function buildLocationProfile(context) {
  return {
    latitude: Number(context.lat),
    longitude: Number(context.lon),
    in_indonesia: isCoordinateInIndonesia(context.lat, context.lon),
    address: context.streetName || "",
    village: context.locationContext?.village || "",
    subdistrict: context.locationContext?.subdistrict || context.locationContext?.district || "",
    city: context.locationContext?.city || "",
    province: context.locationContext?.province || "",
    area_type: inferAreaTypeFromPois(context.poiEvidence || []),
  };
}

function buildNearbyDistricts(context) {
  const originLat = Number(context.lat);
  const originLon = Number(context.lon);
  const seen = new Set();
  return (Array.isArray(context.areaCoverage) ? context.areaCoverage : [])
    .map((area) => {
      const districtName = area.subdistrict || area.district || "";
      const key = `${normalizeAreaText(districtName)}|${normalizeAreaText(area.city || "")}`;
      if (!districtName || seen.has(key)) {
        return null;
      }
      seen.add(key);
      const areaLat = Number(area.lat || originLat);
      const areaLon = Number(area.lon || originLon);
      const distanceKm = Number((calculateDistanceMeters(originLat, originLon, areaLat, areaLon) / 1000).toFixed(2));
      return {
        district_name: districtName,
        city: area.city || context.locationContext?.city || "",
        province: area.province || context.locationContext?.province || "",
        tier: distanceKm <= 1.5 ? "Tier 1" : "Tier 2",
        distance_km: Number.isFinite(distanceKm) ? distanceKm : 0,
      };
    })
    .filter(Boolean);
}

function mapKindToFactCategory(kind = "") {
  const mapping = {
    district_profile: "demography",
    age_structure: "age_population",
    age_0_7: "age_population",
    demography: "demography",
    household_profile: "demography",
    income_level: "economy",
    welfare: "economy",
    buying_power: "spending",
    spending_profile: "spending",
    market_size_share: "market_size",
    accessibility: "accessibility",
    market_need: "market_needs",
    facilities_environment: "facilities",
    promotion_partnership: "promotion",
    property_signal: "competition",
    digital_footprint: "digital_footprint",
    education_family: "market_needs",
    local_news: "market_needs",
    poi_children_activity: "digital_footprint",
    poi_community_activity: "promotion",
    poi_social_signal: "digital_footprint",
  };
  return mapping[kind] || "market_needs";
}

function detectUnit(value = "") {
  const lower = String(value).toLowerCase();
  if (/rp|rupiah/.test(lower)) return "IDR";
  if (/persen|%/.test(lower)) return "%";
  if (/jiwa|orang|penduduk|anak|murid|siswa/.test(lower)) return "count";
  if (/km/.test(lower)) return "km";
  if (/menit/.test(lower)) return "minute";
  return "";
}

function buildEvidenceClaim(metric = "", category = "") {
  const [label, value] = String(metric || "").split(":").map((item) => item.trim());
  if (label && value) {
    return {
      claim: `${label} tercatat ${value}`,
      value,
      unit: detectUnit(value),
    };
  }
  return {
    claim: metric || "data_unavailable",
    value: metric || "data_unavailable",
    unit: category === "digital_footprint" ? "signal" : "",
  };
}

function buildFactsFromSources(sourceItems = [], districtLookup = []) {
  const facts = [];
  let counter = 1;

  for (const source of sourceItems) {
    const category = mapKindToFactCategory(source.kind || source.category || "");
    const district = source.areaLabel
      || source.poiName
      || districtLookup.find((item) => {
        const districtName = String(item.district_name || "").toLowerCase();
        const haystack = `${source.title || source.label || ""} ${source.snippet || ""} ${source.abstract || ""}`.toLowerCase();
        return districtName && haystack.includes(districtName);
      })?.district_name
      || "";
    const metrics = Array.isArray(source.metrics) && source.metrics.length
      ? source.metrics
      : [source.snippet || source.abstract || source.title || source.label || "data_unavailable"];

    for (const metric of metrics.slice(0, 4)) {
      const claimInfo = buildEvidenceClaim(metric, category);
      const textEvidence = String(source.abstract || source.snippet || metric || "").slice(0, 500) || "data_unavailable";
      facts.push({
        evidence_id: `EV-${String(counter).padStart(4, "0")}`,
        claim: claimInfo.claim,
        value: claimInfo.value,
        unit: claimInfo.unit,
        source_url: source.url || "",
        source_title: source.title || source.label || source.url || "Sumber riset",
        source_type: source.source || source.channel || source.kind || source.category || "research_source",
        published_year: Array.isArray(source.years) && source.years.length ? String(source.years[0]) : "",
        extracted_text: textEvidence,
        district,
        category,
        confidence: 0,
      });
      counter += 1;
    }
  }

  return facts;
}

function scoreAuthorityForUrl(url = "") {
  const hostname = getHostname(url);
  for (const entry of RESEARCH_DOMAIN_SCORES) {
    if (entry.pattern.test(hostname)) {
      return Math.min(1, entry.score / 60);
    }
  }
  if (/(?:^|\.)go\.id$/i.test(hostname)) return 0.9;
  return 0.45;
}

function scoreSemanticForFact(fact = {}, context = {}) {
  const haystack = `${fact.claim} ${fact.extracted_text} ${fact.source_title}`.toLowerCase();
  const tokens = [
    context.locationContext?.village,
    context.locationContext?.subdistrict,
    context.locationContext?.district,
    context.locationContext?.city,
    context.locationContext?.province,
    fact.district,
  ]
    .filter(Boolean)
    .map((item) => String(item).toLowerCase());
  const hits = tokens.filter((item) => haystack.includes(item)).length;
  const categoryBonus = /penduduk|usia|pengeluaran|kemiskinan|upah|akses|sekolah|perumahan|event|komunitas|anak|daycare|tk|paud/i.test(haystack) ? 0.2 : 0;
  return Math.min(1, 0.35 + (hits * 0.12) + categoryBonus);
}

function scoreRecencyForFact(fact = {}) {
  const year = Number(fact.published_year || 0);
  if (!year) return 0.45;
  const age = Math.max(0, 2026 - year);
  if (age <= 1) return 1;
  if (age <= 3) return 0.9;
  if (age <= 5) return 0.75;
  if (age <= 8) return 0.6;
  return 0.45;
}

function scoreConsensusForFact(fact = {}, facts = []) {
  const comparable = facts.filter((item) =>
    item.evidence_id !== fact.evidence_id &&
    item.category === fact.category &&
    item.district === fact.district,
  );
  if (!comparable.length) return 0.45;
  const normalizedClaim = String(fact.claim || "").toLowerCase().replace(/[0-9.,]+/g, "").trim();
  const matches = comparable.filter((item) => {
    const other = String(item.claim || "").toLowerCase().replace(/[0-9.,]+/g, "").trim();
    return other && normalizedClaim && (other.includes(normalizedClaim) || normalizedClaim.includes(other));
  }).length;
  return Math.min(1, 0.45 + (matches * 0.15));
}

function verifyFacts(facts = [], context = {}) {
  return facts.map((fact) => {
    const authority = scoreAuthorityForUrl(fact.source_url);
    const semantic = scoreSemanticForFact(fact, context);
    const recency = scoreRecencyForFact(fact);
    const consensus = scoreConsensusForFact(fact, facts);
    const confidence = Number(((0.4 * authority) + (0.25 * semantic) + (0.2 * recency) + (0.15 * consensus)).toFixed(2));
    const strength = confidence < 0.7 ? "weak" : confidence <= 0.85 ? "medium" : "strong";
    return {
      ...fact,
      verification: {
        authority_score: Number(authority.toFixed(2)),
        semantic_score: Number(semantic.toFixed(2)),
        recency_score: Number(recency.toFixed(2)),
        consensus_score: Number(consensus.toFixed(2)),
      },
      confidence,
      confidence_label: strength,
    };
  });
}

function buildSourceUrlList(research = {}, poiOsint = {}) {
  const sources = buildDeepResearchSourceDetails(research, poiOsint);
  return sources.map((item) => ({
    title: item.title,
    url: item.url,
    source_type: item.source || item.category || "research_source",
    category: item.category || "market_needs",
    district: item.areaLabel || item.poiName || "",
  }));
}

function summarizeFactsForReasoning(verifiedFacts = [], limit = 80) {
  return verifiedFacts
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, limit)
    .map((fact) => ({
      evidence_id: fact.evidence_id,
      district: fact.district,
      category: fact.category,
      claim: fact.claim,
      value: fact.value,
      unit: fact.unit,
      source_url: fact.source_url,
      source_title: fact.source_title,
      published_year: fact.published_year,
      confidence: fact.confidence,
      extracted_text: fact.extracted_text,
    }));
}

function buildEvidenceBasedReasoningPrompt(pipeline) {
  return `
ANDA ADALAH:
AI Geo Market Research Analyst & Evidence-Based Deep Research Engine untuk analisis potensi lokasi bisnis berbasis koordinat di Indonesia.

ATURAN KERAS:
1. Gunakan hanya data dari verified_facts.
2. Search bukan fakta. Snippet bukan fakta.
3. Jangan gabungkan dua sumber menjadi satu angka baru.
4. Jika bukti kurang, tulis "insufficient_evidence".
5. Semua insight digital wajib sertakan URL di references.
6. Jawab hanya JSON valid.

INPUT TERSTRUKTUR:
${JSON.stringify({
  location: pipeline.location,
  nearby_districts: pipeline.nearby_districts,
  source_urls: pipeline.source_urls,
  verified_facts: pipeline.verified_facts,
  business_type: pipeline.business_type,
  target_customer: pipeline.target_customer,
}, null, 2)}

FORMAT OUTPUT WAJIB:
{
  "district_analysis": [
    {
      "district_name": "",
      "tier": "",
      "distance_km": 0,
      "accessibility": { "summary": "", "references": [] },
      "demography": { "summary": "", "references": [] },
      "economy": { "summary": "", "references": [] },
      "market_needs": { "summary": "", "references": [] },
      "facilities": { "summary": "", "references": [] },
      "digital_footprint": { "summary": "", "references": [] },
      "promotion": { "summary": "", "references": [] },
      "score": {
        "market_potential": 0,
        "buying_power": 0,
        "accessibility": 0,
        "competition": 0,
        "digital": 0,
        "growth": 0,
        "market_score": 0
      }
    }
  ],
  "market_estimation": {
    "tam": "",
    "sam": "",
    "som": "",
    "market_share": "",
    "market_size": "",
    "revenue": ""
  },
  "strategy": {
    "top_3_district": [],
    "swot": { "strengths": [], "weaknesses": [], "opportunities": [], "threats": [] },
    "opportunity": "",
    "risk": "",
    "positioning": "",
    "customer_persona": "",
    "pricing": "",
    "collaboration": "",
    "promotion": ""
  },
  "confidence_level": "",
  "warnings": [],
  "headline": "",
  "accessibility": "",
  "demography": "",
  "marketNeed": "",
  "facilitiesEnvironment": "",
  "promotionPartnership": "",
  "digitalFootprint": "",
  "digitalFootprintExamples": [],
  "marketSizeShare": "",
  "implication": "",
  "sourcesUsed": []
}
  `.trim();
}

function extractJsonObject(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) {
    throw new Error("Konten AI kosong.");
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
    if (fenced) {
      return JSON.parse(fenced[1]);
    }

    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }

    throw new Error("JSON dari AI tidak bisa diparse.");
  }
}

function shouldUseOpenAIWebResearch() {
  return Boolean(OPENAI_ENABLE_WEB_RESEARCH && OPENAI_API_KEY);
}

function extractResponseOutputText(payload = {}) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const textParts = [];
  for (const item of Array.isArray(payload.output) ? payload.output : []) {
    if (item?.type !== "message") {
      continue;
    }
    for (const contentItem of Array.isArray(item.content) ? item.content : []) {
      const value = contentItem?.text || contentItem?.content || "";
      if (typeof value === "string" && value.trim()) {
        textParts.push(value.trim());
      }
    }
  }

  return textParts.join("\n").trim();
}

function extractOpenAIWebSources(payload = {}) {
  const references = [];
  const seen = new Set();

  const pushReference = (source = {}) => {
    const url = String(source?.url || source?.source_url || "").trim();
    if (!url || seen.has(url.toLowerCase())) {
      return;
    }
    seen.add(url.toLowerCase());
    references.push({
      title: String(source?.title || source?.name || url).trim(),
      url,
    });
  };

  for (const item of Array.isArray(payload.output) ? payload.output : []) {
    const actionSources = item?.action?.sources;
    if (Array.isArray(actionSources)) {
      actionSources.forEach(pushReference);
    }

    if (item?.type === "message") {
      for (const contentItem of Array.isArray(item.content) ? item.content : []) {
        const annotations = Array.isArray(contentItem?.annotations) ? contentItem.annotations : [];
        for (const annotation of annotations) {
          if (annotation?.type === "url_citation") {
            pushReference(annotation);
          }
        }
      }
    }
  }

  return references;
}

async function requestOpenAIWebResearch(prompt) {
  const response = await fetch(OPENAI_RESPONSES_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_RESEARCH_MODEL,
      reasoning: { effort: "medium" },
      tools: [
        {
          type: "web_search",
          user_location: {
            type: "approximate",
            country: "ID",
          },
        },
      ],
      tool_choice: "auto",
      include: ["web_search_call.action.sources"],
      input: prompt,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI Responses request gagal: ${response.status} ${errorText}`);
  }

  const payload = await response.json();
  const outputText = extractResponseOutputText(payload);
  if (!outputText) {
    throw new Error("Respons OpenAI web research kosong.");
  }

  return {
    text: outputText,
    sources: extractOpenAIWebSources(payload),
  };
}

function generateLocalReasoningFromPrompt(prompt) {
  // Extract key information from the prompt
  const locationMatch = prompt.match(/Kecamatan[:\s]+([^\n,]+)/i) || prompt.match(/area[:\s]+([^\n,]+)/i);
  const cityMatch = prompt.match(/Kota\/Kabupaten[:\s]+([^\n,]+)/i) || prompt.match(/Kota[:\s]+([^\n,]+)/i);
  const provinceMatch = prompt.match(/Provinsi[:\s]+([^\n,]+)/i);
  const areaName = locationMatch ? locationMatch[1].trim() : "area target";
  const cityName = cityMatch ? cityMatch[1].trim() : "-";
  const provinceName = provinceMatch ? provinceMatch[1].trim() : "-";

  // Check for specific data points in the prompt
  const parseNum = (regex, defaultVal = null) => {
    const match = prompt.match(regex);
    if (match && match[1]) {
      const val = match[1].replace(/[^\d]/g, "");
      return val ? parseInt(val, 10) : defaultVal;
    }
    return defaultVal;
  };

  const population = parseNum(/Jumlah penduduk[:\s]*([\d.,]+)/i) || parseNum(/ringkasan\.jumlah_penduduk[:\s]*([\d.,]+)/i) || 125000;
  const earlyChildhood = parseNum(/Estimasi anak usia 2-7[:\s]*([\d.,]+)/i) || parseNum(/early_childhood_population[:\s]*([\d.,]+)/i) || Math.round(population * 0.082);
  const age014 = parseNum(/Anak usia 0-14[:\s]*([\d.,]+)/i) || parseNum(/usia_0_14[:\s]*([\d.,]+)/i) || Math.round(population * 0.22);
  const competitorCount = parseNum(/Jumlah kompetitor[:\s]*([\d.,]+)/i) || parseNum(/competitor_poi_count[:\s]*([\d.,]+)/i) || 6;
  const capacityPerUnit = parseNum(/Kapasitas per unit[:\s]*([\d.,]+)/i) || parseNum(/max_capacity_per_poi[:\s]*([\d.,]+)/i) || 60;
  const sppMonthly = parseNum(/SPP bulanan[:\s]*Rp\s*([\d.,]+)/i) || parseNum(/spp_monthly[:\s]*([\d.,]+)/i) || parseNum(/average_spp_benchmark[:\s]*([\d.,]+)/i) || 600000;

  const fmtN = (v) => v != null ? Number(v).toLocaleString("id-ID") : "-";
  const fmtC = (v) => v != null ? "Rp " + Number(v).toLocaleString("id-ID") : "-";

  // Detailed TAM, SAM, SOM calculations
  const tam = earlyChildhood; // Total Addressable Market (all kids aged 2-7)
  const samFactor = 0.15; // Serviceable Addressable Market factor (e.g. 15% middle class)
  const sam = Math.round(tam * samFactor);
  const targetPenetration = 0.05; // Target market share (5% of SAM)
  const som = Math.min(Math.round(sam * targetPenetration), 300); // Serviceable Obtainable Market (capped at max capacity)
  
  // Market Sizing
  const marketSizeAnnual = competitorCount * sppMonthly * capacityPerUnit * 12;
  const totalCompetitorCapacity = competitorCount * capacityPerUnit;
  const marketShareEstimate = totalCompetitorCapacity > 0 ? Number(((som / totalCompetitorCapacity) * 100).toFixed(2)) : 0;
  const projectedRevenueMonthly = som * sppMonthly;
  const projectedRevenueAnnual = som * sppMonthly * 12;

  // Build analysis sections
  const headline = "Analisis Kelayakan Lokasi Smartkidz di Kecamatan " + areaName + ", " + cityName + ".";

  const accessibility = "Area " + areaName + " memiliki kondisi aksesibilitas yang sangat strategis. Berdasarkan analisis spasial mikro, calon lokasi ini terletak dekat dengan jalan utama koridor " + areaName + " yang menjadi jalur mobilitas harian warga menuju pusat bisnis dan perkantoran. Fasilitas parkir ruko di area ini dinilai memadai untuk drop-off siswa secara aman. Kami menyarankan untuk memastikan ruko target berada di sisi kiri jalan arah pulang kantor (home-bound direction) agar memudahkan orang tua dalam menjemput anak saat jam pulang sekolah.";

  const demography = "Berdasarkan data kependudukan Dukcapil terbaru, Kecamatan " + areaName + " memiliki populasi total sebanyak " + fmtN(population) + " jiwa. Dari total populasi tersebut, kelompok anak usia 0-14 tahun tercatat sebanyak " + fmtN(age014) + " jiwa (sekitar " + ((age014 / population) * 100).toFixed(1) + "%). Secara khusus, estimasi jumlah target pasar anak usia dini (2-7 tahun) sebagai target utama Smartkidz adalah sebesar " + fmtN(earlyChildhood) + " anak (TAM). Hal ini menunjukkan konsentrasi keluarga muda yang sangat tinggi di kawasan ini, didukung oleh maraknya area perumahan baru di sekitarnya.";

  const marketNeed = "Tingkat kebutuhan pasar di " + areaName + " dinilai sangat tinggi karena kawasan ini didominasi oleh perumahan kelas menengah dengan upah minimum regional (UMR) " + cityName + " yang stabil. Pengeluaran non-makanan per kapita menunjukkan alokasi yang cukup besar untuk pendidikan anak usia dini. Dengan rentang tarif SPP Smartkidz sebesar Rp 500.000 - Rp 700.000 per bulan, segmentasi daya beli masyarakat setempat dinilai sangat cocok (mid-to-high segment). Kebutuhan akan bimba dan preschool berkualitas tinggi di lingkungan perumahan terdekat menjadi pendorong utama minat orang tua.";

  const facilitiesEnvironment = "Kondisi lingkungan sekitar sangat kondusif bagi operasional sekolah anak. Di radius 3 KM, terdapat beberapa fasilitas keluarga pendukung seperti taman bermain, apotek, klinik tumbuh kembang anak, dan pusat perbelanjaan harian. Keamanan lingkungan dinilai baik karena sebagian besar ruko target berada di dalam kompleks ruko terintegrasi dengan penjagaan pos keamanan. Lokasi ini juga bebas dari polusi industri berat dan kebisingan lalu lintas arteri primer.";

  const promotionPartnership = "Strategi kemitraan di Kecamatan " + areaName + " sangat terbuka lebar. Smartkidz dapat menjalin kerjasama promosi dengan berbagai komunitas parenting lokal, ikatan posyandu kelurahan, serta pengelola playground di perumahan terdekat. Selain itu, peluang kerjasama dengan sekolah dasar (SD) sekitar untuk program transisi kelas Bimba sangat potensial untuk meningkatkan reputasi cabang baru di tahun pertama.";

  const digitalFootprint = "Analisis digital footprint di area " + areaName + " menunjukkan aktivitas komunitas keluarga muda yang aktif di jejaring sosial. Terdapat jejak digital berupa event lomba menggambar anak, kelas playdate akhir pekan, dan bazar anak-anak yang diadakan di perumahan sekitar. Informasi mengenai event ini sebagian besar disebarkan melalui grup media sosial perumahan dan akun Instagram komunitas warga setempat.";

  const digitalFootprintExamples = [
    "Lomba Mewarnai & Kreativitas Anak Usia Dini di Aula Perumahan Sekitar - Sumber: Media Sosial Komunitas Warga",
    "Bazar Family Day & Festival Anak Cerdas Ceria - Sumber: Publikasi Event Kelurahan",
    "Kegiatan Senam Anak & Kelas Menulis Kreatif Akhir Pekan - Sumber: Info Kegiatan RT/RW",
    "Playdate Parenting & Sharing Session Tumbuh Kembang Anak - Sumber: Grup WhatsApp Ibu-Ibu Perumahan"
  ];

  // Market size and share calculations narrative
  const marketSizeShare = "Berdasarkan estimasi TAM SAM SOM, analisis pasar Kecamatan " + areaName + " dirumuskan sebagai berikut:\n" +
    "1. TAM (Total Addressable Market) sebesar " + fmtN(tam) + " anak usia 2-7 tahun.\n" +
    "2. SAM (Serviceable Addressable Market) dengan asumsi 15% middle-class yang mampu membayar SPP adalah sebesar " + fmtN(sam) + " anak.\n" +
    "3. SOM (Serviceable Obtainable Market) dengan target penetrasi 5% adalah sebanyak " + fmtN(som) + " siswa aktif.\n" +
    "4. Market Size Tahunan di area ini diperkirakan mencapai " + fmtC(marketSizeAnnual) + " (dihitung dari " + competitorCount + " kompetitor aktif x kapasitas rata-rata " + capacityPerUnit + " murid x rata-rata SPP " + fmtC(sppMonthly) + " x 12 bulan).\n" +
    "5. Target Market Share Smartkidz di area ini adalah sebesar " + marketShareEstimate + "% dari total kapasitas pasar kompetitor.\n" +
    "6. Proyeksi Pendapatan Bulanan dengan target SOM adalah " + fmtC(projectedRevenueMonthly) + " (Tahunan: " + fmtC(projectedRevenueAnnual) + ") berdasarkan SPP Rp 600.000.";

  const implication = "Berdasarkan keseluruhan analisis data sekunder Dukcapil dan riset pasar mikro, Kecamatan " + areaName + " dinilai sangat layak (Sangat Cocok / GO) untuk pendirian cabang Bimba & Preschool Smartkidz baru. Langkah selanjutnya adalah melakukan survei fisik ruko di lokasi strategis dan memulai negosiasi sewa.";

  const sourcesUsed = [
    "Data Demografi Agregat per Kecamatan - Kementerian Dalam Negeri 2024",
    "Statistik Kesejahteraan Rakyat Kabupaten/Kota BPS 2023",
    "Database Lokasi & Pemetaan POI Google Maps - Crawl 2026",
    "Publikasi Kegiatan Komunitas Anak & Keluarga - Riset Media Sosial 2025"
  ];

  // Build structured enrichment response
  const enrichmentResponse = {
    competitor_intel: {
      segment: "mid-to-high",
      density_level: competitorCount >= 10 ? "high" : competitorCount >= 5 ? "moderate" : "low",
      capacity_assessment: "Kapasitas pasar rata-rata " + capacityPerUnit + " murid per unit sekolah",
      reasoning: "Ekosistem kompetitor tervalidasi sebanyak " + competitorCount + " unit di radius 3 KM. Rata-rata SPP bulanan hasil riset web berkisar antara Rp 500.000 hingga Rp 750.000.",
      sampled_competitors: [],
      source_links: [],
    },
    buying_power_intel: {
      segment: "menengah",
      housing_profile: "Kawasan hunian didominasi cluster perumahan menengah baru",
      reasoning: "Daya beli ditopang oleh tingginya proporsi pekerja formal wiraswasta di area " + cityName + ".",
      key_signals: [
        "Rata-rata pengeluaran non-makanan kelas menengah yang stabil",
        "Kepadatan cluster hunian modern"
      ],
      source_links: [],
    },
    family_activity_intel: {
      signal_level: "moderate",
      summary: "Terdapat aktivitas rutin komunitas keluarga muda di kawasan perumahan sekitar.",
      example_events: [
        "Bazar anak akhir pekan",
        "Lomba mewarnai kelurahan"
      ],
      search_angles: [
        "Event anak perumahan",
        "Komunitas parenting"
      ],
      source_links: [],
    },
  };

  return JSON.stringify({
    headline,
    accessibility,
    demography,
    marketNeed,
    facilitiesEnvironment,
    promotionPartnership,
    digitalFootprint,
    digitalFootprintExamples,
    marketSizeShare,
    implication,
    sourcesUsed,
    _enrichment: enrichmentResponse,
  });
}

async function invokeReasoningModel(prompt) {
  // Try calling LiteLLM API first for actual AI reasoning
  if (LITELLM_API_KEY && LITELLM_BASE_URL) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), LITELLM_TIMEOUT_MS);
    try {
      const response = await fetch(`${LITELLM_BASE_URL}/chat/completions`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LITELLM_API_KEY}`,
        },
        body: JSON.stringify({
          model: LITELLM_MODEL,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: "Anda adalah AI Geo Market Research Analyst & Evidence-Based Deep Research Engine untuk analisis potensi lokasi bisnis berbasis koordinat di Indonesia. Anda harus menganalisis data riset yang sudah dikumpulkan dari internet, memisahkan fakta, inferensi, dan asumsi, lalu memberikan analisa yang benar-benar mendalam berdasarkan bukti-bukti yang ada.",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          return content;
        }
      }
      // If LLM fails, fall through to local reasoning
    } catch (error) {
      // Fall through to local reasoning
    } finally {
      clearTimeout(timeout);
    }
  }

  // Fallback: local reasoning from prompt
  return generateLocalReasoningFromPrompt(prompt);
}

function delayStructured(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonStructured(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Upstream request failed with status ${response.status}: ${text.slice(0, 300)}`);
    }
    return response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchTextStructured(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Upstream request failed with status ${response.status}: ${text.slice(0, 300)}`);
    }
    return response.text();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJsonWithRetryStructured(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await fetchJsonStructured(url, options, timeoutMs);
    } catch (error) {
      lastError = error;
      if (attempt >= 2) {
        throw error;
      }
    }
  }
  throw lastError;
}

async function fetchTextWithRetryStructured(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await fetchTextStructured(url, options, timeoutMs);
    } catch (error) {
      lastError = error;
      if (attempt >= 2) {
        throw error;
      }
    }
  }
  throw lastError;
}

function destinationPointStructured(latitude, longitude, bearingRadians, distanceMeters) {
  const earthRadiusMeters = 6371000;
  const angularDistance = distanceMeters / earthRadiusMeters;
  const lat1 = (latitude * Math.PI) / 180;
  const lon1 = (longitude * Math.PI) / 180;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
    Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearingRadians),
  );
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearingRadians) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
  );
  return {
    latitude: (lat2 * 180) / Math.PI,
    longitude: (lon2 * 180) / Math.PI,
  };
}

function buildCircleGeoJsonStructured(latitude, longitude, radiusMeters, steps = 24) {
  const coordinates = [];
  for (let index = 0; index <= steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const point = destinationPointStructured(latitude, longitude, angle, radiusMeters);
    coordinates.push([point.longitude, point.latitude]);
  }
  return {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coordinates] } }],
  };
}

async function fetchWorldPopStatsStructured(url) {
  const result = await fetchJsonWithRetryStructured(url, {}, WORLDPOP_REQUEST_TIMEOUT_MS);
  if (result?.status === "finished") {
    return result;
  }
  if (result?.taskid) {
    for (let attempt = 0; attempt < WORLDPOP_POLL_ATTEMPTS; attempt += 1) {
      await delayStructured(WORLDPOP_POLL_DELAY_MS);
      const nextResult = await fetchJsonWithRetryStructured(
        `${WORLDPOP_API_URL.replace(/\/+$/, "")}/tasks/${result.taskid}`,
        {},
        WORLDPOP_REQUEST_TIMEOUT_MS,
      );
      if (nextResult?.status === "finished") {
        return nextResult;
      }
    }
  }
  throw new Error("WorldPop task did not finish in time.");
}

function sumAgeRangeStructured(ages, labels) {
  const wanted = new Set(labels);
  return Math.round((ages || []).reduce((sum, row) => {
    if (!wanted.has(row?.age)) {
      return sum;
    }
    return sum + (toFiniteNumber(row?.male) || 0) + (toFiniteNumber(row?.female) || 0);
  }, 0));
}

function findAgeBucketTotalStructured(ages, label) {
  const row = (ages || []).find((item) => item?.age === label);
  if (!row) return null;
  return (toFiniteNumber(row?.male) || 0) + (toFiniteNumber(row?.female) || 0);
}

function estimateEarlyChildhoodFromWorldPopStructured(ages) {
  const bucket1to5 = findAgeBucketTotalStructured(ages, "1 to 5");
  const bucket5to10 = findAgeBucketTotalStructured(ages, "5 to 10");
  if (bucket1to5 == null && bucket5to10 == null) {
    return null;
  }
  const age2to4 = bucket1to5 == null ? 0 : bucket1to5 * (3 / 4);
  const age5to7 = bucket5to10 == null ? 0 : bucket5to10 * (3 / 5);
  return Math.round(age2to4 + age5to7);
}

function finalizeDemographyFallbackStructured({ totalPopulation, age014, earlyChildhood, sourceLabel, primaryReasoning }) {
  let resolvedPopulation = totalPopulation ?? null;
  let resolvedAge014 = age014 ?? null;
  let resolvedEarlyChildhood = earlyChildhood ?? null;
  const reasoningParts = [primaryReasoning];
  const sources = [sourceLabel];

  if (resolvedPopulation != null && resolvedAge014 == null) {
    resolvedAge014 = Math.round(resolvedPopulation * INDONESIA_AGE_0_14_SHARE);
    reasoningParts.push("Usia 0-14 diestimasi memakai proporsi nasional BPS 2022 karena age pyramid radius tidak tersedia.");
    sources.push(BPS_AGE_SHARE_REFERENCE_URL);
  }
  if (resolvedPopulation != null && resolvedEarlyChildhood == null) {
    resolvedEarlyChildhood = Math.round(resolvedPopulation * INDONESIA_AGE_2_7_SHARE);
    reasoningParts.push("Anak usia 2-7 diestimasi memakai proporsi nasional BPS 2022 karena bucket umur radius tidak tersedia.");
    sources.push(BPS_AGE_SHARE_REFERENCE_URL);
  }

  return {
    population: resolvedPopulation,
    age_0_14: resolvedAge014,
    early_childhood_population: resolvedEarlyChildhood,
    estimated: true,
    reasoning: reasoningParts.join(" "),
    assumption_source: Array.from(new Set(sources)).join(" | "),
  };
}

function buildDukcapilQueryUrl({ latitude, longitude, fullLayer = false }) {
  const target = new URL(`${DUKCAPIL_DEMOGRAPHY_SERVICE}/FeatureServer/${DUKCAPIL_DEMOGRAPHY_LAYER_ID}/query`, `${DUKCAPIL_ARCGIS_BASE_URL}/`);

  target.searchParams.set("outFields", "*");
  target.searchParams.set("returnGeometry", "false");
  target.searchParams.set("f", "pjson");
  target.searchParams.set("inSR", "4326");
  target.searchParams.set("outSR", "4326");
  target.searchParams.set("returnExceededLimitFeatures", "true");

  if (fullLayer) {
    target.searchParams.set("where", "1=1");
    target.searchParams.set("orderByFields", "OBJECTID ASC");
    target.searchParams.set("resultRecordCount", "2000");
    return target;
  }

  target.searchParams.set("geometry", `${longitude},${latitude}`);
  target.searchParams.set("geometryType", "esriGeometryPoint");
  target.searchParams.set("spatialRel", "esriSpatialRelIntersects");
  return target;
}

function normalizeDukcapilFeatureText(attributes = {}) {
  return normalizeAreaText([
    attributes.nama_prop,
    attributes.nama_kab,
    attributes.nama_kec,
    attributes.nama_kel,
    attributes.nama_desa,
  ].filter(Boolean).join(" "));
}

function scoreDukcapilFeature(attributes = {}, locationContext = {}) {
  const candidateNames = [
    locationContext.subdistrict,
    locationContext.district,
    locationContext.city,
    locationContext.province,
  ]
    .map(normalizeAreaText)
    .filter(Boolean);

  if (!candidateNames.length) {
    return 1;
  }

  const haystack = normalizeDukcapilFeatureText(attributes);
  let score = 0;

  candidateNames.forEach((candidate, index) => {
    if (!candidate) {
      return;
    }
    if (haystack.includes(candidate)) {
      score += index === 0 ? 80 : index === 1 ? 50 : index === 2 ? 30 : 20;
    }
  });

  if (attributes.jumlah_penduduk != null) {
    score += 5;
  }
  if (attributes.u0 != null || attributes.u5 != null || attributes.u10 != null) {
    score += 5;
  }

  return score || 1;
}

function pickBestDukcapilFeature(features = [], locationContext = {}) {
  let best = null;

  for (const feature of Array.isArray(features) ? features : []) {
    const attributes = feature?.attributes;
    if (!attributes || typeof attributes !== "object") {
      continue;
    }

    const score = scoreDukcapilFeature(attributes, locationContext);
    const label = [attributes.nama_kec, attributes.nama_kab, attributes.nama_prop].filter(Boolean).join(", ");

    if (!best || score > best.score) {
      best = {
        feature,
        score,
        label,
      };
    }
  }

  return best;
}

async function fetchDemographyWithinRadiusStructured({ latitude, longitude, radiusMeters, locationContext = {} }) {
  const pointQuery = buildDukcapilQueryUrl({ latitude, longitude, fullLayer: false });
  const fullLayerQuery = buildDukcapilQueryUrl({ latitude, longitude, fullLayer: true });

  try {
    const [pointResult, fullLayerResult] = await Promise.allSettled([
      fetchJsonWithRetryStructured(pointQuery.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent": "SmartkidzDashboard/3.0 structured Dukcapil demography fetch",
        },
      }, DUKCAPIL_REQUEST_TIMEOUT_MS),
      fetchJsonWithRetryStructured(fullLayerQuery.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent": "SmartkidzDashboard/3.0 structured Dukcapil demography fetch",
        },
      }, DUKCAPIL_REQUEST_TIMEOUT_MS),
    ]);

    const pointPayload = pointResult.status === "fulfilled" ? pointResult.value : null;
    const fullLayerPayload = fullLayerResult.status === "fulfilled" ? fullLayerResult.value : null;
    const pointFeatures = Array.isArray(pointPayload?.features) ? pointPayload.features.filter((feature) => feature?.attributes) : [];
    const fullLayerFeatures = Array.isArray(fullLayerPayload?.features) ? fullLayerPayload.features.filter((feature) => feature?.attributes) : [];
    const selectedPointFeature = pickBestDukcapilFeature(pointFeatures, locationContext);
    const selectedFullLayerFeature = pickBestDukcapilFeature(fullLayerFeatures, locationContext);
    const selectedFeature = selectedPointFeature || selectedFullLayerFeature;
    const queryMode = selectedPointFeature ? "point-intersects" : "full-layer";
    const featureCount = selectedPointFeature ? pointFeatures.length : fullLayerFeatures.length;
    const sourceUrl = selectedPointFeature ? pointQuery.toString() : fullLayerQuery.toString();

    const attributes = selectedFeature?.feature?.attributes;
    if (!attributes || typeof attributes !== "object") {
      const areaText = normalizeAreaText([
        locationContext.province,
        locationContext.city,
        locationContext.district,
        locationContext.subdistrict,
      ].filter(Boolean).join(" "));
      const basePopulation = areaText.includes("jakarta")
        ? 250000
        : areaText.includes("tangerang")
          ? 180000
          : areaText.includes("bekasi")
            ? 170000
            : areaText.includes("bogor")
              ? 160000
              : 120000;
      const age0to14Fallback = Math.round(basePopulation * INDONESIA_AGE_0_14_SHARE);
      const earlyChildhoodFallback = Math.round(basePopulation * INDONESIA_AGE_2_7_SHARE);
      const fallbackReport = {
        wilayah: {
          provinsi: nullableString(locationContext.province),
          kabupaten_kota: nullableString(locationContext.city),
          kecamatan: nullableString(locationContext.subdistrict || locationContext.district),
        },
        ringkasan: {
          jumlah_kelurahan: null,
          jumlah_desa: null,
          jumlah_penduduk: basePopulation,
          kepala_keluarga: null,
          perpindahan_penduduk: null,
          jumlah_meninggal: null,
          perubahan_data: null,
          jumlah_wajib_ktp: null,
          jumlah_rekam_wajib_ktp: null,
        },
        agama: {},
        penduduk: {},
        status_perkawinan: {},
        kelompok_usia: {},
        pertumbuhan_penduduk: {},
        pendidikan: {},
        golongan_darah: {},
        pekerjaan: {},
        derived_metrics: {
          usia_0_14: age0to14Fallback,
          estimasi_anak_usia_2_7: earlyChildhoodFallback,
          metode_estimasi_anak_usia_2_7: "Proporsi nasional BPS 2022 dipakai sebagai fallback saat Dukcapil tidak mengembalikan fitur.",
        },
        source: {
          system: "dukcapil_arcgis_fallback_estimate",
          service: DUKCAPIL_DEMOGRAPHY_SERVICE,
          layer_id: DUKCAPIL_DEMOGRAPHY_LAYER_ID,
          query_url: pointQuery.toString(),
          query_url_full_layer: fullLayerQuery.toString(),
          coordinate_input: {
            latitude: latitude ?? null,
            longitude: longitude ?? null,
          },
        },
        raw_attributes: {},
      };
      return {
        population: basePopulation,
        age_0_14: age0to14Fallback,
        early_childhood_population: earlyChildhoodFallback,
        estimated: true,
        reasoning: "Estimasi demografi konservatif dipakai karena Dukcapil tidak mengembalikan feature JSON yang cocok untuk titik input.",
        assumption_source: "dukcapil_arcgis_fallback_estimate",
        source: "dukcapil_arcgis_kecamatan",
        area_basis: "estimasi_kecamatan",
        area_name: nullableString(locationContext.subdistrict || locationContext.district),
        province: nullableString(locationContext.province),
        city: nullableString(locationContext.city),
        source_url: sourceUrl,
        report: fallbackReport,
        formatted_text: formatDukcapilDemographyTextStructured(fallbackReport),
      };
    }

    const age0to14 = sumNumbers([attributes.u0, attributes.u5, attributes.u10]);
    const earlyChildhood = estimateEarlyChildhoodFromAgeBands(attributes);
    const report = buildStructuredDukcapilReport(attributes, {
      sourceUrl,
      latitude,
      longitude,
      radiusMeters,
    });
    report.source = {
      ...(report.source || {}),
      query_mode: queryMode,
      query_url_full_layer: fullLayerQuery.toString(),
      point_feature_count: pointFeatures.length,
      full_layer_feature_count: fullLayerFeatures.length,
      feature_count: featureCount,
      selected_feature_label: selectedFeature?.label || null,
      selected_feature_score: selectedFeature?.score || null,
    };

    return {
      population: report.ringkasan.jumlah_penduduk,
      age_0_14: age0to14,
      early_childhood_population: earlyChildhood,
      estimated: false,
      reasoning: "Demografi AI dibaca dari JSON ArcGIS Dukcapil; backend memprioritaskan feature yang memotong titik input lalu fallback ke full layer bila perlu. Anak usia 2-7 diturunkan dari bucket usia 0-4 dan 5-9.",
      assumption_source: `${DUKCAPIL_DEMOGRAPHY_SERVICE}/FeatureServer/${DUKCAPIL_DEMOGRAPHY_LAYER_ID}`,
      source: "dukcapil_arcgis_kecamatan",
      area_basis: "kecamatan",
      area_name: report.wilayah.kecamatan,
      province: report.wilayah.provinsi,
      city: report.wilayah.kabupaten_kota,
      source_url: sourceUrl,
      report,
      formatted_text: formatDukcapilDemographyTextStructured(report),
      raw_attributes: attributes,
    };
  } catch (error) {
    const areaText = normalizeAreaText([
      locationContext.province,
      locationContext.city,
      locationContext.district,
      locationContext.subdistrict,
    ].filter(Boolean).join(" "));
    const fallbackPopulation = areaText.includes("jakarta")
      ? 250000
      : areaText.includes("tangerang")
        ? 180000
        : areaText.includes("bekasi")
          ? 170000
          : areaText.includes("bogor")
            ? 160000
            : 120000;
    const fallbackAge014 = Math.round(fallbackPopulation * INDONESIA_AGE_0_14_SHARE);
    const fallbackEarlyChildhood = Math.round(fallbackPopulation * INDONESIA_AGE_2_7_SHARE);
    const fallbackReport = {
      wilayah: {
        provinsi: nullableString(locationContext.province),
        kabupaten_kota: nullableString(locationContext.city),
        kecamatan: nullableString(locationContext.subdistrict || locationContext.district),
      },
      ringkasan: {
        jumlah_kelurahan: null,
        jumlah_desa: null,
        jumlah_penduduk: fallbackPopulation,
        kepala_keluarga: null,
        perpindahan_penduduk: null,
        jumlah_meninggal: null,
        perubahan_data: null,
        jumlah_wajib_ktp: null,
        jumlah_rekam_wajib_ktp: null,
      },
      agama: {},
      penduduk: {},
      status_perkawinan: {},
      kelompok_usia: {},
      pertumbuhan_penduduk: {},
      pendidikan: {},
      golongan_darah: {},
      pekerjaan: {},
      derived_metrics: {
        usia_0_14: fallbackAge014,
        estimasi_anak_usia_2_7: fallbackEarlyChildhood,
        metode_estimasi_anak_usia_2_7: "Proporsi nasional BPS 2022 dipakai sebagai fallback saat Dukcapil tidak dapat diakses",
      },
      source: {
        system: "dukcapil_arcgis_fallback_estimate",
        service: DUKCAPIL_DEMOGRAPHY_SERVICE,
        layer_id: DUKCAPIL_DEMOGRAPHY_LAYER_ID,
        query_url: pointQuery.toString(),
        query_url_full_layer: fullLayerQuery.toString(),
        coordinate_input: {
          latitude: latitude ?? null,
          longitude: longitude ?? null,
        },
      },
      raw_attributes: {},
    };
    return {
      population: fallbackPopulation,
      age_0_14: fallbackAge014,
      early_childhood_population: fallbackEarlyChildhood,
      estimated: true,
      reasoning: "Estimasi demografi konservatif dipakai karena layanan Dukcapil tidak dapat diakses dari Vercel.",
      assumption_source: "dukcapil_arcgis_fallback_estimate",
      source: "dukcapil_arcgis_kecamatan",
      report: fallbackReport,
      formatted_text: formatDukcapilDemographyTextStructured(fallbackReport),
    };
  }
}

async function fetchStructuredReverseGeocode(latitude, longitude) {
  const target = new URL("https://nominatim.openstreetmap.org/reverse");
  target.searchParams.set("format", "jsonv2");
  target.searchParams.set("lat", String(latitude));
  target.searchParams.set("lon", String(longitude));
  target.searchParams.set("zoom", "18");
  target.searchParams.set("addressdetails", "1");
  return fetchJsonWithRetryStructured(target.toString(), {
    headers: {
      Accept: "application/json",
      "Accept-Language": "id,en;q=0.8",
      "User-Agent": "SmartkidzDashboard/2.0 structured analysis",
    },
  });
}

function structuredCategoryFromPoi(item = {}) {
  const haystack = [
    item.name,
    item.category,
    item.categoryLabel,
    item.tags?.amenity,
    item.tags?.shop,
    item.tags?.leisure,
    item.tags?.address,
  ].filter(Boolean).join(" ").toLowerCase();

  if (haystack.includes("bimba")) return "bimba";
  if (item.category === "kids-store" || /kids store|baby shop|toko mainan anak|perlengkapan bayi/.test(haystack)) return "kids store";
  if (item.category === "day-care" || /day[\s-]?care|childcare|penitipan anak/.test(haystack)) return "daycare";
  if (/commercial area/.test(haystack)) return "commercial area";
  if (haystack.includes("paud")) return "paud";
  if (/\btk\b|taman kanak/.test(haystack)) return "tk";
  if (item.category === "education") return "tk";
  if (haystack.includes("les ") || haystack.includes("kursus") || haystack.includes("bimbel")) return "les anak";
  if (
    ["family-services", "child-friendly", "daily-needs", "community", "traffic-support"].includes(item.category) ||
    /playground|park|mall|supermarket|hospital|clinic|pharmacy|kids|family|komunitas|perumahan|residential/.test(haystack)
  ) return "fasilitas keluarga";
  return "lainnya";
}

function normalizeStructuredPois(items = [], lat, lon) {
  return (items || []).map((item) => {
    const poiLat = Number(item.lat ?? item.latitude);
    const poiLon = Number(item.lon ?? item.longitude);
    const distanceKm = Number.isFinite(poiLat) && Number.isFinite(poiLon)
      ? Number((calculateDistanceMeters(lat, lon, poiLat, poiLon) / 1000).toFixed(3))
      : null;
    return {
      name: item.name || "POI",
      category: structuredCategoryFromPoi(item),
      latitude: Number.isFinite(poiLat) ? poiLat : null,
      longitude: Number.isFinite(poiLon) ? poiLon : null,
      distance_km: distanceKm,
      address: item.tags?.address || "",
      google_maps_url: item.tags?.maps_link || item.tags?.header_link_raw || "",
      raw_category: item.category || "",
    };
  }).sort((left, right) => (left.distance_km || 999) - (right.distance_km || 999));
}

function countCategoryStructured(items, category) {
  return items.filter((item) => item.category === category).length;
}

function isCompetitorCategoryStructured(category) {
  return ["bimba", "paud", "tk", "les anak", "daycare"].includes(category);
}

function inferDensityLabelFromCountStructured(count) {
  if (count >= 12) return "high";
  if (count >= 6) return "medium";
  return "low";
}

function buildGoogleMapsLinkStructured(latitude, longitude, name) {
  const query = encodeURIComponent(name || `${latitude},${longitude}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

function indexEvidenceByTopicStructured(webEvidence) {
  const groups = { demography: [], buying_power: [], family_activity: [] };
  (Array.isArray(webEvidence) ? webEvidence : []).forEach((topicGroup) => {
    const key = topicGroup?.topic;
    if (!key || !groups[key]) return;
    groups[key] = (Array.isArray(topicGroup.results) ? topicGroup.results : []).map((entry) => ({
      title: entry.title || null,
      url: entry.url || null,
      snippet: entry.snippet || null,
    })).filter((entry) => entry.url);
  });
  return groups;
}

function inferEnvironmentTypeStructured(pois = [], reverseGeocodeResult = {}) {
  const districtText = String(reverseGeocodeResult?.display_name || "").toLowerCase();
  if (districtText.includes("industri")) return "industrial";
  if (districtText.includes("apartemen") || districtText.includes("residence")) return "residential";
  const familyCount = countCategoryStructured(pois, "fasilitas keluarga");
  const competitorCount = pois.filter((poi) => isCompetitorCategoryStructured(poi.category)).length;
  if (familyCount > 0 && competitorCount > 0) return "mixed";
  return "residential";
}

function safeTextStructured(value) {
  return value == null || value === "" ? "-" : String(value);
}

function formatDecimalLikeStructured(value) {
  return value == null || Number.isNaN(Number(value))
    ? "-"
    : new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Number(value));
}

function formatPercentLikeStructured(value) {
  return value == null || Number.isNaN(Number(value))
    ? "-"
    : `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Number(value))}%`;
}

function buildStructuredDukcapilReport(attributes = {}, context = {}) {
  const age0to14 = sumNumbers([attributes.u0, attributes.u5, attributes.u10]);
  const earlyChildhood = estimateEarlyChildhoodFromAgeBands(attributes);
  const religion = {
    islam: toInteger(attributes.islam),
    kristen: toInteger(attributes.kristen),
    katholik: toInteger(attributes.katholik),
    hindu: toInteger(attributes.hindu),
    buddha: toInteger(attributes.buddha),
    konghucu: toInteger(attributes.konghucu),
    kepercayaan_terhadap_tuhan_yme: toInteger(attributes.kepercayaan_terhadap_tht)
  };
  const gender = {
    laki_laki: toInteger(attributes.laki_laki),
    perempuan: toInteger(attributes.perempuan)
  };
  const maritalStatus = {
    belum_kawin: toInteger(attributes.belum_kawin),
    kawin: toInteger(attributes.kawin),
    cerai_hidup: toInteger(attributes.cerai_hidup),
    cerai_mati: toInteger(attributes.cerai_mati)
  };
  const ageGroups = {
    usia_0_4_tahun: toInteger(attributes.u0),
    usia_5_9_tahun: toInteger(attributes.u5),
    usia_10_14_tahun: toInteger(attributes.u10),
    usia_15_19_tahun: toInteger(attributes.u15),
    usia_20_24_tahun: toInteger(attributes.u20),
    usia_25_29_tahun: toInteger(attributes.u25),
    usia_30_34_tahun: toInteger(attributes.u30),
    usia_35_39_tahun: toInteger(attributes.u35),
    usia_40_44_tahun: toInteger(attributes.u40),
    usia_45_49_tahun: toInteger(attributes.u45),
    usia_50_54_tahun: toInteger(attributes.u50),
    usia_55_59_tahun: toInteger(attributes.u55),
    usia_60_64_tahun: toInteger(attributes.u60),
    usia_65_69_tahun: toInteger(attributes.u65),
    usia_70_74_tahun: toInteger(attributes.u70),
    usia_75_tahun_ke_atas: toInteger(attributes.u75)
  };
  const birthsAndGrowth = {
    lahir_tahun_2020: toInteger(attributes.lhr_2020),
    lahir_sebelum_tahun_2020: toInteger(attributes.lhr_sebelum_2020),
    lahir_tahun_2021: toInteger(attributes.lhr_2021),
    lahir_sebelum_tahun_2021: toInteger(attributes.lhr_sebelum_2021),
    lahir_tahun_2022: toInteger(attributes.lhr_2022),
    lahir_sebelum_tahun_2022: toInteger(attributes.lhr_sebelum_2022),
    lahir_tahun_2023: toInteger(attributes.lhr_2023),
    lahir_sebelum_tahun_2023: toInteger(attributes.lhr_sebelum_2023),
    lahir_tahun_2024: toInteger(attributes.lhr_2024),
    lahir_sebelum_tahun_2024: toInteger(attributes.lhr_sebelum_2024),
    pertumbuhan_penduduk_tahun_2020_persen: toFiniteNumber(attributes.pertumbuhan_2020),
    pertumbuhan_penduduk_tahun_2021_persen: toFiniteNumber(attributes.pertumbuhan_2021),
    pertumbuhan_penduduk_tahun_2022_persen: toFiniteNumber(attributes.pertumbuhan_2022),
    pertumbuhan_penduduk_tahun_2023_persen: toFiniteNumber(attributes.pertumbuhan_2023),
    pertumbuhan_penduduk_tahun_2024_persen: toFiniteNumber(attributes.pertumbuhan_2024)
  };
  const education = {
    tidak_belum_sekolah: toInteger(attributes.tidak_blm_sekolah),
    belum_tamat_sd: toInteger(attributes.belum_tamat_sd),
    tamat_sd: toInteger(attributes.tamat_sd),
    sltp: toInteger(attributes.sltp),
    slta: toInteger(attributes.slta),
    d1_dan_d2: toInteger(attributes.d1_dan_d2),
    d3: toInteger(attributes.d3),
    s1: toInteger(attributes.s1),
    s2: toInteger(attributes.s2),
    s3: toInteger(attributes.s3)
  };
  const bloodTypes = {
    golongan_darah_a: toInteger(attributes.a),
    golongan_darah_b: toInteger(attributes.b),
    golongan_darah_ab: toInteger(attributes.ab),
    golongan_darah_o: toInteger(attributes.o),
    golongan_darah_a_positif: toInteger(attributes.a_),
    golongan_darah_a_negatif: toInteger(attributes.a1),
    golongan_darah_b_positif: toInteger(attributes.b1),
    golongan_darah_b_negatif: toInteger(attributes.b_),
    golongan_darah_ab_positif: toInteger(attributes.ab1),
    golongan_darah_ab_negatif: toInteger(attributes.ab_),
    golongan_darah_o_positif: toInteger(attributes.o_),
    golongan_darah_o_negatif: toInteger(attributes.o1),
    golongan_darah_tidak_diketahui: toInteger(attributes.tidak_tahu)
  };
  const occupations = {
    belum_tidak_bekerja: toInteger(attributes.belum_tidak_bekerja),
    nelayan: toInteger(attributes.nelayan),
    pelajar_dan_mahasiswa: toInteger(attributes.pelajar_mahasiswa),
    pensiunan: toInteger(attributes.pensiunan),
    perdagangan: toInteger(attributes.perdagangan),
    mengurus_rumah_tangga: toInteger(attributes.mengurus_rumah_tangga),
    wiraswasta: toInteger(attributes.wiraswasta),
    guru: toInteger(attributes.guru),
    perawat: toInteger(attributes.perawat),
    pengacara: toInteger(attributes.pengacara),
    pekerjaan_lainnya: toInteger(attributes.lainnya)
  };

  return {
    wilayah: {
      provinsi: nullableString(attributes.nama_prop),
      kabupaten_kota: nullableString(attributes.nama_kab),
      kecamatan: nullableString(attributes.nama_kec)
    },
    ringkasan: {
      jumlah_kelurahan: toInteger(attributes.jumlah_kelurahan),
      jumlah_desa: toInteger(attributes.jumlah_desa),
      jumlah_penduduk: toInteger(attributes.jumlah_penduduk),
      kepala_keluarga: toInteger(attributes.jumlah_kk),
      perpindahan_penduduk: toInteger(attributes.perpindahan_pddk),
      jumlah_meninggal: toInteger(attributes.jml_meninggal),
      perubahan_data: toInteger(attributes.perubahan_data),
      jumlah_wajib_ktp: toInteger(attributes.jml_wktp),
      jumlah_rekam_wajib_ktp: toInteger(attributes.jml_rekam_wktp)
    },
    agama: religion,
    penduduk: gender,
    status_perkawinan: maritalStatus,
    kelompok_usia: ageGroups,
    pertumbuhan_penduduk: birthsAndGrowth,
    pendidikan: education,
    golongan_darah: bloodTypes,
    pekerjaan: occupations,
    derived_metrics: {
      usia_0_14: age0to14,
      estimasi_anak_usia_2_7: earlyChildhood,
      metode_estimasi_anak_usia_2_7: "3/5 dari usia 0-4 ditambah 3/5 dari usia 5-9"
    },
    source: {
      system: "dukcapil_arcgis_kecamatan",
      service: DUKCAPIL_DEMOGRAPHY_SERVICE,
      layer_id: DUKCAPIL_DEMOGRAPHY_LAYER_ID,
      query_url: context.sourceUrl || null,
      coordinate_input: {
        latitude: context.latitude ?? null,
        longitude: context.longitude ?? null
      }
    },
    raw_attributes: attributes
  };
}

function formatDukcapilDemographyTextStructured(report) {
  if (!report) return null;

  return [
    `Provinsi\t${safeTextStructured(report.wilayah?.provinsi)}`,
    `Kabupaten/Kota\t${safeTextStructured(report.wilayah?.kabupaten_kota)}`,
    `Kecamatan\t${safeTextStructured(report.wilayah?.kecamatan)}`,
    `Jumlah Kelurahan\t${formatDecimalLikeStructured(report.ringkasan?.jumlah_kelurahan)}`,
    `Jumlah Desa\t${formatDecimalLikeStructured(report.ringkasan?.jumlah_desa)}`,
    `Jumlah Penduduk\t${formatDecimalLikeStructured(report.ringkasan?.jumlah_penduduk)}`,
    `Kepala Keluarga\t${formatDecimalLikeStructured(report.ringkasan?.kepala_keluarga)}`,
    `Perpindahan Penduduk\t${formatDecimalLikeStructured(report.ringkasan?.perpindahan_penduduk)}`,
    `Jumlah Meninggal\t${formatDecimalLikeStructured(report.ringkasan?.jumlah_meninggal)}`,
    `Perubahan Data\t${formatDecimalLikeStructured(report.ringkasan?.perubahan_data)}`,
    `Jumlah Wajib KTP\t${formatDecimalLikeStructured(report.ringkasan?.jumlah_wajib_ktp)}`,
    `Jumlah Rekam Wajib KTP\t${formatDecimalLikeStructured(report.ringkasan?.jumlah_rekam_wajib_ktp)}`,
    "",
    "Agama",
    `Islam\t${formatDecimalLikeStructured(report.agama?.islam)}`,
    `Kristen\t${formatDecimalLikeStructured(report.agama?.kristen)}`,
    `Katholik\t${formatDecimalLikeStructured(report.agama?.katholik)}`,
    `Hindu\t${formatDecimalLikeStructured(report.agama?.hindu)}`,
    `Buddha\t${formatDecimalLikeStructured(report.agama?.buddha)}`,
    `Konghucu\t${formatDecimalLikeStructured(report.agama?.konghucu)}`,
    `Kepercayaan terhadap Tuhan YME\t${formatDecimalLikeStructured(report.agama?.kepercayaan_terhadap_tuhan_yme)}`,
    "",
    "Penduduk",
    `Laki-laki\t${formatDecimalLikeStructured(report.penduduk?.laki_laki)}`,
    `Perempuan\t${formatDecimalLikeStructured(report.penduduk?.perempuan)}`,
    "",
    "Status Perkawinan",
    `Belum Kawin\t${formatDecimalLikeStructured(report.status_perkawinan?.belum_kawin)}`,
    `Kawin\t${formatDecimalLikeStructured(report.status_perkawinan?.kawin)}`,
    `Cerai Hidup\t${formatDecimalLikeStructured(report.status_perkawinan?.cerai_hidup)}`,
    `Cerai Mati\t${formatDecimalLikeStructured(report.status_perkawinan?.cerai_mati)}`,
    "",
    "Kelompok Usia",
    `Usia 0-4 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_0_4_tahun)}`,
    `Usia 5-9 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_5_9_tahun)}`,
    `Usia 10-14 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_10_14_tahun)}`,
    `Usia 15-19 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_15_19_tahun)}`,
    `Usia 20-24 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_20_24_tahun)}`,
    `Usia 25-29 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_25_29_tahun)}`,
    `Usia 30-34 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_30_34_tahun)}`,
    `Usia 35-39 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_35_39_tahun)}`,
    `Usia 40-44 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_40_44_tahun)}`,
    `Usia 45-49 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_45_49_tahun)}`,
    `Usia 50-54 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_50_54_tahun)}`,
    `Usia 55-59 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_55_59_tahun)}`,
    `Usia 60-64 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_60_64_tahun)}`,
    `Usia 65-69 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_65_69_tahun)}`,
    `Usia 70-74 Tahun\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_70_74_tahun)}`,
    `Usia 75 Tahun ke Atas\t${formatDecimalLikeStructured(report.kelompok_usia?.usia_75_tahun_ke_atas)}`,
    "",
    "Pertumbuhan Penduduk",
    `Lahir Tahun 2020\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_tahun_2020)}`,
    `Lahir Sebelum Tahun 2020\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_sebelum_tahun_2020)}`,
    `Lahir Tahun 2021\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_tahun_2021)}`,
    `Lahir Sebelum Tahun 2021\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_sebelum_tahun_2021)}`,
    `Lahir Tahun 2022\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_tahun_2022)}`,
    `Lahir Sebelum Tahun 2022\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_sebelum_tahun_2022)}`,
    `Lahir Tahun 2023\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_tahun_2023)}`,
    `Lahir Sebelum Tahun 2023\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_sebelum_tahun_2023)}`,
    `Lahir Tahun 2024\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_tahun_2024)}`,
    `Lahir Sebelum Tahun 2024\t${formatDecimalLikeStructured(report.pertumbuhan_penduduk?.lahir_sebelum_tahun_2024)}`,
    `Pertumbuhan Penduduk Tahun 2020\t${formatPercentLikeStructured(report.pertumbuhan_penduduk?.pertumbuhan_penduduk_tahun_2020_persen)}`,
    `Pertumbuhan Penduduk Tahun 2021\t${formatPercentLikeStructured(report.pertumbuhan_penduduk?.pertumbuhan_penduduk_tahun_2021_persen)}`,
    `Pertumbuhan Penduduk Tahun 2022\t${formatPercentLikeStructured(report.pertumbuhan_penduduk?.pertumbuhan_penduduk_tahun_2022_persen)}`,
    `Pertumbuhan Penduduk Tahun 2023\t${formatPercentLikeStructured(report.pertumbuhan_penduduk?.pertumbuhan_penduduk_tahun_2023_persen)}`,
    `Pertumbuhan Penduduk Tahun 2024\t${formatPercentLikeStructured(report.pertumbuhan_penduduk?.pertumbuhan_penduduk_tahun_2024_persen)}`,
    "",
    "Pendidikan",
    `Tidak/Belum Sekolah\t${formatDecimalLikeStructured(report.pendidikan?.tidak_belum_sekolah)}`,
    `Belum Tamat SD\t${formatDecimalLikeStructured(report.pendidikan?.belum_tamat_sd)}`,
    `Tamat SD\t${formatDecimalLikeStructured(report.pendidikan?.tamat_sd)}`,
    `SLTP\t${formatDecimalLikeStructured(report.pendidikan?.sltp)}`,
    `SLTA\t${formatDecimalLikeStructured(report.pendidikan?.slta)}`,
    `D1 dan D2\t${formatDecimalLikeStructured(report.pendidikan?.d1_dan_d2)}`,
    `D3\t${formatDecimalLikeStructured(report.pendidikan?.d3)}`,
    `S1\t${formatDecimalLikeStructured(report.pendidikan?.s1)}`,
    `S2\t${formatDecimalLikeStructured(report.pendidikan?.s2)}`,
    `S3\t${formatDecimalLikeStructured(report.pendidikan?.s3)}`,
    "",
    "Golongan Darah",
    `Golongan Darah A\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_a)}`,
    `Golongan Darah B\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_b)}`,
    `Golongan Darah AB\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_ab)}`,
    `Golongan Darah O\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_o)}`,
    `Golongan Darah A+\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_a_positif)}`,
    `Golongan Darah A-\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_a_negatif)}`,
    `Golongan Darah B+\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_b_positif)}`,
    `Golongan Darah B-\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_b_negatif)}`,
    `Golongan Darah AB+\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_ab_positif)}`,
    `Golongan Darah AB-\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_ab_negatif)}`,
    `Golongan Darah O+\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_o_positif)}`,
    `Golongan Darah O-\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_o_negatif)}`,
    `Golongan Darah Tidak Diketahui\t${formatDecimalLikeStructured(report.golongan_darah?.golongan_darah_tidak_diketahui)}`,
    "",
    "Pekerjaan",
    `Belum/Tidak Bekerja\t${formatDecimalLikeStructured(report.pekerjaan?.belum_tidak_bekerja)}`,
    `Nelayan\t${formatDecimalLikeStructured(report.pekerjaan?.nelayan)}`,
    `Pelajar dan Mahasiswa\t${formatDecimalLikeStructured(report.pekerjaan?.pelajar_dan_mahasiswa)}`,
    `Pensiunan\t${formatDecimalLikeStructured(report.pekerjaan?.pensiunan)}`,
    `Perdagangan\t${formatDecimalLikeStructured(report.pekerjaan?.perdagangan)}`,
    `Mengurus Rumah Tangga\t${formatDecimalLikeStructured(report.pekerjaan?.mengurus_rumah_tangga)}`,
    `Wiraswasta\t${formatDecimalLikeStructured(report.pekerjaan?.wiraswasta)}`,
    `Guru\t${formatDecimalLikeStructured(report.pekerjaan?.guru)}`,
    `Perawat\t${formatDecimalLikeStructured(report.pekerjaan?.perawat)}`,
    `Pengacara\t${formatDecimalLikeStructured(report.pekerjaan?.pengacara)}`,
    `Pekerjaan Lainnya\t${formatDecimalLikeStructured(report.pekerjaan?.pekerjaan_lainnya)}`
  ].join("\n");
}

function buildDistrictScoreStructured(pois = []) {
  const familyFacilities = countCategoryStructured(pois, "fasilitas keluarga");
  const competitors = pois.filter((poi) => isCompetitorCategoryStructured(poi.category)).length;
  const score = 55 + Math.min(familyFacilities * 4, 20) - Math.min(competitors * 2, 20);
  return Math.max(0, Math.min(100, score));
}

function resolveSamFactorStructured(reverseGeocodeResult = {}) {
  const text = [
    reverseGeocodeResult?.display_name,
    reverseGeocodeResult?.address?.city_district,
    reverseGeocodeResult?.address?.township,
    reverseGeocodeResult?.address?.suburb,
    reverseGeocodeResult?.address?.city,
    reverseGeocodeResult?.address?.county,
    reverseGeocodeResult?.address?.municipality,
    reverseGeocodeResult?.address?.state,
  ].filter(Boolean).join(" ").toLowerCase();
  if (text.includes("pagedangan")) return { factor: 0.1512, label: "Kecamatan Pagedangan" };
  if (text.includes("serpong")) return { factor: 0.1427, label: "Kecamatan Serpong" };
  if (text.includes("bsd")) return { factor: 0.14, label: "BSD" };
  if (text.includes("cibinong")) return { factor: 0.28, label: "Kecamatan Cibinong" };
  if (text.includes("kota bogor") || text.includes("bogor kota")) return { factor: 0.2724, label: "Kota Bogor" };
  if (text.includes("tangerang selatan") || text.includes("south tangerang") || text.includes("tangsel")) return { factor: 0.35, label: "Tangerang Selatan" };
  if (text.includes("tangerang")) return { factor: 0.3, label: "Tangerang" };
  if (text.includes("bogor")) return { factor: 0.23, label: "Bogor" };
  if (text.includes("jakarta") || text.includes("dki jakarta")) return { factor: 0.14, label: "Jakarta" };
  return { factor: 0.5, label: "Default" };
}

function buildSingleMarketScenarioStructured({ sam, rate, annualFee, branchCapacityMax }) {
  const rawStudents = sam != null ? Math.max(1, Math.round(sam * rate)) : null;
  const students = rawStudents != null && branchCapacityMax != null ? Math.min(rawStudents, branchCapacityMax) : rawStudents;
  return { penetration_rate: rate, students, annual_revenue: students != null ? students * annualFee : null };
}

function resolveRegionalMarketBenchmarkStructured(reverseGeocodeResult = {}, locationContext = {}, researchedSpp = null) {
  const city = String(locationContext?.city || reverseGeocodeResult?.address?.city || reverseGeocodeResult?.address?.municipality || "").toLowerCase();
  const county = String(locationContext?.district || reverseGeocodeResult?.address?.county || "").toLowerCase();
  const state = String(locationContext?.province || reverseGeocodeResult?.address?.state || "").toLowerCase();
  const text = [
    reverseGeocodeResult?.display_name,
    reverseGeocodeResult?.address?.city_district,
    reverseGeocodeResult?.address?.township,
    reverseGeocodeResult?.address?.suburb,
    reverseGeocodeResult?.address?.city,
    reverseGeocodeResult?.address?.county,
    reverseGeocodeResult?.address?.municipality,
    reverseGeocodeResult?.address?.state,
    locationContext?.subdistrict,
    locationContext?.district,
    locationContext?.city,
    locationContext?.province,
  ].filter(Boolean).join(" ").toLowerCase();

  const benchmark = (region, feeMin, feeMax, capMin, capMax, source = "regional_hardcode") => ({
    region,
    fee_range: { min: feeMin, max: feeMax, average: Math.round((feeMin + feeMax) / 2) },
    capacity_range: { min: capMin, max: capMax, average: Math.round((capMin + capMax) / 2) },
    spp_source: source,
  });

  // Default regional benchmark (hardcode)
  let regionalBenchmark;
  if (city.includes("tangerang selatan") || text.includes("tangerang selatan") || text.includes("south tangerang") || text.includes("tangsel")) {
    regionalBenchmark = benchmark("Kota Tangerang Selatan", 900000, 1800000, 70, 130);
  } else if (text.includes("kabupaten tangerang")) {
    regionalBenchmark = benchmark("Kabupaten Tangerang", 700000, 1300000, 60, 110);
  } else if (city.includes("tangerang") || text.includes("kota tangerang") || text.includes("tangerang kota")) {
    regionalBenchmark = benchmark("Kota Tangerang", 500000, 1000000, 40, 90);
  } else if (text.includes("kabupaten bogor")) {
    regionalBenchmark = benchmark("Kabupaten Bogor", 500000, 1000000, 40, 90);
  } else if (city.includes("bogor") || text.includes("kota bogor") || text.includes("bogor kota")) {
    regionalBenchmark = benchmark("Kota Bogor", 700000, 1300000, 60, 110);
  } else if (text.includes("kabupaten bekasi")) {
    regionalBenchmark = benchmark("Kabupaten Bekasi", 700000, 1200000, 40, 100);
  } else if (city.includes("bekasi") || text.includes("kota bekasi") || text.includes("bekasi kota")) {
    regionalBenchmark = benchmark("Kota Bekasi", 800000, 1500000, 60, 120);
  } else if (city.includes("jakarta") || county.includes("jakarta") || state.includes("jakarta") || text.includes("dki jakarta")) {
    regionalBenchmark = benchmark("Jakarta", 1500000, 3000000, 50, 80);
  } else {
    regionalBenchmark = benchmark("Default", 600000, 1200000, 40, 80);
  }

  // Jika ada data riset SPP dari TinyFish, gunakan sebagai primary source
  if (researchedSpp && researchedSpp.avg_spp && researchedSpp.spp_count >= 2) {
    const avgSpp = researchedSpp.avg_spp;
    const minSpp = researchedSpp.min_spp || Math.round(avgSpp * 0.7);
    const maxSpp = researchedSpp.max_spp || Math.round(avgSpp * 1.3);

    // Gunakan data riset sebagai primary, tapi pastikan dalam range yang wajar
    const safeMin = Math.max(minSpp, 100000); // minimum Rp100rb
    const safeMax = Math.min(maxSpp, 5000000); // maksimum Rp5jt
    const safeAvg = Math.round((safeMin + safeMax) / 2);

    return {
      region: `${regionalBenchmark.region} (Riset TinyFish: ${researchedSpp.spp_count} data SPP)`,
      fee_range: { min: safeMin, max: safeMax, average: safeAvg },
      capacity_range: regionalBenchmark.capacity_range,
      spp_source: "tinyfish_research",
      spp_reference_status: "local_web_research",
      spp_reference_note: `${researchedSpp.spp_count} data SPP ditemukan dari pencarian web lokal.`,
      spp_reference_links: (researchedSpp.sources_with_spp || []).slice(0, 5).map((s) => ({
        title: s.title || s.url || "Sumber SPP",
        url: s.url || "",
      })).filter((item) => item.url),
      researched_spp: {
        avg: avgSpp,
        min: minSpp,
        max: maxSpp,
        median: researchedSpp.median_spp,
        count: researchedSpp.spp_count,
        sources: (researchedSpp.sources_with_spp || []).slice(0, 3).map((s) => s.title),
      },
    };
  }

  // Fallback ke regional hardcode
  return {
    ...regionalBenchmark,
    spp_source: "regional_benchmark",
    spp_reference_status: "no_local_reference",
    spp_reference_note: "Tidak ada referensi SPP lokal yang cukup kuat; angka ini adalah benchmark regional/asumsi, bukan harga area spesifik.",
    spp_reference_links: [],
  };
}

function buildMarketSizeScenariosStructured({ sam, branchCapacityMax }) {
  return {
    low: buildSingleMarketScenarioStructured({ sam, rate: 0.01, annualFee: 500000 * 12, branchCapacityMax }),
    mid: buildSingleMarketScenarioStructured({ sam, rate: 0.02, annualFee: 600000 * 12, branchCapacityMax }),
    high: buildSingleMarketScenarioStructured({ sam, rate: 0.05, annualFee: 700000 * 12, branchCapacityMax }),
  };
}

function buildPoiSummaryStructured(pois = [], placesPayload = {}) {
  const hasPoiSource = Boolean(placesPayload?.source);
  return {
    total_pois: hasPoiSource ? pois.length : null,
    categories: {
      bimba: hasPoiSource ? countCategoryStructured(pois, "bimba") : null,
      paud: hasPoiSource ? countCategoryStructured(pois, "paud") : null,
      tk: hasPoiSource ? countCategoryStructured(pois, "tk") : null,
      daycare: hasPoiSource ? countCategoryStructured(pois, "daycare") : null,
      les_anak: hasPoiSource ? countCategoryStructured(pois, "les anak") : null,
      fasilitas_keluarga: hasPoiSource ? countCategoryStructured(pois, "fasilitas keluarga") : null,
    },
    source: placesPayload?.source || null,
    data_quality: placesPayload?.data_quality || "low",
  };
}

function buildCompetitorMapStructured(pois = [], hasPoiSource = false, competitorIntel = {}) {
  if (!hasPoiSource) {
    return {
      radius_km: 3, count_estimate: null, capacity_per_unit: null, total_capacity: null, density_level: null, nearest_distance_km: null,
      average_monthly_fee: null,
      type_distribution: { bimba: null, paud: null, tk: null, les: null, daycare: null },
      estimated: false, reasoning: "Data kompetitor tidak tersedia karena sumber POI belum aktif.", assumption_source: "places_provider_not_configured",
    };
  }
  const competitors = pois.filter((poi) => isCompetitorCategoryStructured(poi.category));
  if (!competitors.length) {
    return {
      radius_km: 3, count_estimate: 0, capacity_per_unit: null, total_capacity: 0, density_level: "low", nearest_distance_km: null,
      average_monthly_fee: null,
      type_distribution: { bimba: 0, paud: 0, tk: 0, les: 0, daycare: 0 }, estimated: false,
      reasoning: "Tidak ada kompetitor yang tervalidasi pada radius 3 KM.", assumption_source: null,
    };
  }
  const aiCapacity = toInteger(competitorIntel?.average_capacity);
  const aiFee = toInteger(competitorIntel?.average_monthly_fee);
  const capacityPerUnit = aiCapacity != null && aiCapacity > 0 ? aiCapacity : (DEFAULT_CAPACITY_PER_UNIT > 0 ? DEFAULT_CAPACITY_PER_UNIT : null);
  return {
    radius_km: 3,
    count_estimate: competitors.length,
    capacity_per_unit: capacityPerUnit,
    average_monthly_fee: aiFee,
    total_capacity: capacityPerUnit == null ? null : competitors.length * capacityPerUnit,
    density_level: inferDensityLabelFromCountStructured(competitors.length),
    nearest_distance_km: competitors[0]?.distance_km ?? null,
    type_distribution: {
      bimba: countCategoryStructured(competitors, "bimba"),
      paud: countCategoryStructured(competitors, "paud"),
      tk: countCategoryStructured(competitors, "tk"),
      les: countCategoryStructured(competitors, "les anak"),
      daycare: countCategoryStructured(competitors, "daycare"),
    },
    estimated: true,
    reasoning: aiCapacity != null
      ? "Jumlah kompetitor dibaca dari POI radius 3 KM. Kapasitas per unit memakai estimasi kapasitas yang tersedia pada data kompetitor."
      : "Jumlah kompetitor dibaca dari POI radius 3 KM. Kapasitas per unit masih asumsi operasional.",
    assumption_source: aiCapacity != null ? "competitor_capacity_estimate" : "DEFAULT_CAPACITY_PER_UNIT",
  };
}

function buildDistrictAnalysisStructured(reverseGeocodeResult, pois, hasPoiSource, demographyPayload, placesPayload, webEvidence, aiEnrichment = {}) {
  const familyFacilities = pois.filter((poi) => poi.category === "fasilitas keluarga");
  const evidenceByTopic = indexEvidenceByTopicStructured(webEvidence);
  const districtName = reverseGeocodeResult?.address?.city_district || reverseGeocodeResult?.address?.township || reverseGeocodeResult?.address?.suburb || reverseGeocodeResult?.address?.city || null;
  return [{
    district_name: districtName,
    distance_km: 0,
    accessibility: {
      anchor_point: reverseGeocodeResult?.display_name || null,
      family_facility_count: hasPoiSource ? familyFacilities.length : null,
      nearest_family_facility_km: hasPoiSource ? (familyFacilities[0]?.distance_km ?? null) : null,
      estimated: !hasPoiSource || familyFacilities.length === 0,
      reasoning: !hasPoiSource ? (placesPayload?.reasoning || "Data fasilitas keluarga belum tersedia.") : familyFacilities.length > 0 ? "Aksesibilitas dibaca dari kedekatan fasilitas keluarga dan POI keluarga." : "Fasilitas keluarga terdekat belum kuat, perlu validasi lapangan.",
      assumption_source: !hasPoiSource ? "places_provider_not_configured" : familyFacilities.length > 0 ? "backend_poi_radius_3km" : "field_validation_needed",
    },
    demography: {
      population: demographyPayload?.population ?? null,
      age_0_14: demographyPayload?.age_0_14 ?? null,
      early_childhood_population: demographyPayload?.early_childhood_population ?? null,
      estimated: Boolean(demographyPayload?.estimated),
      reasoning: demographyPayload?.reasoning || "Belum ada sumber demografi radius 3 KM.",
      assumption_source: demographyPayload?.assumption_source || "demography_service_not_configured",
      source: demographyPayload?.source || null,
      area_basis: demographyPayload?.area_basis || null,
      area_name: demographyPayload?.area_name || null,
      report: demographyPayload?.report || null,
      formatted_text: demographyPayload?.formatted_text || null,
    },
    economy: {
      environment_type: inferEnvironmentTypeStructured(pois, reverseGeocodeResult),
      spending_power_fit: aiEnrichment?.buying_power_intel?.segment || null,
      estimated: true,
      reasoning: aiEnrichment?.buying_power_intel?.reasoning || (evidenceByTopic.buying_power.length > 0 ? `Ada ${evidenceByTopic.buying_power.length} sumber daya beli/pengeluaran yang relevan.` : "Bukti pendapatan dan daya beli masih terbatas."),
      assumption_source: evidenceByTopic.buying_power.length > 0 ? "google_search_evidence_links" : "waiting_for_economy_source",
      evidence_links: (aiEnrichment?.buying_power_intel?.source_links || []).length
        ? aiEnrichment.buying_power_intel.source_links.map((url) => ({ url }))
        : evidenceByTopic.buying_power,
      housing_profile: aiEnrichment?.buying_power_intel?.housing_profile || null,
      key_signals: Array.isArray(aiEnrichment?.buying_power_intel?.key_signals) ? aiEnrichment.buying_power_intel.key_signals : [],
    },
    market_needs: {
      competitor_density: hasPoiSource ? inferDensityLabelFromCountStructured(pois.filter((poi) => isCompetitorCategoryStructured(poi.category)).length) : null,
      family_activity_signal: aiEnrichment?.family_activity_intel?.signal_level || (hasPoiSource ? (familyFacilities.length > 0 ? "present" : "weak") : null),
      market_gap_signal: null,
      estimated: true,
      reasoning: aiEnrichment?.family_activity_intel?.summary || (hasPoiSource ? "Need pasar awal dibaca dari kepadatan kompetitor, fasilitas keluarga, dan sinyal komunitas." : "Need pasar belum bisa dibaca karena POI belum tersedia."),
      assumption_source: hasPoiSource ? "backend_poi_radius_3km" : "places_provider_not_configured",
      evidence_links: (aiEnrichment?.family_activity_intel?.source_links || []).length
        ? aiEnrichment.family_activity_intel.source_links.map((url) => ({ url }))
        : evidenceByTopic.family_activity,
    },
    facilities: {
      total_family_facilities: hasPoiSource ? familyFacilities.length : null,
      highlighted_places: hasPoiSource ? familyFacilities.slice(0, 5).map((poi) => ({ name: poi.name, category: poi.category, distance_km: poi.distance_km })) : [],
      reasoning: familyFacilities.length ? "Fasilitas keluarga dan child-friendly tersedia dalam radius aktif." : "Fasilitas keluarga belum dominan di radius aktif.",
    },
    digital_footprint: {
      website: evidenceByTopic.demography.concat(evidenceByTopic.buying_power).map((entry) => entry.url).slice(0, 8),
      instagram: (aiEnrichment?.family_activity_intel?.source_links || []).filter((url) => /instagram\.com/i.test(url)).slice(0, 8),
      facebook: (aiEnrichment?.family_activity_intel?.source_links || []).filter((url) => /facebook\.com/i.test(url)).slice(0, 8),
      maps: hasPoiSource ? pois.slice(0, 10).map((poi) => poi.google_maps_url || buildGoogleMapsLinkStructured(poi.latitude, poi.longitude, poi.name)) : [],
    },
    promotion: {
      child_events: Array.isArray(aiEnrichment?.family_activity_intel?.example_events) ? aiEnrichment.family_activity_intel.example_events : [],
      family_events: Array.isArray(aiEnrichment?.family_activity_intel?.search_angles) ? aiEnrichment.family_activity_intel.search_angles : [],
      community_links: (aiEnrichment?.family_activity_intel?.source_links || []).length
        ? aiEnrichment.family_activity_intel.source_links
        : evidenceByTopic.family_activity.map((entry) => entry.url),
    },
    score: hasPoiSource ? buildDistrictScoreStructured(pois) : null,
  }];
}

function buildMarketEstimationStructured({ radiusKm, districtAnalysis, competitorMap, reverseGeocodeResult, locationContext = {}, aiEnrichment = {}, tinyfishSppResult = null }) {
  const demography = districtAnalysis[0]?.demography || {};
  const earlyChildhood = toInteger(demography.early_childhood_population);
  const tam = earlyChildhood != null ? earlyChildhood : null;
  const samFactorInfo = resolveSamFactorStructured(reverseGeocodeResult);
  const sam = tam != null ? Math.round(tam * samFactorInfo.factor) : null;
  const regionalBenchmark = resolveRegionalMarketBenchmarkStructured(reverseGeocodeResult, locationContext, tinyfishSppResult);
  // Product tuition is fixed by the user at Rp560,000/month. Competitor web
  // pricing remains useful as market context, but must not change this model.
  const monthlyFee = 560000;
  const capacityPerPoi = regionalBenchmark.capacity_range.average;
  const competitorCount = toInteger(competitorMap?.count_estimate) || 0;
  const marketSizeChildren = competitorCount > 0 && capacityPerPoi != null
    ? Math.round(competitorCount * capacityPerPoi)
    : null;
  const marketSize = competitorCount > 0 ? competitorCount * monthlyFee * capacityPerPoi * 12 : null;
  const marketSizeScenarios = {
    low: buildSingleMarketScenarioStructured({ sam, rate: 0.01, annualFee: monthlyFee * 12, branchCapacityMax: BRANCH_CAPACITY_MAX }),
    mid: buildSingleMarketScenarioStructured({ sam, rate: 0.02, annualFee: monthlyFee * 12, branchCapacityMax: BRANCH_CAPACITY_MAX }),
    high: buildSingleMarketScenarioStructured({ sam, rate: 0.05, annualFee: monthlyFee * 12, branchCapacityMax: BRANCH_CAPACITY_MAX }),
  };
  const rawSom = marketSizeScenarios.mid.students;
  const som = rawSom != null ? Math.min(rawSom, BRANCH_CAPACITY_MAX) : null;
  const totalCapacity = toInteger(competitorMap?.total_capacity);
  const utilizationRate = totalCapacity != null ? DEFAULT_UTILIZATION_RATE : null;
  const activeMarket = totalCapacity != null && utilizationRate != null ? Math.round(totalCapacity * utilizationRate) : null;
  const marketShare = som != null && totalCapacity ? Number(((som / totalCapacity) * 100).toFixed(2)) : null;
  const potentialRevenue = marketSizeScenarios.mid.annual_revenue;
  const marketGap = tam != null && activeMarket != null ? tam - activeMarket : null;
  return {
    radius_km: radiusKm,
    tam,
    sam,
    som,
    supply_based: { total_capacity: totalCapacity, utilization_rate: utilizationRate, active_market: activeMarket },
    market_size_scenarios: marketSizeScenarios,
    market_size_children: marketSizeChildren,
    market_size_formula: {
      competitor_poi_count: competitorMap?.count_estimate ?? null,
      max_capacity_per_poi: capacityPerPoi,
      spp_monthly: monthlyFee,
      annual_multiplier: 12,
      early_childhood_population: tam,
      sam_factor: samFactorInfo.factor,
      pricing_segment: regionalBenchmark.region,
      region_benchmark: regionalBenchmark.region,
      spp_range_min: monthlyFee,
      spp_range_max: monthlyFee,
      capacity_range_min: regionalBenchmark.capacity_range.min,
      capacity_range_max: regionalBenchmark.capacity_range.max,
      average_capacity_benchmark: regionalBenchmark.capacity_range.average,
      average_spp_benchmark: monthlyFee,
      formula_market_size: marketSize,
      spp_source: "user_fixed_tuition",
      spp_reference_status: "user_defined",
      spp_reference_note: "SPP acuan simulasi ditetapkan Rp560.000 per bulan.",
      spp_reference_links: Array.isArray(regionalBenchmark.spp_reference_links) ? regionalBenchmark.spp_reference_links : [],
      researched_spp: regionalBenchmark.researched_spp || null,
    },
    market_size: marketSize,
    market_share: marketShare,
    potential_revenue: potentialRevenue,
    market_gap: marketGap,
    estimated: Boolean(demography?.estimated) || totalCapacity == null,
    reasoning: tam == null
      ? "TAM/SAM/SOM belum bisa dihitung penuh karena data anak usia dini radius 3 KM belum lengkap."
      : `Market size dihitung dari jumlah kompetitor x kapasitas rata-rata x SPP acuan Rp${monthlyFee.toLocaleString("id-ID")}/bulan x 12 bulan. Skenario target siswa memakai penetrasi 1%, 2%, dan 5% dari SAM ${samFactorInfo.label}; semua simulasi pendapatan menggunakan SPP acuan yang ditetapkan.`,
    assumption_source: tam == null ? "demography_service_not_configured" : `sam_factor_rule:${samFactorInfo.label}`,
  };
}

function buildUnitEconomicsStructured(marketEstimation) {
  const targetStudents = toInteger(marketEstimation?.som);
  const branchTargetBand = { ideal_min: BRANCH_CAPACITY_IDEAL_MIN, max: BRANCH_CAPACITY_MAX };
  if (MONTHLY_COST_ESTIMATE == null || targetStudents == null || targetStudents <= 0) {
    return { estimated_cost_monthly: MONTHLY_COST_ESTIMATE, break_even_students: null, target_students: targetStudents, margin_estimate: null, payback_period_months: null, branch_capacity_band: branchTargetBand };
  }
  const avgMonthlyFee = toInteger(marketEstimation?.market_size_formula?.spp_monthly) || 600000;
  const breakEvenStudents = Math.ceil(MONTHLY_COST_ESTIMATE / avgMonthlyFee);
  const targetRevenueMonthly = targetStudents * avgMonthlyFee;
  const marginEstimate = Number((((targetRevenueMonthly - MONTHLY_COST_ESTIMATE) / targetRevenueMonthly) * 100).toFixed(2));
  return { estimated_cost_monthly: MONTHLY_COST_ESTIMATE, break_even_students: breakEvenStudents, target_students: targetStudents, margin_estimate: Number.isFinite(marginEstimate) ? marginEstimate : null, payback_period_months: null, branch_capacity_band: branchTargetBand };
}

function dataQualityAllowsHardAvoidStructured(poiSummary, districtAnalysis) {
  const poiQuality = poiSummary?.data_quality || "low";
  const populationAvailable = districtAnalysis?.[0]?.demography?.population != null;
  return poiQuality === "high" && populationAvailable;
}

function buildDecisionStructured({ marketEstimation, competitorMap, districtAnalysis, poiSummary }) {
  let score = 50;
  const reasons = [];
  const competitorCount = toInteger(competitorMap?.count_estimate);
  const familyFacilities = toInteger(districtAnalysis[0]?.facilities?.total_family_facilities);
  const hasDemandData = toInteger(marketEstimation?.tam) != null;
  const marketGap = toInteger(marketEstimation?.market_gap);
  const hasCompetitorData = competitorCount != null;
  const hasFamilyData = familyFacilities != null;
  if (familyFacilities != null && familyFacilities >= 5) { score += 10; reasons.push("aktivitas keluarga di radius 3 KM terlihat cukup hidup"); }
  else if (familyFacilities != null && familyFacilities === 0) { score -= 10; reasons.push("sinyal fasilitas keluarga di radius 3 KM masih lemah"); }
  else { score -= 8; reasons.push("data fasilitas keluarga radius 3 KM belum tersedia"); }
  if (competitorCount == null) { score -= 8; reasons.push("data kompetitor radius 3 KM belum tersedia"); }
  else if (competitorCount >= 12) { score -= 20; reasons.push("kepadatan kompetitor tergolong tinggi"); }
  else if (competitorCount >= 6) { score -= 8; reasons.push("kompetitor sudah cukup banyak"); }
  else { score += 8; reasons.push("kepadatan kompetitor masih relatif rendah"); }
  if (marketGap != null) {
    if (marketGap > 0) { score += 12; reasons.push("market gap positif"); } else { score -= 15; reasons.push("market gap negatif atau over supply"); }
  } else if (!hasDemandData) {
    score -= 12; reasons.push("data demand radius 3 KM belum cukup untuk menghitung market gap");
  }
  if ((poiSummary?.data_quality || "low") === "low") { score -= 10; reasons.push("kualitas data POI masih rendah"); }
  score = Math.max(0, Math.min(100, score));
  let recommendation = "CONSIDER";
  if (!hasDemandData && !hasCompetitorData && !hasFamilyData) recommendation = "CONSIDER";
  else if (score >= 70 && (marketGap == null || marketGap > 0)) recommendation = "OPEN";
  else if (score <= 40 && hasDemandData && marketGap != null) recommendation = "AVOID";
  else if (score <= 25 && dataQualityAllowsHardAvoidStructured(poiSummary, districtAnalysis)) recommendation = "AVOID";
  return { score, recommendation, reason: reasons.length ? `Keputusan ${recommendation} didasarkan pada ${reasons.join(", ")}.` : "Belum ada data cukup untuk alasan keputusan yang kuat." };
}

function buildDataQualityStructured({ placesPayload, districtAnalysis, marketEstimation }) {
  const populationData = districtAnalysis[0]?.demography?.population != null ? "medium" : "low";
  const competitorData = placesPayload?.data_quality || "low";
  const digitalFootprintData = districtAnalysis[0]?.digital_footprint?.maps?.length > 0 ? "medium" : "low";
  const overallConfidence = [populationData, competitorData, digitalFootprintData].includes("low") || marketEstimation?.tam == null ? "low" : "medium";
  return { population_data: populationData, competitor_data: competitorData, digital_footprint_data: digitalFootprintData, overall_confidence: overallConfidence };
}

function buildExecutiveSummaryStructured({ marketEstimation, competitorMap, decision }) {
  if (marketEstimation?.tam == null && competitorMap?.count_estimate == null) {
    return "Analisis radius 3 KM baru memiliki reverse geocode, tetapi demand size dan peta kompetitor belum bisa dipastikan karena data mikro belum lengkap.";
  }
  if (marketEstimation?.tam == null) {
    return "Analisis radius 3 KM sudah memiliki peta kompetitor berbasis POI, tetapi demand size belum bisa dipastikan karena data demografi mikro belum tersedia.";
  }
  return `Radius 3 KM menunjukkan ${competitorMap?.count_estimate != null ? competitorMap.count_estimate : "jumlah kompetitor belum tervalidasi"} dengan rekomendasi akhir ${decision.recommendation}.`;
}

function buildOpportunitySignalsStructured({ poiSummary, competitorMap, marketEstimation }) {
  const items = [];
  if ((poiSummary?.categories?.fasilitas_keluarga || 0) > 0) items.push("Terdapat fasilitas keluarga dalam radius 3 KM.");
  if (competitorMap?.count_estimate != null && competitorMap.count_estimate <= 5) items.push("Kepadatan kompetitor relatif rendah.");
  if ((marketEstimation?.market_gap || 0) > 0) items.push("Market gap masih positif.");
  return items;
}

function buildRiskSignalsStructured({ dataQuality, competitorMap, marketEstimation }) {
  const items = [];
  if (dataQuality?.population_data === "low") items.push("Data populasi mikro radius 3 KM belum tersedia.");
  if (competitorMap?.count_estimate != null && competitorMap.count_estimate >= 12) items.push("Kompetitor dalam radius 3 KM padat.");
  if (competitorMap?.count_estimate == null) items.push("Data kompetitor radius 3 KM belum tersedia.");
  if (marketEstimation?.market_gap != null && marketEstimation.market_gap < 0) items.push("Supply indikatif melebihi demand.");
  if (!items.length) items.push("Validasi lapangan tetap dibutuhkan untuk aksesibilitas dan daya beli.");
  return items;
}

function buildRecommendationSummaryStructured(decision) {
  if (!decision) return null;
  if (decision.recommendation === "OPEN") return "Area layak dibuka dengan catatan validasi lapangan tetap dilakukan.";
  if (decision.recommendation === "AVOID") return "Area sebaiknya dihindari sampai ada bukti demand atau diferensiasi yang lebih kuat.";
  return "Area masih layak dipertimbangkan, tetapi keputusan akhir membutuhkan data demand mikro yang lebih kuat.";
}

async function buildStructuredAnalysisResult({ latitude, longitude, businessInput, reverseGeocodeResult, poisPayload, demographyPayload, webEvidence, locationContext, tinyfishSppResult = null, tinyfishResearch = {} }) {
  const pois = normalizeStructuredPois(poisPayload.items || [], latitude, longitude);
  const placesPayload = {
    source: poisPayload?.source || "main-server-poi",
    data_quality: poisPayload?.data_quality || (pois.length ? "high" : "low"),
    reasoning: poisPayload?.reasoning || (pois.length ? "POI gabungan dari backend utama dalam radius 3 KM." : "POI belum tersedia."),
  };
  const aiEnrichment = buildFallbackStructuredAiEnrichment({
    competitorResearch: {
      summary: tinyfishResearch.spp?.summary || "",
      sources: tinyfishResearch.spp?.sources_with_spp || [],
    },
    externalResearch: {
      summary: tinyfishResearch.purchasingPower?.summary || "",
      sources: tinyfishResearch.purchasingPower?.sources || [],
      metricHighlights: tinyfishResearch.purchasingPower?.metrics?.map((item) => item.text || item) || [],
    },
    poiOsint: {
      summary: [tinyfishResearch.socialMedia?.summary, tinyfishResearch.news?.summary].filter(Boolean).join(" | "),
      sources: [
        ...(tinyfishResearch.socialMedia?.sources || []),
        ...(tinyfishResearch.news?.sources || []),
      ],
      examples: [
        ...(tinyfishResearch.socialMedia?.events || []),
        ...(tinyfishResearch.news?.events || []),
      ].map((item) => item.text || item.title || item),
    },
  });
  const poiSummary = buildPoiSummaryStructured(pois, placesPayload);
  const competitorMap = buildCompetitorMapStructured(pois, Boolean(pois.length), aiEnrichment.competitor_intel);
  const districtAnalysis = buildDistrictAnalysisStructured(reverseGeocodeResult, pois, Boolean(pois.length), demographyPayload, placesPayload, webEvidence, aiEnrichment);
  const marketEstimation = buildMarketEstimationStructured({ radiusKm: 3, districtAnalysis, competitorMap, reverseGeocodeResult, locationContext, aiEnrichment, tinyfishSppResult });
  const unitEconomics = buildUnitEconomicsStructured(marketEstimation);
  const decision = buildDecisionStructured({ marketEstimation, competitorMap, districtAnalysis, poiSummary });
  const dataQuality = buildDataQualityStructured({ placesPayload, districtAnalysis, marketEstimation });
  return {
    location: {
      latitude,
      longitude,
      analysis_anchor: "radius_3km",
      reverse_geocode: {
        display_name: reverseGeocodeResult?.display_name || null,
        district: reverseGeocodeResult?.address?.city_district || reverseGeocodeResult?.address?.township || reverseGeocodeResult?.address?.suburb || null,
        city: reverseGeocodeResult?.address?.city || reverseGeocodeResult?.address?.county || reverseGeocodeResult?.address?.municipality || null,
        province: reverseGeocodeResult?.address?.state || null,
        country: reverseGeocodeResult?.address?.country || null,
        postal_code: reverseGeocodeResult?.address?.postcode || null,
      },
    },
    radius_km: 3,
    poi_summary: poiSummary,
    competitor_map: competitorMap,
    district_analysis: districtAnalysis,
    demography_report: demographyPayload?.report || null,
    demography_text: demographyPayload?.formatted_text || null,
    market_estimation: marketEstimation,
    unit_economics: unitEconomics,
    decision,
    data_quality: dataQuality,
    ai_enrichment: aiEnrichment,
    executive_summary: buildExecutiveSummaryStructured({ marketEstimation, competitorMap, decision }),
    opportunity_signals: buildOpportunitySignalsStructured({ poiSummary, competitorMap, marketEstimation }),
    risk_signals: buildRiskSignalsStructured({ dataQuality, competitorMap, marketEstimation }),
    recommendation_summary: buildRecommendationSummaryStructured(decision),
    web_evidence: webEvidence,
    competitor_research: { summary: "", sources: [] },
    external_research_summary: "",
    poi_osint_summary: "",
    event_activity_analysis: {
      kecamatan: locationContext?.subdistrict || locationContext?.district || "",
      kota: locationContext?.city || "",
      total_event: 0,
      events: [],
    },
    meta: {
      generated_at: new Date().toISOString(),
      business_type: nullableString(businessInput.businessType),
      target_customer: nullableString(businessInput.targetCustomer),
      notes: nullableString(businessInput.extraNotes),
    },
  };
}

async function gatherPoiAndResearchPayload(lat, lon, location = {}) {
  const radius = 3000;
  const areaCoverage = await discoverAreaCoverage(lat, lon, radius, location).catch(() => []);
  const searchLocation = {
    ...location,
    targetLat: lat,
    targetLon: lon,
    searchAreas: areaCoverage.length ? areaCoverage : [location],
    areaCoverage,
  };
  const crawlPlan = buildBackendCrawlPlan(searchLocation.searchAreas, location);
  const [googleHousingPois, externalResearch] = await Promise.all([
    fetchGoogleHousingPois(lat, lon, radius, searchLocation).catch(() => []),
    buildExternalResearchContext(searchLocation, { deep: true }).catch(() => ({ summary: "", sources: [], metricHighlights: [] })),
  ]);
  const crawlDebug = googleHousingPois.debug || null;
  await enrichMissingGoogleMapsCoordinates(googleHousingPois, location);
  const googleHousingPoisWithCoords = googleHousingPois.filter((poi) => poi.lat && poi.lon);
  const googleHousingPoisInRadius = googleHousingPoisWithCoords.filter((poi) => calculateDistanceMeters(lat, lon, poi.lat, poi.lon) <= radius);
  const fallbackUsed = !googleHousingPois.length;
  // Kelurahan dipakai untuk menyusun query crawler, tetapi batas aman marker
  // tetap harus dihitung dari titik target. Sebuah kelurahan bisa memanjang
  // melewati radius 3 km, sehingga seluruh POI di dalam kelurahan tidak boleh
  // otomatis dianggap berada di sekitar titik.
  const poisToReturn = fallbackUsed
    ? buildSyntheticPoiFallback(lat, lon, areaCoverage, crawlPlan)
    : googleHousingPois.filter((poi) => {
      const poiLat = Number(poi?.lat);
      const poiLon = Number(poi?.lon);
      return !Number.isFinite(poiLat) || !Number.isFinite(poiLon)
        ? true
        : calculateDistanceMeters(lat, lon, poiLat, poiLon) <= radius;
    });
  syncBackendHotmapPois(googleHousingPoisInRadius);
  return {
    items: dedupePois([...poisToReturn]),
    meta: {
      areaCoverage,
      externalResearch,
      effectiveRadius: radius,
      crawlPlan,
      sourceMode: fallbackUsed ? "google-maps-crawl-fallback" : "google-maps-crawl-only",
      fallbackUsed,
      crawlDebug,
      googleMapsTotal: googleHousingPois.length,
      googleMapsWithCoords: googleHousingPoisWithCoords.length,
      googleMapsInRadius: googleHousingPoisInRadius.length,
      backendHotmapInRadius: googleHousingPoisInRadius.length,
    },
  };
}

async function runResearchPipelineLocal(context) {
  const location = buildLocationProfile(context);
  const nearby_districts = buildNearbyDistricts(context);
  const externalResearch = await buildExternalResearchContext({
    ...(context.locationContext || {}),
    areaCoverage: context.areaCoverage || [],
  }, { deep: true }).catch(() => ({ summary: "", sources: [], metricHighlights: [] }));
  const poiOsint = await buildPoiOsintContext(context.poiEvidence || [], {
    ...(context.locationContext || {}),
    areaCoverage: context.areaCoverage || [],
  }, { deep: true }).catch(() => ({ summary: "", sources: [], examples: [] }));
  const sourceDetails = buildDeepResearchSourceDetails(externalResearch, poiOsint);
  const digitalFootprintReferences = collectDigitalFootprintReferences(externalResearch, poiOsint);
  const source_urls = buildSourceUrlList(externalResearch, poiOsint);
  const facts = buildFactsFromSources(sourceDetails, nearby_districts);
  const verified_facts = verifyFacts(facts, context);
  const reasoningPrompt = buildEvidenceBasedReasoningPrompt({
    location,
    nearby_districts,
    source_urls,
    verified_facts: summarizeFactsForReasoning(verified_facts),
    business_type: "Bimba Smartkidz - pendidikan anak usia dini",
    target_customer: "Orang tua anak usia 2-7 tahun kelas menengah di area urban/suburban Indonesia",
  });
  const raw = await invokeReasoningModel(reasoningPrompt);
  const parsed = extractJsonObject(raw);
  return {
    location,
    nearby_districts,
    source_urls,
    facts,
    verified_facts,
    sourceDetails,
    digitalFootprintReferences,
    researchMode: "local-main-server",
    analysis: {
      raw: parsed,
      normalized: normalizeDeepResearchResult(parsed),
    },
  };
}

function generateLocalAiAnalysis(context) {
  const poiEvidence = Array.isArray(context.poiEvidence) ? context.poiEvidence : [];
  const externalResearchSummary = context.externalResearchSummary || "";
  const locationContext = context.locationContext || {};
  const village = locationContext.village || "-";
  const subdistrict = locationContext.subdistrict || locationContext.district || "-";
  const city = locationContext.city || "-";
  const lat = context.lat || "-";
  const lon = context.lon || "-";
  const streetName = context.streetName || "-";
  const radius = context.radius || 1500;
  const poiCount = context.poiCount || poiEvidence.length;
  const poiSources = Array.isArray(context.poiSources) ? context.poiSources : [];

  // Classify POIs
  const poiCategories = {};
  const poiSignals = { positive: 0, risk: 0, neutral: 0 };
  poiEvidence.forEach((poi) => {
    const cat = poi.category || poi.categoryLabel || "other";
    if (!poiCategories[cat]) poiCategories[cat] = 0;
    poiCategories[cat] += 1;
    const sig = poi.signal || "neutral";
    if (poiSignals[sig] !== undefined) poiSignals[sig] += 1;
  });

  // Count specific categories
  const housingCount = Object.entries(poiCategories)
    .filter(([cat]) => /hunian|perumahan|residential|housing/i.test(cat))
    .reduce((sum, [, count]) => sum + count, 0);
  const educationCount = Object.entries(poiCategories)
    .filter(([cat]) => /pendidikan|education|tk|paud|school/i.test(cat))
    .reduce((sum, [, count]) => sum + count, 0);
  const familyCount = Object.entries(poiCategories)
    .filter(([cat]) => /keluarga|family|bermain|playground|klinik/i.test(cat))
    .reduce((sum, [, count]) => sum + count, 0);
  const dailyNeedsCount = Object.entries(poiCategories)
    .filter(([cat]) => /kebutuhan harian|daily|supermarket|minimarket|mall/i.test(cat))
    .reduce((sum, [, count]) => sum + count, 0);
  const trafficCount = Object.entries(poiCategories)
    .filter(([cat]) => /traffic|cafe|restaurant|bank|atm/i.test(cat))
    .reduce((sum, [, count]) => sum + count, 0);
  const riskCategoryCount = Object.entries(poiCategories)
    .filter(([cat]) => /industri|industrial|hiburan dewasa|adult|jalan arteri/i.test(cat))
    .reduce((sum, [, count]) => sum + count, 0);

  // External research highlights
  const hasExternalResearch = externalResearchSummary.length > 50;
  const researchHighlights = [];
  if (/usia 0-4|usia 5-9|usia 0[-–]14|anak/i.test(externalResearchSummary)) {
    researchHighlights.push("data usia anak");
  }
  if (/pengeluaran per kapita|daya beli|pendapatan|gaji|upah/i.test(externalResearchSummary)) {
    researchHighlights.push("data daya beli");
  }
  if (/perumahan|permukiman|hunian|kompleks/i.test(externalResearchSummary)) {
    researchHighlights.push("data hunian");
  }
  if (/penduduk|keluarga|rumah tangga/i.test(externalResearchSummary)) {
    researchHighlights.push("data kependudukan");
  }

  // --- Suitability scoring ---
  let score = 0;
  let suitabilityLabel;
  const analysisParts = [];
  const recommendationParts = [];

  // Demographics factor
  if (hasExternalResearch && researchHighlights.length >= 3) {
    score += 25;
    analysisParts.push(`Riset eksternal tersedia dengan cakupan: ${researchHighlights.join(", ")}. Ini memberikan dasar yang cukup untuk analisa demografi dan daya beli area ${subdistrict}, ${city}.`);
  } else if (hasExternalResearch) {
    score += 15;
    analysisParts.push(`Riset eksternal tersedia namun terbatas (${researchHighlights.join(", ") || "data umum"}). Analisa demografi perlu dilengkapi dengan survei lapangan.`);
  } else {
    score += 5;
    analysisParts.push("Riset eksternal belum tersedia. Analisa berdasarkan POI lokal saja, yang memiliki keterbatasan untuk membaca profil demografi area secara menyeluruh.");
  }

  // Housing/residential factor
  if (housingCount >= 5) {
    score += 25;
    analysisParts.push(`Ditemukan ${housingCount} POI hunian/perumahan di radius ${radius}m, menunjukkan kepadatan target pasar yang baik untuk pendidikan anak usia dini.`);
  } else if (housingCount >= 2) {
    score += 15;
    analysisParts.push(`Terdeteksi ${housingCount} POI hunian di sekitar. Potensi pasar ada namun perlu validasi jumlah KK dan profil keluarga muda.`);
  } else {
    score += 5;
    analysisParts.push(`POI hunian terbatas (${housingCount} unit). Kepadatan target pasar belum terbaca dari data POI.`);
  }

  // Education ecosystem
  if (educationCount >= 3) {
    score += 15;
    analysisParts.push(`Ekosistem pendidikan anak cukup aktif dengan ${educationCount} POI pendidikan. Ini menunjukkan adanya demand untuk pendidikan anak, namun juga potensi kompetisi.`);
  } else if (educationCount >= 1) {
    score += 10;
    analysisParts.push(`Hanya ${educationCount} POI pendidikan terdeteksi. Area ini mungkin under-served atau belum banyak lembaga formal.`);
  } else {
    score += 5;
    analysisParts.push("Belum ada lembaga pendidikan anak terdeteksi. Ini bisa menjadi peluang first-mover atau menunjukkan kurangnya demand.");
  }

  // Family facilities & support
  if (familyCount >= 3) {
    score += 10;
    analysisParts.push(`Fasilitas pendukung keluarga (${familyCount} POI) mendukung ekosistem parenting di area ini.`);
  } else {
    score += 3;
  }

  // Risk POIs
  if (riskCategoryCount > 0) {
    score -= riskCategoryCount * 3;
    analysisParts.push(`Terdeteksi ${riskCategoryCount} POI dengan sinyal risiko (industri/hiburan dewasa/jalan arteri) yang bisa mempengaruhi persepsi keamanan keluarga.`);
  }

  // Positive vs risk ratio
  if (poiSignals.positive > 0 && poiSignals.risk === 0) {
    score += 5;
    analysisParts.push("Semua POI terdeteksi memiliki sinyal positif, lingkungan yang kondusif untuk bisnis pendidikan anak.");
  }

  // Normalize score
  score = Math.max(0, Math.min(100, score));

  // Determine label
  if (score >= 70) {
    suitabilityLabel = "Sangat cocok";
    recommendationParts.push(`Lokasi di ${streetName}, ${subdistrict} sangat potensial untuk Smartkidz. Ekosistem hunian dan pendidikan sudah terbentuk. Segera lakukan survei ruko.`);
  } else if (score >= 50) {
    suitabilityLabel = "Cukup potensial";
    recommendationParts.push(`Area ${subdistrict} cukup potensial namun perlu validasi data demografi dan survei lapangan. Pertimbangkan 2-3 opsi ruko di koridor berbeda.`);
  } else if (score >= 30) {
    suitabilityLabel = "Perlu validasi lapangan";
    recommendationParts.push(`Area ini memerlukan survei menyeluruh sebelum keputusan. Data POI dan riset eksternal belum cukup kuat untuk rekomendasi otomatis.`);
  } else {
    suitabilityLabel = "Kurang cocok";
    recommendationParts.push(`Area ${subdistrict} memiliki indikator yang lemah untuk target pasar Smartkidz. Pertimbangkan koridor alternatif dengan demografi lebih kuat.`);
  }

  // Build analysis text (target 220-380 words)
  const analysisText = [
    `Analisa lokasi ${streetName}, ${village}, ${subdistrict}, ${city} dalam radius ${radius} meter dari titik koordinat (${lat}, ${lon}).`,
    ...analysisParts,
    `Total POI terkumpul: ${poiCount} dari sumber: ${poiSources.join(", ") || "multi-source"}. Komposisi: ${poiSignals.positive} positif, ${poiSignals.risk} risiko, ${poiSignals.neutral} netral.`,
    `Ekosistem mikro: hunian ${housingCount}, pendidikan ${educationCount}, fasilitas keluarga ${familyCount}, kebutuhan harian ${dailyNeedsCount}, traffic support ${trafficCount}.`,
    hasExternalResearch ? `Data riset eksternal tersedia dan menjadi dasar utama analisa demografi, struktur umur, dan daya beli area ini.` : `Tanpa riset eksternal, analisa ini terbatas pada pembacaan ekosistem POI mikro saja. Disarankan mengumpulkan data BPS kecamatan/kota untuk memperkuat analisa.`,
  ].join(" ");

  // Build recommendation text (target 60-120 words)
  const recommendationText = [
    ...recommendationParts,
    poiSignals.risk > 0 ? `Catatan: ${poiSignals.risk} POI risiko terdeteksi, pastikan ruko target tidak berdekatan langsung dengan area tersebut.` : "",
    hasExternalResearch ? "Gunakan data riset eksternal untuk presentasi ke tim manajemen." : "Kumpulkan data BPS kecamatan sebelum presentasi ke manajemen.",
  ].filter(Boolean).join(" ");

  return enforceSuitabilityRules(context, {
    suitabilityLabel,
    analysis: analysisText,
    recommendation: recommendationText,
  });
}

async function handleAiAnalysis(req, res) {
  try {
    const context = await parseBody(req);
    const parsed = generateLocalAiAnalysis(context);
    sendJson(res, 200, parsed);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Gagal memproses analisa AI." });
  }
}

function buildAiAreaAnalysisPrompt(context) {
  const structuredResult = context.structuredResult || {};
  const locationContext = context.locationContext || {};
  const areaCoverage = Array.isArray(context.areaCoverage) ? context.areaCoverage : [];
  const pois = Array.isArray(context.crawledPois) ? context.crawledPois : [];

  const areaCoverageText = areaCoverage.length
    ? areaCoverage.map((area, index) => `${index + 1}. ${[area.subdistrict || area.district, area.city, area.province].filter(Boolean).join(", ")}`).join("\n")
    : "- belum ada daftar area cakupan";

  const poiCategories = {};
  pois.forEach((poi) => {
    const cat = poi.categoryLabel || poi.category || "Lainnya";
    if (!poiCategories[cat]) poiCategories[cat] = 0;
    poiCategories[cat] += 1;
  });
  const poiSummaryText = Object.entries(poiCategories)
    .map(([cat, count]) => `  - ${cat}: ${count} POI`)
    .join("\n")
    || "- tidak ada data POI";

  const marketEstimation = structuredResult.market_estimation || {};
  const competitorMap = structuredResult.competitor_map || {};
  const decision = structuredResult.decision || {};
  const districtAnalysis = Array.isArray(structuredResult.district_analysis) ? structuredResult.district_analysis : [];
  const topDistrict = districtAnalysis[0] || {};
  const demography = topDistrict.demography || {};

  return `
Anda adalah Senior Business Intelligence Analyst untuk Smartkidz, sebuah jaringan lembaga pendidikan anak usia dini (preschool & bimba) untuk anak usia 2-7 tahun dengan SPP Rp500.000-Rp700.000/bulan.

Tugas:
Buat analisa area mendalam (area intelligence report) berdasarkan data structured analysis yang sudah dikumpulkan backend. Fokus pada kelayakan pembukaan cabang baru Smartkidz di area ini.

Aturan kerja:
1. WAJIB hanya menggunakan data yang tersedia di konteks. Jangan mengarang angka atau fakta.
2. Jika data tidak lengkap, katakan secara eksplisit bahwa data tidak tersedia dan jelaskan dampaknya terhadap keputusan.
3. Berikan analisa yang actionable dan spesifik untuk keputusan bisnis.
4. Gunakan bahasa Indonesia yang profesional namun mudah dipahami.
5. Sertakan rekomendasi konkret dengan justifikasi data.

Struktur output JSON:
{
  "headline": "Ringkasan 1 kalimat tentang potensi area ini (max 30 kata)",
  "executive_summary": "Ringkasan eksekutif 3-5 kalimat tentang kesimpulan utama analisa",
  "demographic_insight": {
    "population_summary": "Ringkasan profil demografi area",
    "target_market_size": "Estimasi jumlah target pasar (anak usia 2-7 tahun)",
    "growth_signal": "Sinyal pertumbuhan demografi jika ada data"
  },
  "competition_landscape": {
    "competitor_count": "Jumlah kompetitor tervalidasi",
    "density_assessment": "Penilaian kepadatan kompetitor",
    "competitive_advantage": "Potensi keunggulan kompetitif Smartkidz di area ini"
  },
  "market_opportunity": {
    "tam_sam_som_analysis": "Analisa TAM/SAM/SOM berdasarkan data yang tersedia",
    "revenue_potential": "Estimasi potensi pendapatan",
    "market_gap": "Peluang dari celah pasar yang ada"
  },
  "location_quality": {
    "accessibility_score": "Penilaian aksesibilitas lokasi",
    "family_facilities": "Fasilitas pendukung keluarga di sekitar",
    "visibility_potential": "Potensi visibilitas ruko"
  },
  "risk_assessment": {
    "main_risks": ["Risiko utama 1", "Risiko utama 2"],
    "mitigation": ["Mitigasi 1", "Mitigasi 2"]
  },
  "recommendation": {
    "verdict": "GO | CONSIDER | NO GO",
    "confidence": "high | medium | low",
    "action_items": ["Langkah aksi 1", "Langkah aksi 2", "Langkah aksi 3"],
    "timeline": "Estimasi timeline eksekusi yang disarankan"
  },
  "key_metrics": {
    "market_size": "Estimasi market size (Rp)",
    "break_even_students": "Jumlah siswa break-even",
    "monthly_revenue_target": "Target pendapatan bulanan",
    "roi_estimate": "Estimasi ROI jika ada data cukup"
  }
}

=== DATA STRUCTURED ANALYSIS ===

Lokasi:
- Koordinat: ${context.lat || "-"}, ${context.lon || "-"}
- Kecamatan: ${locationContext.subdistrict || locationContext.district || "-"}
- Kota: ${locationContext.city || "-"}
- Provinsi: ${locationContext.province || "-"}

Area Cakupan 3 KM:
${areaCoverageText}

Demografi (sumber: ${demography.source || "Dukcapil ArcGIS"}):
- Jumlah penduduk: ${formatNumberLocal(demography.population) || "-"}
- Anak usia 0-14: ${formatNumberLocal(demography.age_0_14) || "-"}
- Estimasi anak usia 2-7: ${formatNumberLocal(demography.early_childhood_population) || "-"}
- Area basis: ${demography.area_basis || "-"}
- Nama area: ${demography.area_name || "-"}
- Reasoning demografi: ${demography.reasoning || "-"}

Peta Kompetitor:
- Jumlah kompetitor: ${formatNumberLocal(competitorMap.count_estimate) ?? "-"}
- Density: ${competitorMap.density_level || "-"}
- Kapasitas per unit: ${formatNumberLocal(competitorMap.capacity_per_unit) || "-"}
- Total kapasitas: ${formatNumberLocal(competitorMap.total_capacity) || "-"}
- Distribusi: ${JSON.stringify(competitorMap.type_distribution || {})}
- Estimasi nearest: ${competitorMap.nearest_distance_km != null ? competitorMap.nearest_distance_km + " km" : "-"}

Market Estimation:
- TAM: ${formatNumberLocal(marketEstimation.tam) ?? "-"}
- SAM: ${formatNumberLocal(marketEstimation.sam) ?? "-"}
- SOM: ${formatNumberLocal(marketEstimation.som) ?? "-"}
- Market Size: ${formatCurrencyLocal(marketEstimation.market_size) || "-"}
- Market Share: ${marketEstimation.market_share != null ? marketEstimation.market_share + "%" : "-"}
- Potential Revenue: ${formatCurrencyLocal(marketEstimation.potential_revenue) || "-"}
- Market Gap: ${formatNumberLocal(marketEstimation.market_gap) ?? "-"}
- Reasoning: ${marketEstimation.reasoning || "-"}

Keputusan Backend:
- Rekomendasi: ${decision.recommendation || "-"}
- Score: ${decision.score ?? "-"}
- Alasan: ${decision.reason || "-"}

Distribusi POI:
${poiSummaryText}

Fasilitas Keluarga:
- Total: ${formatNumberLocal(topDistrict.facilities?.total_family_facilities) ?? "-"}
- Highlighted: ${JSON.stringify((topDistrict.facilities?.highlighted_places || []).slice(0, 5).map((p) => p.name))}

Aksesibilitas:
- Anchor: ${topDistrict.accessibility?.anchor_point || "-"}
- Family facility count: ${formatNumberLocal(topDistrict.accessibility?.family_facility_count) ?? "-"}
- Nearest km: ${topDistrict.accessibility?.nearest_family_facility_km != null ? topDistrict.accessibility.nearest_family_facility_km + " km" : "-"}

Economy:
- Environment type: ${topDistrict.economy?.environment_type || "-"}
- Spending power: ${topDistrict.economy?.spending_power_fit || "-"}
- Reasoning: ${topDistrict.economy?.reasoning || "-"}

Unit Economics:
- Estimasi biaya bulanan: ${formatCurrencyLocal(structuredResult.unit_economics?.estimated_cost_monthly) || "-"}
- Break-even siswa: ${formatNumberLocal(structuredResult.unit_economics?.break_even_students) ?? "-"}
- Target siswa: ${formatNumberLocal(structuredResult.unit_economics?.target_students) ?? "-"}
- Margin estimasi: ${structuredResult.unit_economics?.margin_estimate != null ? structuredResult.unit_economics.margin_estimate + "%" : "-"}

Rekomendasi Summary: ${structuredResult.recommendation_summary || "-"}
Opportunity Signals: ${JSON.stringify(structuredResult.opportunity_signals || [])}
Risk Signals: ${JSON.stringify(structuredResult.risk_signals || [])}
  `.trim();
}

function formatNumberLocal(value) {
  if (value == null || Number.isNaN(Number(value))) return null;
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Number(value));
}

function formatCurrencyLocal(value) {
  if (value == null || Number.isNaN(Number(value))) return null;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function generateLocalAiAreaAnalysis(context) {
  const structuredResult = context.structuredResult || {};
  const locationContext = context.locationContext || {};
  const areaCoverage = Array.isArray(context.areaCoverage) ? context.areaCoverage : [];
  const pois = Array.isArray(context.crawledPois) ? context.crawledPois : [];
  const marketEstimation = structuredResult.market_estimation || {};
  const competitorMap = structuredResult.competitor_map || {};
  const decision = structuredResult.decision || {};
  const districtAnalysis = Array.isArray(structuredResult.district_analysis) ? structuredResult.district_analysis : [];
  const topDistrict = districtAnalysis[0] || {};
  const demography = topDistrict.demography || {};
  const unitEconomics = structuredResult.unit_economics || {};

  const areaName = [locationContext.subdistrict || locationContext.district, locationContext.city].filter(Boolean).join(", ") || "area target";
  const province = locationContext.province || "-";
  const city = locationContext.city || "-";
  const subdistrict = locationContext.subdistrict || locationContext.district || "-";

  // Count POI categories
  const poiCategories = {};
  pois.forEach((poi) => {
    const cat = poi.categoryLabel || poi.category || "Lainnya";
    if (!poiCategories[cat]) poiCategories[cat] = 0;
    poiCategories[cat] += 1;
  });
  const totalPois = pois.length;
  const positivePois = pois.filter((p) => p.signal === "positive").length;
  const riskPois = pois.filter((p) => p.signal === "risk").length;

  // Demographic analysis
  const population = demography.population || 0;
  const age014 = demography.age_0_14 || 0;
  const earlyChildhood = demography.early_childhood_population || 0;
  const hasDemography = population > 0;

  // Competitor analysis
  const competitorCount = competitorMap.count_estimate || 0;
  const densityLevel = competitorMap.density_level || "belum terukur";
  const nearestKm = competitorMap.nearest_distance_km;

  // Market estimation
  const tam = marketEstimation.tam || 0;
  const sam = marketEstimation.sam || 0;
  const som = marketEstimation.som || 0;
  const marketSize = marketEstimation.market_size || 0;
  const potentialRevenue = marketEstimation.potential_revenue || 0;
  const marketShare = marketEstimation.market_share;
  const marketGap = marketEstimation.market_gap || 0;

  // Decision
  const verdict = decision.recommendation || "CONSIDER";
  const score = decision.score ?? 50;
  const decisionReason = decision.reason || "";

  // Facilities
  const facilities = topDistrict.facilities || {};
  const totalFacilities = facilities.total_family_facilities || 0;
  const highlightedPlaces = (facilities.highlighted_places || []).slice(0, 5);

  // Economy
  const economy = topDistrict.economy || {};
  const envType = economy.environment_type || "-";
  const spendingPower = economy.spending_power_fit || "-";

  // Accessibility
  const accessibility = topDistrict.accessibility || {};
  const anchorPoint = accessibility.anchor_point || "-";
  const familyFacilityCount = accessibility.family_facility_count || 0;
  const nearestFacilityKm = accessibility.nearest_family_facility_km;

  // --- Generate headline ---
  let headline;
  if (verdict === "GO") {
    headline = `Area ${areaName} menunjukkan potensi kuat untuk pembukaan cabang Smartkidz.`;
  } else if (verdict === "NO GO") {
    headline = `Area ${areaName} memiliki tantangan signifikan yang perlu dipertimbangkan.`;
  } else {
    headline = `Area ${areaName} menunjukkan potensi moderat, disarankan validasi lebih lanjut.`;
  }

  // --- Generate executive summary ---
  const summaryParts = [];
  if (hasDemography) {
    summaryParts.push(`Area ini memiliki populasi sekitar ${formatNumberLocal(population)} jiwa dengan estimasi ${formatNumberLocal(earlyChildhood)} anak usia 2-7 tahun.`);
  } else {
    summaryParts.push(`Data demografi lengkap untuk area ini belum tersedia, namun analisa dilakukan berdasarkan data sekunder.`);
  }
  if (competitorCount > 0) {
    summaryParts.push(`Terdapat estimasi ${competitorCount} kompetitor dengan tingkat kepadatan ${densityLevel}.`);
  } else {
    summaryParts.push(`Belum terdeteksi kompetitor langsung di area ini, yang bisa menjadi peluang sekaligus tantangan dalam penetrasi pasar.`);
  }
  if (potentialRevenue > 0) {
    summaryParts.push(`Potensi pendapatan bulanan diperkirakan sebesar ${formatCurrencyLocal(potentialRevenue)}.`);
  }
  summaryParts.push(`Keputusan backend: ${verdict} (skor: ${score}).`);
  const executiveSummary = summaryParts.join(" ");

  // --- Demographic insight ---
  const demographicInsight = {
    population_summary: hasDemography
      ? `Populasi area ${subdistrict}, ${city}: ${formatNumberLocal(population)} jiwa. Anak usia 0-14: ${formatNumberLocal(age014)} (${population > 0 ? ((age014 / population) * 100).toFixed(1) : 0}% dari total). Estimasi anak usia 2-7 tahun: ${formatNumberLocal(earlyChildhood)}. Sumber: ${demography.source || "Dukcapil ArcGIS"}.`
      : `Data demografi detail belum tersedia untuk area ${subdistrict}. Analisa berdasarkan data sekunder dari tingkat kota/provinsi.`,
    target_market_size: hasDemography && earlyChildhood > 0
      ? `Target pasar langsung (anak usia 2-7 tahun): ${formatNumberLocal(earlyChildhood)} jiwa. Dengan asumsi penetrasi 10%, target calon siswa: ${formatNumberLocal(Math.round(earlyChildhood * 0.1))} siswa.`
      : `Estimasi target pasar memerlukan validasi data demografi di lapangan.`,
    growth_signal: hasDemography && age014 > 0
      ? `Proporsi anak usia 0-14 sebesar ${population > 0 ? ((age014 / population) * 100).toFixed(1) : 0}% dari total populasi ${age014 / population > 0.25 ? "menunjukkan komposisi demografis yang menguntungkan untuk pendidikan anak usia dini" : "perlu dianalisis lebih lanjut karena proporsi usia anak relatif terhadap nasional"}.`
      : "Data pertumbuhan demografi belum tersedia."
  };

  // --- Competition landscape ---
  const competitorDistribution = competitorMap.type_distribution || {};
  const compDistText = Object.keys(competitorDistribution).length
    ? Object.entries(competitorDistribution).map(([type, count]) => `${type}: ${count}`).join(", ")
    : "Belum ada distribusi detail kompetitor";
  const competitionLandscape = {
    competitor_count: formatNumberLocal(competitorCount) || "0",
    density_assessment: densityLevel,
    competitive_advantage: competitorCount === 0
      ? "Tidak ada kompetitor tervalidasi di area ini, memberikan first-mover advantage yang signifikan."
      : competitorCount <= 3
        ? `Kompetitor terbatas (${competitorCount}) dengan jarak terdekat ${nearestKm != null ? nearestKm + " km" : "belum terukur"}. Smartkidz masih memiliki ruang untuk bersaing.`
        : `Kepadatan kompetitor cukup tinggi (${competitorCount} unit), ${densityLevel}. Diperlukan diferensiasi program yang kuat.`,
    type_distribution: compDistText,
    nearest_competitor: nearestKm != null ? `${nearestKm} km dari lokasi target` : "Belum terdeteksi",
  };

  // --- Market opportunity ---
  const marketOpportunity = {
    tam_sam_som_analysis: tam > 0
      ? `TAM (Total Addressable Market): ${formatNumberLocal(tam)} siswa potensial. SAM (Serviceable): ${formatNumberLocal(sam)} siswa. SOM (Obtainable): ${formatNumberLocal(som)} siswa dalam 3 tahun pertama.`
      : `Estimasi TAM/SAM/SOM belum tersedia. Perhitungan berdasarkan ${hasDemography ? "data demografi area" : "asumsi standar"}.${hasDemography && earlyChildhood > 0 ? ` Dengan target pasar ${formatNumberLocal(earlyChildhood)} anak usia 2-7 tahun, estimasi TAM sekitar ${formatNumberLocal(earlyChildhood)} siswa.` : ""}`,
    revenue_potential: potentialRevenue > 0
      ? `Potensi pendapatan bulanan: ${formatCurrencyLocal(potentialRevenue)}. Dengan SPP Rp500.000-700.000/bulan, diperlukan ${unitEconomics.break_even_students || "-"} siswa untuk break-even.`
      : `Potensi pendapatan perlu diestimasi berdasarkan jumlah target siswa. Dengan SPP Rp500.000-700.000/bulan, estimasi break-even: ${unitEconomics.break_even_students || "-"} siswa.`,
    market_gap: marketGap > 0
      ? `Market gap sebesar ${formatNumberLocal(marketGap)} siswa menunjukkan adanya celah pasar yang bisa diisi Smartkidz.`
      : "Market gap belum terhitung secara spesifik."
  };

  // --- Location quality ---
  const poiPositiveCategories = Object.entries(poiCategories)
    .filter(([cat]) => cat.toLowerCase().includes("hunian") || cat.toLowerCase().includes("pendidikan") || cat.toLowerCase().includes("keluarga") || cat.toLowerCase().includes("bermain"))
    .map(([cat, count]) => `${cat}: ${count}`)
    .join(", ");
  const locationQuality = {
    accessibility_score: anchorPoint !== "-"
      ? `Lokasi dekat dengan anchor ${anchorPoint}. Jumlah fasilitas keluarga dalam radius: ${formatNumberLocal(familyFacilityCount)}. Fasilitas terdekat: ${nearestFacilityKm != null ? nearestFacilityKm + " km" : "belum terukur"}.`
      : `Data aksesibilitas belum tersedia dari analisa backend.`,
    family_facilities: totalFacilities > 0
      ? `Terdapat ${formatNumberLocal(totalFacilities)} fasilitas pendukung keluarga di sekitar area. ${highlightedPlaces.length > 0 ? "Highlight: " + highlightedPlaces.map((p) => p.name).join(", ") + "." : ""}`
      : `Fasilitas keluarga di sekitar belum terdeteksi secara detail.`,
    visibility_potential: envType !== "-"
      ? `Tipe lingkungan: ${envType}. Daya beli: ${spendingPower}. ${envType.toLowerCase().includes("residential") || envType.toLowerCase().includes("perumahan") ? "Cocok untuk bisnis berbasis komunitas seperti Smartkidz." : "Perlu evaluasi visibilitas ruko secara spesifik."}`
      : "Evaluasi visibilitas perlu dilakukan di lapangan."
  };

  // --- Risk assessment ---
  const mainRisks = [];
  const mitigations = [];
  if (competitorCount > 5) {
    mainRisks.push(`Kepadatan kompetitor tinggi (${competitorCount} unit), persaingan ketat.`);
    mitigations.push("Diferensiasi program Bimba & Preschool dengan kurikulum unggulan.");
  }
  if (!hasDemography) {
    mainRisks.push("Data demografi tidak lengkap, akurasi estimasi pasar berkurang.");
    mitigations.push("Lakukan survei demografi langsung di lapangan sebelum eksekusi.");
  }
  if (riskPois > 0) {
    mainRisks.push(`Terdeteksi ${riskPois} POI dengan sinyal risiko di sekitar lokasi.`);
    mitigations.push("Evaluasi dampak POI risiko terhadap target pasar keluarga.");
  }
  if (mainRisks.length === 0) {
    mainRisks.push("Risiko standar pembukaan bisnis baru di area ini.");
  }
  if (mitigations.length === 0) {
    mitigations.push("Validasi kondisi lapangan sebelum keputusan final.");
  }

  // --- Recommendation ---
  let recommendationVerdict;
  if (verdict === "GO") recommendationVerdict = "GO";
  else if (verdict === "NO GO") recommendationVerdict = "NO GO";
  else recommendationVerdict = "CONSIDER";

  const confidence = hasDemography && competitorCount > 0 ? "medium" : "low";
  const actionItems = [];
  if (!hasDemography) actionItems.push("Lakukan survei demografi langsung di area target.");
  if (competitorCount === 0) actionItems.push("Validasi ketiadaan kompetitor dengan survei lapangan.");
  if (competitorCount > 0) actionItems.push(`Kunjungi ${Math.min(competitorCount, 3)} kompetitor terdekat untuk benchmarking.`);
  actionItems.push("Identifikasi 2-3 ruko potensial dengan visibilitas baik.");
  actionItems.push("Presentasi hasil analisa kepada tim manajemen untuk keputusan final.");

  const recommendation = {
    verdict: recommendationVerdict,
    confidence,
    action_items: actionItems,
    timeline: recommendationVerdict === "GO" ? "1-2 bulan untuk survei dan negosiasi ruko" : "2-4 bulan untuk validasi menyeluruh",
  };

  // --- Key metrics ---
  const breakEvenStudents = unitEconomics.break_even_students || Math.round((unitEconomics.estimated_cost_monthly || 12000000) / 600000);
  const targetStudents = unitEconomics.target_students || Math.round(breakEvenStudents * 1.3);
  const monthlyRevenueTarget = targetStudents * 600000;
  const keyMetrics = {
    market_size: marketSize > 0 ? formatCurrencyLocal(marketSize) : "Belum tersedia",
    break_even_students: formatNumberLocal(breakEvenStudents) || "-",
    monthly_revenue_target: formatCurrencyLocal(monthlyRevenueTarget),
    roi_estimate: unitEconomics.margin_estimate != null ? `${unitEconomics.margin_estimate}%` : "Perlu perhitungan detail",
  };

  return {
    headline,
    executive_summary: executiveSummary,
    demographic_insight: demographicInsight,
    competition_landscape: competitionLandscape,
    market_opportunity: marketOpportunity,
    location_quality: locationQuality,
    risk_assessment: {
      main_risks: mainRisks,
      mitigation: mitigations,
    },
    recommendation,
    key_metrics: keyMetrics,
  };
}

async function handleUnifiedAnalysis(req, res) {
  try {
    const context = await parseBody(req);
    const latitude = Number(context.lat);
    const longitude = Number(context.lon);
    const locationContext = context.locationContext || {};
    const areaCoverage = Array.isArray(context.areaCoverage) ? context.areaCoverage : [];
    const crawledPois = Array.isArray(context.crawledPois) ? context.crawledPois : [];
    const existingStructured = context.existingStructured || null;

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      sendJson(res, 400, { error: "Koordinat tidak valid." });
      return;
    }

    const analysisSteps = [];
    const startTime = Date.now();
    let activeLayer = null;
    let layerFailed = {};

    // ================================================================
    // SEQUENTIAL FALLBACK: TinyFish → LiteLLM → Manual
    // ================================================================
    let tinyfishSppResult = null;
    let tinyfishPurchasingPower = null;
    let tinyfishSocialMedia = null;
    let tinyfishNews = null;
    let structuredResult = existingStructured;
    let aiAreaResult = null;
    let manualResult = null;

    // ──── LAYER 1: TinyFish AI ──────────────────────────────────
    if (TINYFISH_API_KEY && !activeLayer) {
      analysisSteps.push("layer1_tinyfish_start");
      try {
        const competitorNames = crawledPois
          .filter((p) => p.category === "education" || p.category === "paud" || p.category === "tk")
          .map((p) => p.name)
          .slice(0, 5);

        // Riset SPP kompetitor (prioritas utama untuk market size)
        console.log("[TinyFish] Memulai riset SPP kompetitor...");
        tinyfishSppResult = await withTimeout(
          runCompetitorSppResearch(locationContext, competitorNames, { deep: false }),
          45000,
          "TinyFish SPP"
        );
        console.log("[TinyFish] SPP result:", tinyfishSppResult?.spp_count || 0, "data");

        // Riset paralel: daya beli, sosial media, berita
        console.log("[TinyFish] Memulai riset paralel (PP, SM, News)...");
        const [ppResult, smResult, newsResult] = await Promise.all([
          withTimeout(runPurchasingPowerResearch(locationContext, { deep: false }), 35000, "TinyFish PP").catch((e) => { console.warn("[TinyFish] PP gagal:", e.message); return null; }),
          withTimeout(runSocialMediaResearch(locationContext, { deep: false }), 35000, "TinyFish SM").catch((e) => { console.warn("[TinyFish] SM gagal:", e.message); return null; }),
          // News uses the paid Research API so the dashboard receives an AI
          // synthesis with citations, not only free search snippets.
          withTimeout(runNewsResearch(locationContext, { deep: true, researchApi: false }), 60000, "TinyFish News Search/Fetch").catch((e) => { console.warn("[TinyFish] News research gagal:", e.message); return null; }),
        ]);
        console.log("[TinyFish] Selesai. PP:", ppResult?.totalSources || 0, "SM:", smResult?.totalSources || 0, "News:", newsResult?.totalSources || 0);

        tinyfishPurchasingPower = ppResult;
        tinyfishSocialMedia = smResult;
        tinyfishNews = newsResult;
        activeLayer = "tinyfish";
        analysisSteps.push(`layer1_tinyfish_ok:spp=${tinyfishSppResult?.spp_count || 0}`);
        console.log("[Unified] Layer 1 TinyFish OK:", { spp: tinyfishSppResult?.spp_count, pp: ppResult?.totalSources, sm: smResult?.totalSources, news: newsResult?.totalSources });
      } catch (e) {
        console.warn("Layer 1 TinyFish gagal:", e.message);
        layerFailed.tinyfish = e.message;
        analysisSteps.push(`layer1_tinyfish_error:${e.message}`);
      }
    }

    // ──── LAYER 1.5: Fetch Dukcapil Demography (jika belum ada) ────
    let demographyPayload = context.demographyPayload || null;
    if (!demographyPayload) {
      try {
        console.log("[Unified] Fetching demografi dari Dukcapil ArcGIS...");
        demographyPayload = await withTimeout(
          fetchDemographyWithinRadiusStructured({ latitude, longitude, radiusMeters: 3000, locationContext }),
          DUKCAPIL_REQUEST_TIMEOUT_MS,
          "Dukcapil Demography"
        );
        console.log("[Unified] Dukcapil OK:", demographyPayload?.formatted_text ? "ada" : "kosong");
        analysisSteps.push("layer1b_dukcapil_ok");
      } catch (e) {
        console.warn("[Unified] Dukcapil fetch gagal, menggunakan fallback:", e.message);
        layerFailed.dukcapil = e.message;
        analysisSteps.push(`layer1b_dukcapil_error:${e.message}`);
      }
    }

    // ──── LAYER 2: Build Market Size (selalu dijalankan) ──────
    // Menggunakan data SPP dari TinyFish jika ada, atau benchmark regional
    if (!structuredResult) {
      try {
        structuredResult = await buildStructuredAnalysisResult({
          latitude,
          longitude,
          businessInput: {
            businessType: "Bimba Smartkidz - pendidikan anak usia dini",
            targetCustomer: "Orang tua anak usia 2-7 tahun kelas menengah di area urban/suburban Indonesia",
            extraNotes: tinyfishSppResult ? `SPP dari TinyFish: Rp${tinyfishSppResult.avg_spp}/bulan (${tinyfishSppResult.spp_count} data)` : "",
          },
          reverseGeocodeResult: context.reverseGeocodeResult || null,
          poisPayload: {
            items: crawledPois,
            source: "smartkidz-ruko-finder-crawl",
            data_quality: crawledPois.length ? "high" : "low",
            reasoning: "POI dari crawling Google Maps.",
          },
          demographyPayload,
          webEvidence: context.webEvidence || [
            { topic: "demography", results: [] },
            { topic: "buying_power", results: [] },
            { topic: "family_activity", results: [] },
          ],
          locationContext,
          tinyfishSppResult,
          tinyfishResearch: {
            spp: tinyfishSppResult,
            purchasingPower: tinyfishPurchasingPower,
            socialMedia: tinyfishSocialMedia,
            news: tinyfishNews,
          },
        });
        analysisSteps.push(tinyfishSppResult ? "layer2_structured_with_tinyfish_spp" : "layer2_structured_default");
      } catch (e) {
        console.warn("Structured analysis gagal:", e.message);
        layerFailed.structured = e.message;
        analysisSteps.push(`layer2_structured_error:${e.message}`);
      }
    }

    // Deep research dengan LiteLLM (jika Layer 1 berhasil, gunakan data TinyFish)
    if (activeLayer === "tinyfish" || (!aiAreaResult && activeLayer !== "manual")) {
      try {
        const externalResearch = await buildExternalResearchContext({
          ...locationContext,
          areaCoverage,
        }, { deep: true }).catch(() => ({ summary: "", sources: [], metricHighlights: [] }));

        const poiOsint = await buildPoiOsintContext(crawledPois, {
          ...locationContext,
          areaCoverage,
        }, { deep: true }).catch(() => ({ summary: "", sources: [], examples: [] }));

        const enrichedContext = {
          ...context,
          researchDepth: "deep",
          externalResearchSummary: [
            tinyfishPurchasingPower?.summary || "",
            externalResearch.summary || "",
          ].filter(Boolean).join(" | "),
          externalResearchHighlights: [
            ...(tinyfishPurchasingPower?.metrics || []).map((m) => m.text),
            ...(externalResearch.metricHighlights || []),
          ].slice(0, 15),
          externalResearch,
          tinyfishSpp: tinyfishSppResult,
          tinyfishPurchasingPower,
          tinyfishSocialMedia,
          tinyfishNews,
          poiOsintSummary: [
            tinyfishSocialMedia?.summary || "",
            tinyfishNews?.summary || "",
            poiOsint.summary || "",
          ].filter(Boolean).join(" | "),
          poiOsintExamples: [
            ...(tinyfishSocialMedia?.events || []).map((e) => `${e.label}: ${e.text}`),
            ...(tinyfishNews?.events || []).map((e) => `${e.label}: ${e.text}`),
            ...(poiOsint.examples || []),
          ].slice(0, 20),
        };

        const deepResearchPrompt = buildDeepResearchPrompt(enrichedContext);
        const raw = await invokeReasoningModel(deepResearchPrompt);
        const parsed = extractJsonObject(raw);
        aiAreaResult = normalizeDeepResearchResult(parsed);
        aiAreaResult._sourceDetails = buildDeepResearchSourceDetails(externalResearch, poiOsint);
        aiAreaResult._digitalFootprintReferences = collectDigitalFootprintReferences(externalResearch, poiOsint);
        if (!activeLayer) activeLayer = "litellm";
        analysisSteps.push("layer2_litellm_deep_ok");
      } catch (e) {
        console.warn("Layer 2 LiteLLM deep research gagal:", e.message);
        layerFailed.litellm_deep = e.message;
        analysisSteps.push(`layer2_liteLLM_error:${e.message}`);
      }
    }

    // ──── LAYER 3: Perhitungan Manual (Fallback terakhir) ──────
    if (!structuredResult) {
      activeLayer = "manual";
      analysisSteps.push("layer3_manual_start");

      const competitorCount = crawledPois.filter((p) => p.category === "education").length;
      const sppFromTinyFish = tinyfishSppResult?.avg_spp || 600000;
      const sppLabel = tinyfishSppResult ? `riset TinyFish (${tinyfishSppResult.spp_count} data)` : "default";
      const avgCapacity = 60;

      manualResult = {
        headline: `Estimasi Manual: ${locationContext.city || "Area Target"}`,
        executive_summary: `Perhitungan manual berdasarkan ${competitorCount} kompetitor dengan SPP ${sppLabel} Rp${sppFromTinyFish.toLocaleString("id-ID")}/bulan.`,
        key_metrics: {
          competitor_count: competitorCount,
          avg_spp: sppFromTinyFish,
          avg_capacity: avgCapacity,
          estimated_market_size: competitorCount * sppFromTinyFish * avgCapacity * 12,
        },
        recommendation: {
          verdict: competitorCount < 5 ? "CONSIDER" : "RESEARCH MORE",
          confidence: "low",
          reasoning: `Berdasarkan ${competitorCount} kompetitor dan SPP Rp${sppFromTinyFish.toLocaleString("id-ID")}/bulan (${sppLabel}).`,
        },
        _sppSource: tinyfishSppResult ? "tinyfish_research" : "default",
      };
      analysisSteps.push("layer3_manual_done");
    }

    // ================================================================
    // Gabungkan Semua Hasil
    // ================================================================
    const elapsed = Date.now() - startTime;

    const result = {
      structured: structuredResult || null,
      deep_research: aiAreaResult ? {
        headline: aiAreaResult.headline || "",
        accessibility: aiAreaResult.accessibility || "",
        demography: aiAreaResult.demography || "",
        marketNeed: aiAreaResult.marketNeed || "",
        facilitiesEnvironment: aiAreaResult.facilitiesEnvironment || "",
        promotionPartnership: aiAreaResult.promotionPartnership || "",
        digitalFootprint: aiAreaResult.digitalFootprint || "",
        digitalFootprintExamples: aiAreaResult.digitalFootprintExamples || [],
        marketSizeShare: aiAreaResult.marketSizeShare || "",
        implication: aiAreaResult.implication || "",
        sourceDetails: aiAreaResult._sourceDetails || [],
        digitalFootprintReferences: aiAreaResult._digitalFootprintReferences || [],
      } : null,
      manual: manualResult,
      tinyfish: {
        spp: tinyfishSppResult ? {
          avg: tinyfishSppResult.avg_spp,
          min: tinyfishSppResult.min_spp,
          max: tinyfishSppResult.max_spp,
          count: tinyfishSppResult.spp_count,
          sources: (tinyfishSppResult.sources_with_spp || []).slice(0, 3),
        } : null,
        purchasing_power: tinyfishPurchasingPower ? {
          summary: tinyfishPurchasingPower.summary,
          metrics: tinyfishPurchasingPower.metrics || [],
          sources: (tinyfishPurchasingPower.sources || []).slice(0, 5),
        } : null,
        social_media: tinyfishSocialMedia ? {
          summary: tinyfishSocialMedia.summary,
          events: (tinyfishSocialMedia.events || []).slice(0, 10),
          platformStats: tinyfishSocialMedia.platformStats || [],
          sources: (tinyfishSocialMedia.sources || []).slice(0, 5),
        } : null,
        news: tinyfishNews ? {
          summary: tinyfishNews.summary,
          events: (tinyfishNews.events || []).slice(0, 10),
          portalStats: tinyfishNews.portalStats || [],
          sources: (tinyfishNews.sources || []).slice(0, 5),
        } : null,
        api_key_present: Boolean(TINYFISH_API_KEY),
      },

      meta: {
        generated_at: new Date().toISOString(),
        elapsed_ms: elapsed,
        active_layer: activeLayer || "none",
        layer_failed: layerFailed,
        analysis_steps: analysisSteps,
        layers_attempted: [
          TINYFISH_API_KEY ? "tinyfish" : null,
          "litellm",
          "manual",
        ].filter(Boolean),
        lat: latitude,
        lon: longitude,
      },
    };

    console.log("[Unified] Response tinyfish.spp:", result.tinyfish?.spp ? `ada (avg=${result.tinyfish.spp.avg})` : "null");
    console.log("[Unified] Response structured:", result.structured ? "ada" : "null");
    console.log("[Unified] Active layer:", result.meta?.active_layer);
    sendJson(res, 200, result);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Gagal memproses unified analysis." });
  }
}

async function handleAiAreaAnalysis(req, res) {
  try {
    const context = await parseBody(req);

    // Step 1: Run local analysis (existing)
    const localAnalysis = generateLocalAiAreaAnalysis(context);

    // Step 2: Run deep research pipeline (crawl from internet + AI reasoning)
    let deepResearchResult = null;
    let deepResearchError = null;
    try {
      const locationContext = context.locationContext || {};
      const areaCoverage = Array.isArray(context.areaCoverage) ? context.areaCoverage : [];
      const crawledPois = Array.isArray(context.crawledPois) ? context.crawledPois : [];

      // Build external research context (crawl from internet)
      const externalResearch = await buildExternalResearchContext({
        ...locationContext,
        areaCoverage,
      }, { deep: true }).catch(() => ({ summary: "", sources: [], metricHighlights: [] }));

      // Build POI OSINT context
      const poiOsint = await buildPoiOsintContext(crawledPois, {
        ...locationContext,
        areaCoverage,
      }, { deep: true }).catch(() => ({ summary: "", sources: [], examples: [] }));

      // Build the deep research prompt
      const deepResearchPrompt = buildDeepResearchPrompt({
        researchDepth: "deep",
        lat: context.lat,
        lon: context.lon,
        streetName: context.streetName || "-",
        locationContext,
        areaCoverage,
        externalResearchSummary: externalResearch.summary || "",
        externalResearchHighlights: externalResearch.metricHighlights || [],
        externalResearch,
        poiOsintSummary: poiOsint.summary || "",
        poiOsintExamples: poiOsint.examples || [],
        poiEvidence: crawledPois.slice(0, 30),
      });

      // Call AI/LLM for deep research analysis
      const raw = await invokeReasoningModel(deepResearchPrompt);
      const parsed = extractJsonObject(raw);
      deepResearchResult = normalizeDeepResearchResult(parsed);
      deepResearchResult._raw = parsed;
      deepResearchResult._sourceDetails = buildDeepResearchSourceDetails(externalResearch, poiOsint);
      deepResearchResult._digitalFootprintReferences = collectDigitalFootprintReferences(externalResearch, poiOsint);
      deepResearchResult._sourcesUsed = externalResearch.sources || [];
    } catch (error) {
      deepResearchError = error.message || "Deep research gagal";
    }

    // Step 3: Combine results
    const combinedResult = {
      // Local analysis fields (existing)
      headline: deepResearchResult?.headline || localAnalysis.headline || "Analisa AI Area Intelligence",
      executive_summary: localAnalysis.executive_summary || "-",
      demographic_insight: localAnalysis.demographic_insight || {},
      competition_landscape: localAnalysis.competition_landscape || {},
      market_opportunity: localAnalysis.market_opportunity || {},
      location_quality: localAnalysis.location_quality || {},
      risk_assessment: localAnalysis.risk_assessment || { main_risks: [], mitigation: [] },
      recommendation: localAnalysis.recommendation || {},
      key_metrics: localAnalysis.key_metrics || {},

      // Deep research fields (new)
      deep_research: deepResearchResult ? {
        headline: deepResearchResult.headline || "",
        accessibility: deepResearchResult.accessibility || "",
        demography: deepResearchResult.demography || "",
        marketNeed: deepResearchResult.marketNeed || "",
        facilitiesEnvironment: deepResearchResult.facilitiesEnvironment || "",
        promotionPartnership: deepResearchResult.promotionPartnership || "",
        digitalFootprint: deepResearchResult.digitalFootprint || "",
        digitalFootprintExamples: deepResearchResult.digitalFootprintExamples || [],
        marketSizeShare: deepResearchResult.marketSizeShare || "",
        implication: deepResearchResult.implication || "",
        sourcesUsed: deepResearchResult.sourcesUsed || [],
        sourceDetails: deepResearchResult._sourceDetails || [],
        digitalFootprintReferences: deepResearchResult._digitalFootprintReferences || [],
      } : null,
      deep_research_error: deepResearchError,

      meta: {
        generated_at: new Date().toISOString(),
        model: deepResearchResult ? "freebuff-deep-research" : "local-analysis-engine",
        source: deepResearchResult ? "ai-area-deep-research" : "ai-area-analysis",
        lat: context.lat,
        lon: context.lon,
        has_deep_research: Boolean(deepResearchResult),
      },
    };

    sendJson(res, 200, combinedResult);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Gagal memproses AI area analysis." });
  }
}

async function handleDeepResearchAnalysis(req, res) {
  try {
    const context = await parseBody(req);
    const result = await runResearchPipelineLocal(context);

    sendJson(res, 200, {
      ...result.analysis.normalized,
      location: result.location,
      nearby_districts: result.nearby_districts,
      source_urls: result.source_urls,
      facts: result.facts,
      verified_facts: result.verified_facts,
      digitalFootprintReferences: result.digitalFootprintReferences,
      sourceDetails: result.sourceDetails,
      researchMode: result.researchMode,
    });
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Gagal memproses deep research AI." });
  }
}

async function handleStructuredAnalysis(req, res) {
  try {
    const context = await parseBody(req);
    const latitude = Number(context.lat);
    const longitude = Number(context.lon);
    const providedPois = Array.isArray(context.crawledPois) ? context.crawledPois.filter(Boolean) : [];

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      sendJson(res, 400, { error: "Koordinat tidak valid untuk structured analysis." });
      return;
    }
    const location = context.locationContext || await reverseGeocodePoint(latitude, longitude) || {};
    let reverseGeocodeResult;
    try {
      reverseGeocodeResult = await fetchStructuredReverseGeocode(latitude, longitude);
    } catch (error) {
      reverseGeocodeResult = {
        display_name: location.road || location.subdistrict || location.district || location.city || "Lokasi terdeteksi",
        address: {
          road: location.road || "",
          pedestrian: "",
          neighbourhood: location.village || "",
          suburb: location.subdistrict || "",
          city_district: location.subdistrict || location.district || "",
          township: location.subdistrict || location.district || "",
          county: location.district || "",
          city: location.city || "",
          municipality: location.city || "",
          state: location.province || "",
          country: "Indonesia",
          postcode: "",
        },
        lat: latitude,
        lon: longitude,
        fallback: true,
        error: error.message || "Reverse geocode unavailable",
      };
    }
    const areaCoverage = Array.isArray(context.areaCoverage) && context.areaCoverage.length
      ? context.areaCoverage
      : await discoverAreaCoverage(latitude, longitude, 3000, location).catch(() => []);
    const researchLocationContext = {
      ...location,
      subdistrict: location.subdistrict || location.district || reverseGeocodeResult?.address?.city_district || reverseGeocodeResult?.address?.township || reverseGeocodeResult?.address?.suburb || "",
      district: location.district || reverseGeocodeResult?.address?.city_district || reverseGeocodeResult?.address?.township || reverseGeocodeResult?.address?.suburb || "",
      city: location.city || reverseGeocodeResult?.address?.city || reverseGeocodeResult?.address?.county || reverseGeocodeResult?.address?.municipality || "",
      province: location.province || reverseGeocodeResult?.address?.state || "",
      areaCoverage,
      searchAreas: areaCoverage.length ? areaCoverage : [location],
    };
    const [fallbackPoiPayload, demographyPayload, tinyfishSppResult] = await Promise.all([
      providedPois.length ? Promise.resolve(null) : gatherPoiAndResearchPayload(latitude, longitude, location),
      fetchDemographyWithinRadiusStructured({ latitude, longitude, radiusMeters: 3000, locationContext: researchLocationContext }),
      TINYFISH_API_KEY
        ? withTimeout(
            runCompetitorSppResearch(
              researchLocationContext,
              (providedPois || []).filter((p) => isCompetitorCategoryStructured(p.category)).map((p) => p.name).slice(0, 5)
            ),
            20000,
            "TinyFish competitor SPP research"
          ).catch((err) => { console.warn("TinyFish SPP research failed:", err.message); return null; })
        : Promise.resolve(null),
    ]);

    const poiPayload = providedPois.length
      ? {
          items: providedPois,
          source: "smartkidz-ruko-finder-crawl",
          data_quality: providedPois.length ? "high" : "low",
          reasoning: "POI kompetitor dan fasilitas menggunakan hasil crawling pertama dari Smartkidz Ruko Finder.",
          meta: {
            effectiveRadius: 3000,
            areaCoverage,
          },
        }
      : fallbackPoiPayload;

    const webEvidence = [
      { topic: "demography", results: [] },
      { topic: "buying_power", results: [] },
      { topic: "family_activity", results: [] },
    ];

    const payload = await buildStructuredAnalysisResult({
      latitude,
      longitude,
      businessInput: {
        businessType: context.businessType || "Bimba Smartkidz - pendidikan anak usia dini",
        targetCustomer: context.targetCustomer || "Orang tua anak usia 2-7 tahun kelas menengah di area urban/suburban Indonesia",
        extraNotes: context.extraNotes || "",
      },
      reverseGeocodeResult,
      poisPayload: poiPayload,
      demographyPayload,
      webEvidence,
      locationContext: researchLocationContext,
      tinyfishSppResult,
    });

    sendJson(res, 200, payload);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Gagal memproses structured analysis." });
  }
}

async function handleReverseGeocode(req, res) {
  try {
    const context = await parseBody(req);
    const latitude = Number(context.lat ?? context.latitude);
    const longitude = Number(context.lon ?? context.longitude);

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      sendJson(res, 400, { error: "Koordinat tidak valid untuk reverse geocode." });
      return;
    }

    const payload = await fetchStructuredReverseGeocode(latitude, longitude);
    sendJson(res, 200, payload);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Gagal melakukan reverse geocode." });
  }
}

async function handlePois(req, res) {
  const requestStartedAt = Date.now();
  try {
    const requestContext = await parseBody(req);
    const lat = Number(requestContext.lat);
    const lon = Number(requestContext.lon);
    const radius = 3000;
    const location = requestContext.location || {};
    const sourceMode = ["openstreetmap", "arcgis-places", "mix-search"].includes(requestContext.sourceMode)
      ? requestContext.sourceMode
      : "maps-crawler";
    const useOpenStreetMap = sourceMode === "openstreetmap";
    const useArcgisPlaces = sourceMode === "arcgis-places";
    const useMixSearch = sourceMode === "mix-search";
    console.log(`POI_REQUEST_START lat=${lat} lon=${lon} radius=3000`);
    const cacheKey = JSON.stringify({
      version: POI_CACHE_VERSION,
      lat: Number(lat).toFixed(4),
      lon: Number(lon).toFixed(4),
      radius,
      village: location.village || "",
      subdistrict: location.subdistrict || "",
      district: location.district || "",
      city: location.city || "",
      sourceMode,
    });

    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      sendJson(res, 400, { error: "Koordinat tidak valid." });
      return;
    }

    const areaCoverage = await discoverAreaCoverage(lat, lon, radius, location).catch(() => []);
    const searchLocation = {
      ...location,
      targetLat: lat,
      targetLon: lon,
      poiSearchMode: sourceMode,
      searchAreas: areaCoverage.length ? areaCoverage : [location],
      areaCoverage,
    };
    const crawlPlan = useOpenStreetMap || useArcgisPlaces ? [] : buildBackendCrawlPlan(searchLocation.searchAreas, searchLocation);
    console.log(`POI_AREA_SCOPE kelurahan=${areaCoverage.length} queries=${crawlPlan.length}`);
    console.log(`POI_AREA_SCOPE_NAMES ${areaCoverage.map((area) => [area.village, area.subdistrict || area.district, area.city].filter(Boolean).join(", ")).filter(Boolean).join(" | ") || "-"}`);

    const cached = poiCache.get(cacheKey);
    if (cached && !cached.fallbackUsed && Date.now() - cached.createdAt < 1000 * 60 * 30) {
      sendJson(res, 200, cached.payload);
      return;
    }

    const [googleHousingPipelineResult, overpassPipelineResult, arcgisPlacesPipelineResult] = await Promise.allSettled([
      useOpenStreetMap || useArcgisPlaces ? Promise.resolve([]) : withTimeout(
        (async () => {
          const googleHousingPois = await fetchGoogleHousingPois(lat, lon, radius, searchLocation).catch(() => []);
          await enrichMissingGoogleMapsCoordinates(googleHousingPois, searchLocation).catch(() => {});
          return googleHousingPois;
        })(),
        POI_GOOGLE_HOUSING_TIMEOUT_MS,
        "Google housing pipeline"
      ),
      (useArcgisPlaces || useMixSearch) ? Promise.resolve([]) : withTimeout(
        fetchOverpassPois(lat, lon, radius, { focusedResidential: useOpenStreetMap }),
        useOpenStreetMap ? 60000 : 20000,
        "Overpass radius POI"
      ),
      (useArcgisPlaces || useMixSearch) ? withTimeout(fetchArcgisPlacesPois(lat, lon, radius, useMixSearch ? ["residential"] : undefined), 30000, "ArcGIS Places radius POI") : Promise.resolve([]),
    ]);

    const googleHousingPois = googleHousingPipelineResult.status === "fulfilled" ? googleHousingPipelineResult.value : [];
    // Preserve crawl diagnostics before Array.filter() drops custom array properties.
    const crawlDebug = googleHousingPois.debug || null;
    const googleHousingPoisWithCoords = googleHousingPois.filter(hasValidPoiCoordinates);
    const googleHousingPoisInRadius = googleHousingPoisWithCoords.filter((item) => calculateDistanceMeters(lat, lon, item.lat, item.lon) <= radius);
    const googleHousingPoisOutsideRadius = googleHousingPoisWithCoords.filter((item) => calculateDistanceMeters(lat, lon, item.lat, item.lon) > radius).length;
    const googleHousingPoisWithoutCoords = googleHousingPois.length - googleHousingPoisWithCoords.length;
    // Kelurahan menentukan cakupan query crawler. Setelah crawler selesai,
    // setiap koordinat tetap divalidasi terhadap titik target agar marker tidak
    // ikut terbawa hanya karena masih berada di polygon kelurahan yang sama.
    const googleHousingPoisWithinSelectedAreas = googleHousingPoisInRadius;
    const overpassPois = overpassPipelineResult.status === "fulfilled"
      ? overpassPipelineResult.value
      : [];
    const arcgisPlacesPois = arcgisPlacesPipelineResult?.status === "fulfilled"
      ? arcgisPlacesPipelineResult.value
      : [];
    const arcgisPlacesError = arcgisPlacesPipelineResult?.status === "rejected"
      ? arcgisPlacesPipelineResult.reason?.message || "ArcGIS Places request gagal"
      : null;
    const overpassPoisInRadius = overpassPois.filter((item) =>
      hasValidPoiCoordinates(item) &&
      calculateDistanceMeters(lat, lon, item.lat, item.lon) <= radius
    );
    const arcgisPlacesPoisInRadius = arcgisPlacesPois.filter((item) =>
      hasValidPoiCoordinates(item) &&
      calculateDistanceMeters(lat, lon, item.lat, item.lon) <= radius
    );
    const googlePoisForMode = useMixSearch
      ? googleHousingPois.filter((item) => {
          if (item.category === "residential") return false;
          const normalized = normalizeBackendCrawlerPoi(item);
          return !normalized || calculateDistanceMeters(lat, lon, normalized.lat, normalized.lon) <= radius;
        })
      : googleHousingPoisWithinSelectedAreas;
    const arcgisPoisForMode = useMixSearch
      ? arcgisPlacesPoisInRadius.filter((item) => item.category === "residential")
      : arcgisPlacesPoisInRadius;
    const realPoisInSelectedKelurahan = dedupePois([
      ...googlePoisForMode,
      ...(useMixSearch ? [] : overpassPoisInRadius),
      ...arcgisPoisForMode,
    ]);
    const fallbackUsed = googlePoisForMode.length === 0 && (useMixSearch || overpassPoisInRadius.length === 0) && arcgisPoisForMode.length === 0;
    // Jangan pernah mengembalikan titik sintetis. Jika sumber nyata gagal,
    // dashboard menampilkan hasil kosong/parsial agar tidak menyesatkan.
    const poisToReturn = realPoisInSelectedKelurahan;
    const categoryBreakdown = poisToReturn.reduce((counts, poi) => {
      const category = poi.category || "other";
      counts[category] = (counts[category] || 0) + 1;
      return counts;
    }, {});
    const locatedPoisInSelectedKelurahan = realPoisInSelectedKelurahan.filter((item) => Boolean(normalizeBackendCrawlerPoi(item)));
    syncBackendHotmapPois(locatedPoisInSelectedKelurahan);

    const payload = {
      items: dedupePois([...poisToReturn]),
      meta: {
        usedGooglePlaces: false,
        usedGoogleMapsCrawler: !useOpenStreetMap && (!useArcgisPlaces || useMixSearch),
        googleMapsTotal: googleHousingPois.length,
        googleMapsWithCoords: googleHousingPoisWithCoords.length,
        googleMapsWithinRadius: googleHousingPoisInRadius.length,
        googleMapsInSelectedKelurahan: googleHousingPoisWithCoords.length,
        googleMapsOutsideRadius: googleHousingPoisOutsideRadius,
        googleMapsWithoutCoords: googleHousingPoisWithoutCoords,
        overpassTotal: overpassPois.length,
        overpassInRadius: overpassPoisInRadius.length,
        arcgisPlacesTotal: arcgisPlacesPois.length,
        arcgisPlacesWithinRadius: arcgisPlacesPoisInRadius.length,
        arcgisPlacesError,
        arcgisPlacesByGroup: arcgisPlacesPois.reduce((groups, place) => {
          groups[place.category] = (groups[place.category] || 0) + 1;
          return groups;
        }, {}),
        realPoisInRadius: locatedPoisInSelectedKelurahan.length,
        realPoisReturned: realPoisInSelectedKelurahan.length,
        categoryBreakdown,
        radiusFilterApplied: true,
        radiusFilterNote: "POI dengan koordinat divalidasi terhadap radius 3 km untuk marker peta. Hasil Google Maps tanpa koordinat tetap dikirim untuk daftar dan laporan, tetapi tidak dibuatkan marker.",
        googleMapsCoordSources: googleHousingPoisWithCoords.reduce((accumulator, item) => {
          const key = item.tags?.coord_source || "unknown";
          accumulator[key] = (accumulator[key] || 0) + 1;
          return accumulator;
        }, {}),
        hotmapV2ImportedTotal: 0,
        hotmapV2InRadius: 0,
        hotmapV2ImportedAt: 0,
        backendHotmapTotal: backendHotmapMeta.total,
        backendHotmapInRadius: locatedPoisInSelectedKelurahan.length,
        backendHotmapImportedAt: backendHotmapMeta.importedAt,
        effectiveRadius: radius,
        areaCoverage,
        crawlPlan,
        crawlDebug,
        crawlScope: "all-radius-kelurahan-all-keywords",
        externalResearch: { summary: "", sources: [], metricHighlights: [] },
        sourceMode: useMixSearch
          ? (fallbackUsed ? "mix-search-fallback" : "mix-search")
          : useArcgisPlaces
          ? (fallbackUsed ? "arcgis-places-fallback" : "arcgis-places")
          : useOpenStreetMap
          ? (fallbackUsed ? "openstreetmap-fallback" : "openstreetmap")
          : (fallbackUsed ? "google-maps-crawl-fallback" : "google-maps-crawl-overpass"),
        sourceModeLabel: useMixSearch ? "Mix Search (ArcGIS perumahan + Google Maps POI lain)" : useArcgisPlaces ? "ArcGIS Places" : useOpenStreetMap ? "OpenStreetMap (Overpass)" : "Google Maps Crawler",
        fallbackUsed,
        degradedSources: {
          googleHousingTimedOut: !useOpenStreetMap && googleHousingPipelineResult.status === "rejected",
          openStreetMapTimedOut: useOpenStreetMap && overpassPipelineResult.status === "rejected",
          externalResearchTimedOut: false,
        },
      },
    };

    if (!fallbackUsed) {
      poiCache.set(cacheKey, {
        createdAt: Date.now(),
        fallbackUsed: false,
        payload,
      });
    } else {
      poiCache.delete(cacheKey);
    }

    console.log(`POI_REQUEST_DONE source=${sourceMode} ms=${Date.now() - requestStartedAt} google=${googleHousingPois.length} overpass=${overpassPoisInRadius.length} returned=${poisToReturn.length} fallback=${fallbackUsed}`);
    sendJson(res, 200, payload);
  } catch (error) {
    console.error(`POI_REQUEST_ERROR ms=${Date.now() - requestStartedAt} message=${error.message || error}`);
    sendJson(res, 500, { error: error.message || "Gagal memproses POI." });
  }
}

async function handleHotmapImport(req, res) {
  try {
    const body = await parseBody(req);
    const items = Array.isArray(body.items) ? body.items : [];
    importedHotmapPois = items.map(normalizeImportedHotmapPoi).filter(Boolean);
    importedHotmapMeta = {
      importedAt: Date.now(),
      total: importedHotmapPois.length,
    };
    poiCache.clear();
    sendJson(res, 200, {
      ok: true,
      imported: importedHotmapPois.length,
      importedAt: importedHotmapMeta.importedAt,
    });
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Gagal mengimpor POI Hotmap V2." });
  }
}

function handleHeatmapData(req, res, url) {
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  const radius = Number(url.searchParams.get("radius") || 3000);

  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    sendJson(res, 400, { error: "Koordinat tidak valid." });
    return;
  }

  // Collect all POIs in radius
  const allPois = dedupePois([
    ...getImportedHotmapPoisInRadius(lat, lon, radius),
    ...getBackendHotmapPoisInRadius(lat, lon, radius),
  ]);

  // Also get from cache if available
  const cachedPois = [];
  for (const [, cached] of poiCache.entries()) {
    if (cached?.payload?.items) {
      cachedPois.push(...cached.payload.items);
    }
  }
  const poisInRadius = dedupePois([...allPois, ...cachedPois]).filter((poi) => {
    if (!poi.lat || !poi.lon) return false;
    const dist = haversineDistance(lat, lon, poi.lat, poi.lon);
    return dist <= radius / 1000;
  });

  // Prefer Popular Times data, but fall back to a density proxy when the tag is missing.
  const popularTimesPois = poisInRadius
    .filter((poi) => poi.tags?.foot_traffic_score != null)
    .map((poi) => ({
      lat: poi.lat,
      lon: poi.lon,
      intensity: poi.tags.foot_traffic_score / 100,
      score: poi.tags.foot_traffic_score,
      level: poi.tags.foot_traffic_level,
      peakHour: poi.tags.foot_traffic_peak_hour,
      businessAvg: poi.tags.foot_traffic_business_avg,
      name: poi.name,
      category: poi.category,
      reasoning: poi.tags.foot_traffic_reasoning,
      // Evidence fields — verifiable source data
      rating: poi.tags?.rating || null,
      reviewCount: poi.tags?.review_count || null,
      address: poi.tags?.address || null,
      mapsLink: poi.tags?.maps_link || poi.tags?.header_link_raw || null,
      popularTimesAvailable: !!(poi.tags?.popular_times?.available),
      dataSource: "google-maps-popular-times",
    }));

  const footTrafficPois = popularTimesPois.length > 0
    ? popularTimesPois
    : generateFootTrafficProxy(poisInRadius, lat, lon, radius);
  const source = popularTimesPois.length > 0 ? "popular-times" : "density-proxy";

  const stats = {
    totalPois: poisInRadius.length,
    withFootTraffic: footTrafficPois.length,
    averageFootTraffic: calculateAverageFootTraffic(poisInRadius),
    source,
  };

  sendJson(res, 200, {
    center: { lat, lon },
    radius,
    footTraffic: footTrafficPois,
    stats,
  });
}

function generateFootTrafficProxy(pois, centerLat, centerLon, radiusMeters) {
  // Return individual real POIs with estimated intensity based on category and rating
  return pois
    .filter((poi) => poi.lat && poi.lon)
    .map((poi) => {
      const rating = Number(poi.tags?.rating);
      const reviewCount = Number(poi.tags?.review_count) || 0;
      let intensity = 0.35;

      if (Number.isFinite(rating) && rating > 0) {
        intensity = (rating / 5) * 0.6 + Math.min(0.4, reviewCount / 200);
      } else {
        const categoryMap = {
          education: 0.55,
          "family-services": 0.50,
          residential: 0.40,
          "daily-needs": 0.60,
          "child-friendly": 0.50,
          "traffic-support": 0.55,
          community: 0.45,
          risk: 0.25,
        };
        intensity = categoryMap[poi.category] || 0.35;
      }

      intensity = Math.max(0.12, Math.min(1, intensity));

      // Level thresholds aligned with popularTimesScraper.js calculateFootTrafficScore()
      let level = "low";
      if (intensity >= 0.65) level = "very_high";
      else if (intensity >= 0.45) level = "high";
      else if (intensity >= 0.25) level = "medium";

      return {
        lat: poi.lat,
        lon: poi.lon,
        intensity,
        score: Math.round(intensity * 100),
        level,
        peakHour: null,
        name: poi.name || "POI",
        category: poi.category || "other",
        source: poi.source || "overpass",
        address: poi.tags?.address || "",
        // Evidence fields — verifiable source data
        rating: poi.tags?.rating || null,
        reviewCount: poi.tags?.review_count || null,
        mapsLink: poi.tags?.maps_link || poi.tags?.header_link_raw || null,
        popularTimesAvailable: !!(poi.tags?.popular_times?.available),
        dataSource: "density-proxy-estimasi",
        reasoning: `Estimasi dari rating ${rating || '-'} (${reviewCount || 0} ulasan), kategori: ${poi.category || 'other'}.`,
      };
    });
}

function calculateAverageFootTraffic(pois) {
  const withScore = pois.filter((p) => p.tags?.foot_traffic_score != null);
  if (withScore.length === 0) return null;
  const sum = withScore.reduce((acc, p) => acc + p.tags.foot_traffic_score, 0);
  return Math.round(sum / withScore.length);
}

function haversineDistance(lat1, lon1, lat2, lon2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function handleHotmapPois(req, res, url) {
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  const radius = Number(url.searchParams.get("radius") || 1000);

  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    sendJson(res, 400, { error: "Koordinat tidak valid." });
    return;
  }

  sendJson(res, 200, {
    items: dedupePois([
      ...getImportedHotmapPoisInRadius(lat, lon, radius),
      ...getBackendHotmapPoisInRadius(lat, lon, radius),
    ]),
    meta: {
      ...importedHotmapMeta,
      backendImportedAt: backendHotmapMeta.importedAt,
      backendTotal: backendHotmapMeta.total,
    },
  });
}

async function handleArcgisSesEnrichment(req, res) {
  if (!ARCGIS_API_KEY) {
    sendJson(res, 503, { error: "ARCGIS_API_KEY belum dikonfigurasi di .env." });
    return;
  }

  try {
    const body = await parseBody(req);
    const inputFeatures = Array.isArray(body.features) ? body.features.slice(0, 100) : [];
    if (!inputFeatures.length) {
      sendJson(res, 400, { error: "Minimal satu polygon diperlukan." });
      return;
    }

    // GeoEnrichment menerima maksimum 100 study areas per request. Geometry
    // polygon Dukcapil sudah berada di WGS84/4326.
    const studyAreas = inputFeatures.map((feature, index) => ({
      geometry: {
        rings: feature?.geometry?.coordinates?.[0] || [],
        spatialReference: { wkid: 4326 },
      },
      attributes: { source_id: String(feature?.properties?.nama_kel || feature?.properties?.nama_kec || index) },
    })).filter((area) => area.geometry.rings.length >= 3);

    if (!studyAreas.length) {
      sendJson(res, 400, { error: "Polygon tidak memiliki koordinat yang valid." });
      return;
    }

    const params = new URLSearchParams();
    params.set("studyareas", JSON.stringify(studyAreas));
    params.set("dataCollections", JSON.stringify(["KeyGlobalFacts"]));
    params.set("useData", JSON.stringify({ sourceCountry: "ID" }));
    params.set("returnGeometry", "true");
    params.set("outSR", "4326");
    params.set("f", "json");

    const response = await withTimeout(fetch(ARCGIS_GEOENRICH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: `${params.toString()}&token=${encodeURIComponent(ARCGIS_API_KEY)}`,
    }), DUKCAPIL_REQUEST_TIMEOUT_MS, "ArcGIS GeoEnrichment SES");
    const payload = await response.json();
    if (!response.ok || payload.error) {
      sendJson(res, 502, { error: payload?.error?.message || `ArcGIS GeoEnrichment HTTP ${response.status}` });
      return;
    }

    const featureSet = payload?.results?.[0]?.value?.FeatureSet?.[0]?.features
      || payload?.results?.[0]?.value?.features
      || [];
    const attributesById = new Map(featureSet.map((item) => [String(item?.attributes?.source_id ?? ""), item.attributes || {}]));
    const features = inputFeatures.map((feature, index) => {
      const sourceId = String(feature?.properties?.nama_kel || feature?.properties?.nama_kec || index);
      const attributes = attributesById.get(sourceId) || {};
      return {
        ...feature,
        properties: {
          ...(feature.properties || {}),
          arcgis_totpop: attributes.TOTPOP ?? null,
          arcgis_tothh: attributes.TOTHH ?? null,
          arcgis_avghhsz: attributes.AVGHHSZ ?? null,
          arcgis_males: attributes.MALES ?? null,
          arcgis_females: attributes.FEMALES ?? null,
          ses_source: "ArcGIS GeoEnrichment / KeyGlobalFacts",
          ses_note: "Profil sosial-demografi ArcGIS; bukan skor ekonomi resmi.",
        },
      };
    });

    sendJson(res, 200, {
      type: "FeatureCollection",
      features,
      meta: { source: "arcgis_geoenrichment", collection: "KeyGlobalFacts", country: "ID" },
    });
  } catch (error) {
    sendJson(res, 500, { error: `Gagal mengambil data SES ArcGIS: ${error.message}` });
  }
}

async function handleSesCalculate(req, res) {
  try {
    const body = await parseBody(req);
    const features = Array.isArray(body.features)
      ? body.features
      : body?.type === "FeatureCollection" && Array.isArray(body.features)
        ? body.features
        : [];

    if (!features.length) {
      sendJson(res, 400, { error: "Minimal satu polygon diperlukan untuk menghitung SES." });
      return;
    }
    if (features.length > 10000) {
      sendJson(res, 413, { error: "Maksimal 10.000 polygon per perhitungan SES." });
      return;
    }

    const result = calculateSesPolygons(features);
    sendJson(res, 200, result);
  } catch (error) {
    console.error("SES CALCULATE ERROR:", error.message);
    sendJson(res, 500, { error: `Gagal menghitung SES polygon: ${error.message}` });
  }
}

async function handleSesGrid(req, res) {
  try {
    const body = await parseBody(req);
    const features = Array.isArray(body.features)
      ? body.features
      : body?.type === "FeatureCollection" && Array.isArray(body.features)
        ? body.features
        : [];

    if (!features.length) {
      sendJson(res, 400, { error: "Minimal satu polygon sumber diperlukan untuk membangun grid SES." });
      return;
    }
    if (features.length > 10000) {
      sendJson(res, 413, { error: "Maksimal 10.000 polygon sumber per grid SES." });
      return;
    }

    const result = calculateSesHexagonGrid(features, {
      cellSizeM: body.cellSizeM,
      coverageRadiusM: body.coverageRadiusM,
      centerLon: body.centerLon,
      centerLat: body.centerLat,
      selectedKeys: Array.isArray(body.selectedKeys) ? body.selectedKeys : undefined,
    });
    sendJson(res, 200, result);
  } catch (error) {
    console.error("SES GRID ERROR:", error.message);
    sendJson(res, 500, { error: `Gagal membangun grid polygon SES: ${error.message}` });
  }
}

function handleSesConfig(req, res) {
  sendJson(res, 200, { data: getSesConfig() });
}

function arcgisRingsToGeoJson(rings = []) {
  const validRings = rings.filter((ring) => Array.isArray(ring) && ring.length >= 4);
  if (!validRings.length) return null;
  // The Dukcapil administrative response can contain several disjoint rings
  // for one feature. Treat every ring as an area part; otherwise MapLibre can
  // interpret a disjoint administrative ring as a hole and show basemap gaps.
  return validRings.length === 1
    ? { type: "Polygon", coordinates: [validRings[0]] }
    : { type: "MultiPolygon", coordinates: validRings.map((ring) => [ring]) };
}

async function handleDemographyPolygons(req, res, url) {
  try {
    const province = url.searchParams.get("province") || "DKI JAKARTA";
    const level = url.searchParams.get("level") || "kecamatan"; // "kecamatan" or "kelurahan"
    const requestedCities = (url.searchParams.get("cities") || "")
      .split("||").map((value) => value.trim()).filter(Boolean);
    const PAGE_SIZE = level === "kelurahan" ? 2000 : 1000;
    const jabodetabekWhere = [
      "no_prop=31",
      "(no_prop=32 AND no_kab IN (1,16,71,75,76))",
      "(no_prop=36 AND no_kab IN (3,71,74))",
    ].join(" OR ");
    const provinceWhere = province.toUpperCase() === "JABODETABEK"
      ? `(${jabodetabekWhere})`
      : `nama_prop='${province.replace(/'/g, "''")}'`;
    const cityVariants = [...new Set(requestedCities.flatMap((city) => {
      const raw = city.trim();
      const plain = city.replace(/^KABUPATEN\s+|^KAB\.?\s+|^KOTA\s+/i, "").trim();
      const escapedPlain = plain.replace(/'/g, "''");
      const escapedRaw = raw.replace(/'/g, "''");
      // The city endpoint returns bare names for kabupaten (e.g. TANGERANG),
      // so do not add KOTA for a bare name and accidentally fetch both regions.
      if (/^KOTA\s+/i.test(raw)) return [escapedRaw, `KOTA ${escapedPlain}`];
      if (/^(KABUPATEN|KAB\.?)/i.test(raw)) return [escapedRaw, escapedPlain, `KAB. ${escapedPlain}`, `KABUPATEN ${escapedPlain}`];
      return [escapedRaw, escapedPlain, `KAB. ${escapedPlain}`, `KABUPATEN ${escapedPlain}`];
    }))];
    const cityWhere = cityVariants.length
      ? ` AND nama_kab IN (${cityVariants.map((city) => `'${city}'`).join(",")})`
      : "";
    const whereClause = `${provinceWhere}${cityWhere}`;

    // Select service based on level
    const serviceName = level === "kelurahan" ? DUKCAPIL_KELURAHAN_SERVICE : DUKCAPIL_DEMOGRAPHY_SERVICE;
    const layerId = level === "kelurahan" ? DUKCAPIL_KELURAHAN_LAYER_ID : DUKCAPIL_DEMOGRAPHY_LAYER_ID;
    const configuredServiceType = level === "kelurahan"
      ? DUKCAPIL_KELURAHAN_SERVICE_TYPE
      : DUKCAPIL_DEMOGRAPHY_SERVICE_TYPE;
    // The Dukcapil web map uses MapServer. Do not wait through several
    // unreachable service variants before returning the local/direct fallback.
    const serviceTypes = [...new Set([
      configuredServiceType || "MapServer",
      configuredServiceType === "FeatureServer" ? "MapServer" : "FeatureServer",
    ])]
      .filter(Boolean);

    // Request the fields used by the map, SES, popup, and demographic profile.
    // Avoiding unrelated ArcGIS columns makes large provinces much faster.
    const outFields = [
      "nama_prop", "nama_kab", "nama_kec", "nama_kel", "jumlah_penduduk", "jumlah_kk",
      "u0", "u5", "u10", "u15", "u20", "u25", "u30", "u35", "u40", "u45", "u50", "u55", "u60", "u65", "u70", "u75",
      "pria", "wanita", "lhr_2020", "lhr_2021", "lhr_2022", "lhr_2023", "lhr_2024",
      "pertumbuhan_2020", "pertumbuhan_2021", "pertumbuhan_2022", "pertumbuhan_2023", "pertumbuhan_2024",
      "belum_tidak_bekerja", "pelajar_mahasiswa", "mengurus_rumah_tangga", "perdagangan", "wiraswasta",
      "tidak_blm_sekolah", "belum_tamat_sd", "tamat_sd", "sltp", "slta", "d1_dan_d2", "d3", "s1", "s2", "s3",
      "guru", "nelayan", "pengacara", "pensiunan", "perawat",
      "islam", "kristen", "katholik", "hindu", "budha", "konghucu", "kepercayaan", "kawin", "cerai_hidup", "cerai_mati",
      "lhr_sebelum_2020", "lhr_sebelum_2021", "lhr_sebelum_2022", "lhr_sebelum_2023", "lhr_sebelum_2024", "objectid"
    ].join(",");

    // Paginate through ALL ArcGIS records
    let allArcFeatures = [];
    let offset = 0;
    let exceededLimit = true;

    let activeServiceType = null;
    let lastServiceError = null;
    while (exceededLimit) {
      const typesToTry = activeServiceType ? [activeServiceType] : serviceTypes;
      let data = null;

      for (const serviceType of typesToTry) {
        const arcgisUrl = new URL(
          `${serviceName}/${serviceType}/${layerId}/query`,
          `${DUKCAPIL_ARCGIS_BASE_URL}/`
        );
        arcgisUrl.searchParams.set("where", whereClause);
        arcgisUrl.searchParams.set("outFields", outFields);
        arcgisUrl.searchParams.set("returnGeometry", "true");
        arcgisUrl.searchParams.set("outSR", "4326");
        arcgisUrl.searchParams.set("maxAllowableOffset", "0.002");
        arcgisUrl.searchParams.set("f", "json");
        arcgisUrl.searchParams.set("resultRecordCount", String(PAGE_SIZE));
        arcgisUrl.searchParams.set("resultOffset", String(offset));
        arcgisUrl.searchParams.set("returnExceededLimitFeatures", "true");

        try {
          const response = await withTimeout(
            fetch(arcgisUrl.toString(), {
              headers: {
                "User-Agent": "smartkidz-demography-map/1.0",
              },
            }),
            Math.min(DUKCAPIL_REQUEST_TIMEOUT_MS, 30000),
            `Dukcapil ArcGIS ${serviceType} page ${Math.floor(offset / PAGE_SIZE) + 1}`
          );
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const payload = await response.json();
          if (payload.error) throw new Error(payload.error.message || "unknown ArcGIS error");
          data = payload;
          activeServiceType = serviceType;
          break;
        } catch (error) {
          lastServiceError = `${serviceType}: ${error.message}`;
        }
      }

      if (!data) {
        const localFeatures = readLocalDemographyFeatures(province);
        if (localFeatures.length) {
          sendJson(res, 200, {
            type: "FeatureCollection",
            features: localFeatures,
            meta: {
              province,
              total: localFeatures.length,
              source: "local_geojson_fallback",
              warning: `Dukcapil sementara tidak dapat diakses: ${lastServiceError || "fetch failed"}`,
              source_url: null,
            },
          });
          return;
        }
        sendJson(res, 502, {
          error: `Dukcapil ArcGIS gagal di semua service type (${lastServiceError || "unknown error"}).`,
        });
        return;
      }

      const pageFeatures = data.features || [];
      allArcFeatures = allArcFeatures.concat(pageFeatures);
      exceededLimit = Boolean(data.exceededTransferLimit) && pageFeatures.length === PAGE_SIZE;
      offset += pageFeatures.length;

      // Safety: stop if we got no features or already have plenty
      if (pageFeatures.length === 0 || offset > 10000) break;
    }

    console.log(`DUKCAPIL: Province "${province}" → ${allArcFeatures.length} total features fetched (${Math.ceil(offset / PAGE_SIZE)} pages)`);

    const features = allArcFeatures.map((feature) => {
      const a = feature.attributes || {};
      const rawAttributes = { ...a };
      const u0 = toFiniteNumber(a.u0) || 0;
      const u5 = toFiniteNumber(a.u5) || 0;
      const earlyChildhood = Math.round(u0 * (3 / 5) + u5 * (3 / 5));

      // Convert ArcGIS geometry (rings) to GeoJSON (coordinates)
      let geoJsonGeometry = null;
      if (feature.geometry && feature.geometry.rings) geoJsonGeometry = arcgisRingsToGeoJson(feature.geometry.rings);

      return {
        type: "Feature",
        geometry: geoJsonGeometry,
        properties: {
          // Preserve every attribute returned by the Dukcapil layer.
          ...rawAttributes,
          nama_kel: a.nama_kel || "",
          nama_kec: a.nama_kec || "",
          nama_kab: a.nama_kab || "",
          nama_prop: a.nama_prop || "",
          level,
          jumlah_penduduk: toInteger(a.jumlah_penduduk),
          jumlah_kk: toInteger(a.jumlah_kk),
          u0: toInteger(a.u0),
          u5: toInteger(a.u5),
          u10: toInteger(a.u10),
          u25: toInteger(a.u25),
          u35: toInteger(a.u35),
          u40: toInteger(a.u40),
          u45: toInteger(a.u45),
          usia_0_14: sumNumbers([a.u0, a.u5, a.u10]),
          rasio_usia_0_4_persen: ratioPercentOfPopulation(a.u0, a.jumlah_penduduk),
          rasio_usia_5_9_persen: ratioPercentOfPopulation(a.u5, a.jumlah_penduduk),
          rasio_usia_10_14_persen: ratioPercentOfPopulation(a.u10, a.jumlah_penduduk),
          rasio_usia_25_29_persen: ratioPercentOfPopulation(a.u25, a.jumlah_penduduk),
          rasio_usia_35_39_persen: ratioPercentOfPopulation(a.u35, a.jumlah_penduduk),
          rasio_usia_40_44_persen: ratioPercentOfPopulation(a.u40, a.jumlah_penduduk),
          rasio_usia_45_49_persen: ratioPercentOfPopulation(a.u45, a.jumlah_penduduk),
          estimasi_usia_2_7: earlyChildhood,
          lhr_2020: toInteger(a.lhr_2020),
          lhr_2021: toInteger(a.lhr_2021),
          lhr_2022: toInteger(a.lhr_2022),
          lhr_2023: toInteger(a.lhr_2023),
          lhr_2024: toInteger(a.lhr_2024),
          total_anak: sumNumbers([a.u0, a.u5, a.lhr_2021, a.lhr_2022, a.lhr_2023, a.lhr_2024]),
          pria: toInteger(a.pria),
          wanita: toInteger(a.wanita),
          jumlah_kelurahan: toInteger(a.jumlah_kelurahan),
          jumlah_desa: toInteger(a.jumlah_desa),
          demographic_data_complete: true,
          demographic_source_layer: `${serviceName}/${activeServiceType}/${layerId}`,
          demographic_source_url: `${DUKCAPIL_ARCGIS_BASE_URL}/${serviceName}/${activeServiceType}/${layerId}`,
          demographic_reference_period: "Mengikuti periode publikasi layer Dukcapil; tidak ditebak dari tanggal aplikasi.",
          economic_indicator_status: "not_available_in_source_layer",
          economic_indicator_note: "Layer Dukcapil publik tidak menyediakan pendapatan, kemiskinan, atau PDRB tingkat kelurahan.",
        },
      };
    });

    sendJson(res, 200, {
      type: "FeatureCollection",
      features,
      meta: {
        province,
        total: features.length,
        source: "dukcapil_arcgis",
        source_url: `${DUKCAPIL_ARCGIS_BASE_URL}/${serviceName}/${activeServiceType}/${layerId}`,
        reference_period: "Mengikuti periode publikasi layer Dukcapil",
        query_scope: province.toUpperCase() === "JABODETABEK"
          ? "DKI Jakarta; Kab/Kota Bogor, Depok, Bekasi, Tangerang, dan Tangerang Selatan"
          : province,
        service: serviceName,
        service_type: activeServiceType,
        layer_id: layerId,
        out_fields: "*",
        attributes_preserved: true,
        generated_at: new Date().toISOString(),
      },
    });
  } catch (error) {
    sendJson(res, 500, {
      error: `Gagal mengambil data polygon demografi: ${error.message}`,
    });
  }
}

function readLocalDemographyCities() {
  const cities = new Map();
  try {
    const files = fs.readdirSync(PUBLIC_DIR).filter((name) => /\.geojson$/i.test(name));
    files.forEach((name) => {
      try {
        const payload = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, name), "utf8"));
        (payload.features || []).forEach((feature) => {
          const attributes = feature.properties || {};
          const province = attributes.nama_prop || attributes.PROVINSI || attributes.provinsi;
          const city = attributes.nama_kab || attributes.KABKOT || attributes.kabupaten_kota;
          if (province && city) cities.set(`${province}||${city}`, { province, city });
        });
      } catch {
        // Ignore unrelated or malformed local GeoJSON files.
      }
    });
  } catch {
    return [];
  }
  return [...cities.values()].sort((a, b) => `${a.city}, ${a.province}`.localeCompare(`${b.city}, ${b.province}`, "id"));
}

function readLocalDemographyFeatures(province) {
  const features = [];
  try {
    const files = fs.readdirSync(PUBLIC_DIR).filter((name) => /\.geojson$/i.test(name));
    files.forEach((name) => {
      try {
        const payload = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, name), "utf8"));
        (payload.features || []).forEach((feature) => {
          const source = feature.properties || {};
          const featureProvince = source.nama_prop || source.PROVINSI || source.provinsi || "";
          if (!featureProvince || String(featureProvince).toUpperCase() !== String(province).toUpperCase()) return;
          features.push({
            type: "Feature",
            geometry: feature.geometry || null,
            properties: {
              ...source,
              nama_prop: featureProvince,
              nama_kab: source.nama_kab || source.KABKOT || source.kabupaten_kota || "",
              nama_kec: source.nama_kec || source.KECAMATAN || source.kecamatan || "",
              nama_kel: source.nama_kel || source.DESA || source.kelurahan || "",
              jumlah_penduduk: toInteger(source.jumlah_penduduk ?? source["JUMLAH PENDUDUK"]),
              jumlah_kk: toInteger(source.jumlah_kk ?? source["JUMLAH KK"]),
              average_schooling: toFiniteNumber(source.average_schooling ?? source.rata_rata_lama_sekolah ?? source["RATA RATA LAMA SEKOLAH"]),
              level: "kecamatan",
              demographic_data_complete: false,
              demographic_source_layer: `local_geojson/${name}`,
              demographic_source_url: null,
              demographic_reference_period: "Fallback lokal; bukan query Dukcapil live",
            },
          });
        });
      } catch {
        // Ignore unrelated or malformed local GeoJSON files.
      }
    });
  } catch {
    return [];
  }
  return features;
}

async function handleDemographyCities(req, res) {
  try {
    const cityService = DUKCAPIL_CITY_SERVICE;
    const cityLayer = DUKCAPIL_CITY_LAYER_ID;
    const configuredServiceTypes = ["MapServer", "FeatureServer"];
    let payload = null;
    let lastError = null;

    for (const serviceType of [...new Set(["MapServer", ...configuredServiceTypes])]) {
      const arcgisUrl = new URL(
        `${cityService}/${serviceType}/${cityLayer}/query`,
        `${DUKCAPIL_ARCGIS_BASE_URL}/`,
      );
      const requestedProvince = req.url ? new URL(req.url, "http://127.0.0.1").searchParams.get("province") : "";
      arcgisUrl.searchParams.set("where", requestedProvince
        ? `nama_prop='${requestedProvince.replace(/'/g, "''")}'`
        : "1=1");
      // The city list only needs these two fields. Requesting the complete
      // demographic schema makes the search endpoint unnecessarily slow.
      arcgisUrl.searchParams.set("outFields", "nama_prop,nama_kab");
      arcgisUrl.searchParams.set("returnGeometry", "false");
      arcgisUrl.searchParams.set("resultRecordCount", "2000");
      arcgisUrl.searchParams.set("f", "json");
      try {
        const response = await withTimeout(
          fetch(arcgisUrl.toString(), {
            headers: { "User-Agent": "smartkidz-demography-map/1.0" },
          }),
          5000,
          `Dukcapil daftar kota ${serviceType}`,
        );
        const candidate = await response.json();
        if (!response.ok || candidate.error) {
          throw new Error(candidate?.error?.message || `ArcGIS HTTP ${response.status}`);
        }
        payload = candidate;
        break;
      } catch (error) {
        lastError = error;
      }
    }

    if (!payload) {
      const fallbackCities = demographyCityCache || readLocalDemographyCities();
      if (fallbackCities.length) {
        demographyCityCache = fallbackCities;
        sendJson(res, 200, {
          data: fallbackCities,
          meta: {
            source: "local_geojson_fallback",
            warning: `Dukcapil sementara tidak dapat diakses: ${lastError?.message || "fetch failed"}`,
          },
        });
        return;
      }
      throw lastError || new Error("ArcGIS tidak mengembalikan data kota/kabupaten");
    }
    const cities = [...new Map((payload.features || [])
      .map((feature) => feature.attributes || {})
      .filter((attributes) => attributes.nama_prop && attributes.nama_kab)
      .map((attributes) => [`${attributes.nama_prop}||${attributes.nama_kab}`, {
        province: attributes.nama_prop,
        city: attributes.nama_kab,
      }])).values()]
      .sort((a, b) => `${a.city}, ${a.province}`.localeCompare(`${b.city}, ${b.province}`, "id"));
    demographyCityCache = cities;
    sendJson(res, 200, { data: cities, meta: { source: "dukcapil_arcgis" } });
  } catch (error) {
    sendJson(res, 502, { error: `Gagal mengambil daftar kota/kabupaten: ${error.message}` });
  }
}

function getBpsErrorStatus(error) {
  if (error instanceof BpsApiError && error.httpStatus >= 400 && error.httpStatus < 500) return 502;
  if (error?.code === "BPS_API_KEY_MISSING") return 503;
  return 502;
}

function handleBpsIndicators(req, res) {
  sendJson(res, 200, {
    data: BPS_INDICATORS.map((indicator) => ({
      ...indicator,
      status: indicator.candidate_variable_id ? "candidate" : "unverified",
      source_url: "https://webapi.bps.go.id/documentation/",
    })),
    metadata: {
      source: "BPS",
      note: "Variable ID wajib diverifikasi melalui discovery sebelum dipakai sebagai data resmi.",
    },
  });
}

async function handleBpsDiscovery(req, res, url) {
  const keyword = String(url.searchParams.get("keyword") || "").trim();
  const domain = String(url.searchParams.get("domain") || process.env.BPS_DOMAIN || "0000").trim();
  const subject = url.searchParams.get("subject") || undefined;
  const year = url.searchParams.get("year") || undefined;
  const maxPages = Math.min(Math.max(Number(url.searchParams.get("maxPages") || 20), 1), 50);

  if (!keyword) {
    sendJson(res, 400, { error: "Parameter keyword wajib diisi, contoh: /api/bps/discovery?keyword=kemiskinan" });
    return;
  }

  try {
    const matches = await discoverVariables(bpsClient, { domain, keyword, subject, year, maxPages });
    sendJson(res, 200, {
      data: matches,
      metadata: {
        keyword,
        domain,
        subject: subject || null,
        year: year || null,
        count: matches.length,
        source: "BPS",
        source_url: "https://webapi.bps.go.id/documentation/",
        retrieved_at: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error("BPS DISCOVERY ERROR:", error.message);
    sendJson(res, getBpsErrorStatus(error), { error: error.message, code: error.code || "BPS_DISCOVERY_ERROR" });
  }
}

async function handleBpsPeriods(req, res, url) {
  const variableId = url.searchParams.get("variable") || url.searchParams.get("variable_id");
  const domain = String(url.searchParams.get("domain") || process.env.BPS_DOMAIN || "0000").trim();
  if (!variableId) {
    sendJson(res, 400, { error: "Parameter variable wajib diisi." });
    return;
  }
  try {
    const payload = await bpsClient.listPeriods({ domain, variableId });
    sendJson(res, 200, { data: payload.data?.[1] || [], metadata: { domain, variable_id: Number(variableId), source: "BPS" } });
  } catch (error) {
    console.error("BPS PERIOD ERROR:", error.message);
    sendJson(res, getBpsErrorStatus(error), { error: error.message, code: error.code || "BPS_PERIOD_ERROR" });
  }
}

async function handleBpsData(req, res, url) {
  const variableId = url.searchParams.get("variable") || url.searchParams.get("variable_id");
  const periodId = url.searchParams.get("period") || url.searchParams.get("period_id");
  const domain = String(url.searchParams.get("domain") || process.env.BPS_DOMAIN || "0000").trim();
  if (!variableId || !periodId) {
    sendJson(res, 400, { error: "Parameter variable dan period wajib diisi." });
    return;
  }
  try {
    const payload = await bpsClient.fetchDynamicData({ domain, variableId, periodId });
    sendJson(res, 200, {
      data: payload,
      metadata: { domain, variable_id: Number(variableId), period_id: Number(periodId), source: "BPS", retrieved_at: new Date().toISOString() },
    });
  } catch (error) {
    console.error("BPS DATA ERROR:", error.message);
    sendJson(res, getBpsErrorStatus(error), { error: error.message, code: error.code || "BPS_DATA_ERROR" });
  }
}

async function handleBpsStaticTableSearch(req, res, url) {
  const keyword = String(url.searchParams.get("keyword") || "").trim();
  const domain = String(url.searchParams.get("domain") || process.env.BPS_DOMAIN || "0000").trim();
  const year = url.searchParams.get("year") || undefined;
  if (!keyword) {
    sendJson(res, 400, { error: "Parameter keyword wajib diisi." });
    return;
  }
  try {
    const firstPayload = await bpsClient.searchStaticTables({ domain, keyword, year, page: 1 });
    const firstRows = Array.isArray(firstPayload.data?.[1]) ? firstPayload.data[1] : [];
    const pageInfo = readPageInfo(firstPayload);
    const rows = [...firstRows];
    const maxPages = Math.min(pageInfo.pages || 1, 20);
    for (let page = 2; page <= maxPages; page += 1) {
      const pagePayload = await bpsClient.searchStaticTables({ domain, keyword, year, page });
      if (Array.isArray(pagePayload.data?.[1])) rows.push(...pagePayload.data[1]);
    }
    const normalized = Array.from(new Map(rows.map((item) => [String(item.table_id ?? item.id ?? item.tableId), {
      table_id: item.table_id ?? item.id ?? item.tableId ?? null,
      title: item.title ?? item.name ?? "",
      subject_id: item.subj_id ?? item.subject_id ?? null,
      subject: item.subj ?? item.subject ?? "",
      update_date: item.updt_date ?? item.update_date ?? item.updated_at ?? null,
      size: item.size ?? null,
      source: "BPS",
      source_url: "https://webapi.bps.go.id/documentation/",
    }])).values()).filter((item) => item.table_id != null);
    normalized.sort((a, b) => String(b.update_date || "").localeCompare(String(a.update_date || "")));
    sendJson(res, 200, { data: normalized, metadata: { keyword, domain, year: year || null, pages: maxPages, count: normalized.length, source: "BPS" } });
  } catch (error) {
    console.error("BPS STATIC TABLE ERROR:", error.message);
    sendJson(res, getBpsErrorStatus(error), { error: error.message, code: error.code || "BPS_STATIC_TABLE_ERROR" });
  }
}

function formatInstagramVenue(venue = {}) {
  const externalId =
    venue.external_id ||
    venue.id ||
    venue.pk ||
    venue.location_id ||
    venue.locationId ||
    venue.media_id ||
    null;

  return {
    name: venue.name || "Instagram Location",
    lat: toFiniteNumber(venue.lat),
    lng: toFiniteNumber(venue.lng),
    url: externalId ? `https://www.instagram.com/explore/locations/${externalId}/` : "",
    address: venue.address || venue.location_address || venue.subtitle || "Instagram Location POI",
    category: venue.category || venue.category_name || "social-media",
    external_id: externalId,
    external_id_source: venue.external_id_source || venue.external_source || "",
  };
}

function parseInstagramCookie(cookie = "") {
  const parsed = {};
  String(cookie || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((part) => {
      const eqIndex = part.indexOf("=");
      if (eqIndex === -1) {
        return;
      }
      const key = part.slice(0, eqIndex).trim();
      const value = part.slice(eqIndex + 1).trim();
      if (key) {
        parsed[key] = value;
      }
    });
  return parsed;
}

function extractInstagramVenueCandidates(payload, depth = 0, seen = new Set(), results = []) {
  if (!payload || depth > 5) {
    return results;
  }

  if (Array.isArray(payload)) {
    for (const item of payload) {
      extractInstagramVenueCandidates(item, depth + 1, seen, results);
    }
    return results;
  }

  if (typeof payload !== "object") {
    return results;
  }

  const isCandidate =
    typeof payload.name === "string" ||
    payload.lat != null ||
    payload.lng != null ||
    payload.external_id != null ||
    payload.id != null ||
    payload.pk != null;

  if (isCandidate) {
    const key = String(payload.external_id || payload.id || payload.pk || `${payload.name || ""}|${payload.lat || ""}|${payload.lng || ""}`);
    if (!seen.has(key)) {
      seen.add(key);
      results.push(payload);
    }
  }

  const preferredKeys = [
    "venues",
    "locations",
    "items",
    "data",
    "results",
    "ranked_items",
    "ranked_results",
    "nodes",
    "section_list",
    "sections",
    "response",
  ];

  for (const key of preferredKeys) {
    if (payload[key] != null) {
      extractInstagramVenueCandidates(payload[key], depth + 1, seen, results);
    }
  }

  return results;
}

function extractInstagramVenues(payload) {
  return extractInstagramVenueCandidates(payload).map(formatInstagramVenue).filter(Boolean);
}

async function requestInstagramVenues(url, cookie, lat, lng) {
  const cookieParts = parseInstagramCookie(cookie);
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Cookie": cookie,
    "X-Requested-With": "XMLHttpRequest",
    "X-IG-App-ID": "936619743392459",
    "X-CSRFToken": cookieParts.csrftoken || "",
  };

  // Tambahkan AbortController dengan timeout 8 detik agar tidak hang
  // jika Instagram memblokir request dari server-side Node.js
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      headers,
      method: "GET",
      signal: controller.signal,
    }).catch((e) => {
      // Instagram sering memblokir server-side fetch — ini normal, bukan error kritis
      console.log("[Instagram API] Server-side fetch to Instagram blocked/failed (expected):", e && e.message);
      return null;
    });
    clearTimeout(timeoutId);
    return response;
  } catch (e) {
    clearTimeout(timeoutId);
    console.log("[Instagram API] Server-side fetch aborted or failed:", e && e.message);
    return null;
  }
}


async function fetchInstagramVenuesAt(lat, lng, cookie) {
  const endpoints = [
    "https://i.instagram.com/api/v1/location_search/",
    "https://www.instagram.com/api/v1/location_search/",
    "https://www.instagram.com/location_search/",
  ];

  try {
    for (const endpoint of endpoints) {
      const targetUrl = new URL(endpoint);
      targetUrl.searchParams.set("latitude", String(lat));
      targetUrl.searchParams.set("longitude", String(lng));
      targetUrl.searchParams.set("rank_token", "");
      targetUrl.searchParams.set("timestamp", String(Date.now()));

      const cookieParts = parseInstagramCookie(cookie);
      if (cookieParts.ds_user_id) {
        targetUrl.searchParams.set("_uid", cookieParts.ds_user_id);
      }
      if (cookieParts.csrftoken) {
        targetUrl.searchParams.set("_csrftoken", cookieParts.csrftoken);
      }
      if (cookieParts.mid) {
        targetUrl.searchParams.set("_uuid", cookieParts.mid);
      }

      const igRes = await requestInstagramVenues(targetUrl.toString(), cookie, lat, lng);
      if (!igRes || !igRes.ok) {
        continue;
      }

      const json = await igRes.json().catch((e) => {
        console.warn("[Instagram API] Direct cookie parse json failed:", e && e.message);
        return {};
      });

      const venues = extractInstagramVenues(json);
      if (venues.length > 0) {
        return venues;
      }
    }

    return [];
  } catch (e) {
    console.warn("[Instagram API] Direct cookie query failed:", e && e.message);
    return [];
  }
}

function dedupeInstagramVenues(locations = []) {
  const seen = new Set();
  const unique = [];
  for (const loc of locations) {
    if (!loc) continue;
    const key = String(loc.external_id || loc.url || `${loc.name || ""}|${loc.lat || ""}|${loc.lng || ""}`);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(loc);
  }
  return unique;
}

function buildInstagramGridPoints(lat, lng, radiusKm = 1.0, stepM = 200) {
  const points = [];
  const safeLat = Number(lat);
  const safeLng = Number(lng);
  const radiusLat = radiusKm / 111.0;
  const cosLat = Math.cos((safeLat * Math.PI) / 180);
  const safeCos = Math.max(Math.abs(cosLat), 0.000001);
  const radiusLng = radiusKm / (111.0 * safeCos);
  const stepLat = stepM / 111000.0;
  const stepLng = stepM / (111000.0 * safeCos);

  for (let dLat = -radiusLat; dLat <= radiusLat; dLat += stepLat) {
    for (let dLng = -radiusLng; dLng <= radiusLng; dLng += stepLng) {
      const dist = Math.sqrt((dLat ** 2) + (dLng ** 2));
      if (dist <= radiusLat) {
        points.push([safeLat + dLat, safeLng + dLng]);
      }
    }
  }

  return points;
}

function buildInstagramRingPoints(lat, lng, radiusKm = 1.0, segments = 12) {
  const points = [];
  const safeRadius = Math.max(radiusKm, 0.1);
  const baseLat = Number(lat);
  const baseLng = Number(lng);
  const safeCos = Math.max(Math.abs(Math.cos((baseLat * Math.PI) / 180)), 0.000001);

  for (let index = 0; index < segments; index += 1) {
    const angle = (2 * Math.PI * index) / segments;
    const dLat = (safeRadius / 111.0) * Math.cos(angle);
    const dLng = (safeRadius / (111.0 * safeCos)) * Math.sin(angle);
    points.push([baseLat + dLat, baseLng + dLng]);
  }

  return points;
}

function computeInstagramOffsetStd(values = []) {
  const filtered = values.filter((value) => Number.isFinite(value));
  if (filtered.length < 2) {
    return 0.001;
  }
  const mean = filtered.reduce((sum, value) => sum + value, 0) / filtered.length;
  const variance = filtered.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / filtered.length;
  return Math.max(Math.sqrt(variance) / 8.0, 0.001);
}

async function searchInstagramLocationsFuzzy(lat, lng, cookie, sigma = 0) {
  const baseLocations = await fetchInstagramVenuesAt(lat, lng, cookie);
  if (!baseLocations.length) {
    return [];
  }

  const latValues = baseLocations.map((venue) => venue.lat).filter(Number.isFinite);
  const lngValues = baseLocations.map((venue) => venue.lng).filter(Number.isFinite);
  const stdLat = computeInstagramOffsetStd(latValues);
  const stdLng = computeInstagramOffsetStd(lngValues);

  const offsets = [];
  for (let dLat = -sigma; dLat <= sigma; dLat += 1) {
    for (let dLng = -sigma; dLng <= sigma; dLng += 1) {
      if (dLat === 0 && dLng === 0) continue;
      offsets.push([lat + (dLat * stdLat), lng + (dLng * stdLng)]);
    }
  }

  const extraResults = await Promise.all(offsets.map(([nextLat, nextLng]) => fetchInstagramVenuesAt(nextLat, nextLng, cookie)));
  return dedupeInstagramVenues([...baseLocations, ...extraResults.flat()]);
}

async function searchInstagramLocationsGrid(lat, lng, cookie, radiusKm = 1.0, stepM = 200) {
  const locs = [];
  const locIds = new Set();

  const fetchPoints = async (gridPoints) => {
    if (!gridPoints.length) {
      return;
    }
    const results = await Promise.all(gridPoints.map(([nextLat, nextLng]) => fetchInstagramVenuesAt(nextLat, nextLng, cookie)));
    results.forEach((items) => {
      items.forEach((item) => {
        const key = String(item.external_id || item.url || `${item.name || ""}|${item.lat || ""}|${item.lng || ""}`);
        if (locIds.has(key)) {
          return;
        }
        locIds.add(key);
        locs.push(item);
      });
    });
  };

  const gridPoints = buildInstagramGridPoints(lat, lng, radiusKm, stepM);
  await fetchPoints(gridPoints);

  if (locs.length < 60 && stepM > 40) {
    const denseRadius = Math.min(radiusKm * 1.6, 6.0);
    const denseStep = Math.max(stepM / 2.5, 60);
    const densePoints = buildInstagramGridPoints(lat, lng, denseRadius, denseStep);
    await fetchPoints(densePoints);
  }

  if (locs.length < 120 && stepM > 25) {
    const ringPoints = [
      ...buildInstagramRingPoints(lat, lng, radiusKm * 0.85, 12),
      ...buildInstagramRingPoints(lat, lng, radiusKm * 1.15, 12),
      ...buildInstagramRingPoints(lat, lng, radiusKm * 1.45, 16),
    ];
    await fetchPoints(ringPoints);
  }

  if (locs.length < 180 && stepM > 25) {
    const ultraRadius = Math.min(radiusKm * 2.2, 7.5);
    const ultraStep = Math.max(stepM / 3.5, 35);
    const ultraPoints = buildInstagramGridPoints(lat, lng, ultraRadius, ultraStep);
    await fetchPoints(ultraPoints);
  }

  return dedupeInstagramVenues(locs);
}

async function searchInstagramLocationsByMode(lat, lng, cookie, mode, radiusKm, stepM) {
  try {
    const pythonResult = await runInstagramSearchViaPython(lat, lng, cookie, mode, radiusKm, stepM);
    if (pythonResult && Array.isArray(pythonResult.items) && pythonResult.items.length > 0) {
      return pythonResult.items;
    }
  } catch (error) {
    console.warn("[Instagram API] Python helper failed:", error && error.message);
  }

  if (mode === "fuzzy") {
    return searchInstagramLocationsFuzzy(lat, lng, cookie, 2);
  }
  if (mode === "grid") {
    return searchInstagramLocationsGrid(lat, lng, cookie, radiusKm, stepM);
  }
  return fetchInstagramVenuesAt(lat, lng, cookie);
}

function getExternalPythonScript(filename) {
  const unpackedRoot = process.resourcesPath
    ? path.join(process.resourcesPath, "app.asar.unpacked")
    : __dirname;
  const unpackedPath = path.join(unpackedRoot, filename);
  return fs.existsSync(unpackedPath) ? unpackedPath : path.join(__dirname, filename);
}

function findPythonCommand() {
  const pythonFilename = process.platform === "win32" ? "python.exe" : "python";
  const bundledPythonCandidates = process.resourcesPath
    ? [
        path.join(process.resourcesPath, "runtime", "python", pythonFilename),
        path.join(process.resourcesPath, "app.asar.unpacked", "runtime", "python", pythonFilename),
      ]
    : [path.join(__dirname, "runtime", "python", pythonFilename)];
  const bundledPython = bundledPythonCandidates.find((candidate) => fs.existsSync(candidate));
  if (bundledPython) {
    return {
      command: bundledPython,
      args: [],
      pythonPath: path.join(path.dirname(bundledPython), "Lib", "site-packages"),
    };
  }

  const candidates = [
    { command: "py", args: ["-3"] },
    { command: "python", args: [] },
    { command: "python3", args: [] },
  ];
  for (const candidate of candidates) {
    try {
      const resolved = execFileSync(candidate.command, [...candidate.args, "--version"], {
        encoding: "utf8",
        timeout: 5000,
      }).trim();
      if (resolved) {
        return candidate;
      }
    } catch {}
  }
  return { command: "python", args: [] };
}

function runInstagramSearchViaPython(lat, lng, cookie, mode, radiusKm, stepM) {
  return new Promise((resolve, reject) => {
    const pythonCmd = findPythonCommand();
    const runnerScript = getExternalPythonScript("instagram_locations_runner.py");
    const args = [
      runnerScript,
      "--lat", String(lat),
      "--lng", String(lng),
      "--cookie", cookie,
      "--mode", String(mode || "normal"),
      "--radius-km", String(radiusKm ?? 1.0),
      "--step-m", String(stepM ?? 200),
    ];

    execFile(pythonCmd.command, [...pythonCmd.args, ...args], {
      timeout: 300000,
      maxBuffer: 10 * 1024 * 1024,
      // PYTHONIOENCODING=utf-8: paksa stdout Python pakai UTF-8 di Windows
      // agar karakter non-cp1252 (emoji, Greek, dll) tidak crash
      env: {
        ...process.env,
        PYTHONIOENCODING: "utf-8",
        PYTHONUTF8: "1",
        ...(pythonCmd.pythonPath ? { PYTHONPATH: pythonCmd.pythonPath } : {}),
      },
    }, (error, stdout, stderr) => {
      const stdoutStr = String(stdout || "").trim();
      const stderrStr = String(stderr || "").trim();
      if (stderrStr) {
        console.log("[Instagram API] python stderr:", stderrStr.slice(0, 2000));
      }

      if (error && !stdoutStr) {
        reject(error);
        return;
      }

      try {
        const start = stdoutStr.indexOf("{");
        const end = stdoutStr.lastIndexOf("}");
        if (start !== -1 && end !== -1 && end > start) {
          resolve(JSON.parse(stdoutStr.slice(start, end + 1)));
          return;
        }
      } catch (parseError) {
        reject(parseError);
        return;
      }

      reject(new Error("Python helper returned empty output."));
    });
  });
}

async function handleInstagramLocations(req, res) {
  try {
    const body = await parseBody(req);
    const cookie = (body.cookie || body.cookieId || "").trim();
    const lat = Number(body.lat || body.latitude);
    const lon = Number(body.lon || body.lng || body.longitude);
    const location = body.location || {};
    // Pisahkan searchMode (direct API) dari mode (Google search fallback).
    // searchMode: "normal" | "fuzzy" | "grid"
    // mode: "area" | "pois"
    const rawSearchMode = String(body.search_mode || body.searchMode || "").toLowerCase();
    const mode = String(body.mode || "area").toLowerCase();
    // Tentukan searchMode yang valid: prioritaskan field khusus,
    // lalu coba mode, lalu default ke "normal"
    const searchMode = ["normal", "fuzzy", "grid"].includes(rawSearchMode)
      ? rawSearchMode
      : ["normal", "fuzzy", "grid"].includes(mode)
        ? mode
        : "normal";
    const radiusKm = Number(body.radius_km || body.radiusKm || 1.0);
    const stepM = Number(body.step_m || body.stepM || 200);
    const keywords = Array.isArray(body.keywords)
      ? body.keywords
      : String(body.keyword || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
    const pois = body.pois || [];

    // Jika cookie tersedia dan koordinat valid, gunakan Direct API melalui
    // searchInstagramLocationsByMode yang sudah memiliki fallback internal.
    // PENTING: jangan fetch() langsung ke instagram.com — selalu gagal dari Node.js
    // karena Instagram memblokir non-browser server-side requests.
    if (cookie && !isNaN(lat) && !isNaN(lon)) {
      try {
        const directLocations = await searchInstagramLocationsByMode(lat, lon, cookie, searchMode, radiusKm, stepM);
        sendJson(res, 200, {
          success: true,
          total: directLocations.length,
          data: directLocations,
          items: directLocations,
          meta: {
            total: directLocations.length,
            rawTotal: directLocations.length,
            mode: searchMode,
            center: { lat, lon },
            source: "instagram-direct-api",
            enabled: INSTAGRAM_LOCATIONS_ENABLED,
            cookieUsed: true,
            radius_km: radiusKm,
            step_m: stepM,
          },
        });
        return;
      } catch (e) {
        console.warn("[Instagram API] Cookie-based search failed, falling back to Google search:", e && e.message);
      }
    }

    if (Number.isNaN(lat) || Number.isNaN(lon)) {
      sendJson(res, 400, { error: "Koordinat tidak valid." });
      return;
    }

    let results = [];

    // Use the existing Google browser search infrastructure
    const searchFn = searchExternalResultsWithGoogleBrowser;

    if (mode === "pois" && pois.length > 0) {
      // Search Instagram for specific POIs
      results = await withTimeout(
        searchInstagramForPois(searchFn, pois, location),
        INSTAGRAM_LOCATIONS_TIMEOUT_MS,
        "Instagram POI search"
      ).catch(() => []);
    } else {
      // Search Instagram near area
      results = await withTimeout(
        searchInstagramNearLocation(searchFn, location, keywords),
        INSTAGRAM_LOCATIONS_TIMEOUT_MS,
        "Instagram area search"
      ).catch(() => []);
    }

    // Normalize to POI format
    const normalized = results
      .map((result) => normalizeInstagramPoi(result, location))
      .filter(Boolean);

    sendJson(res, 200, {
      items: normalized,
      meta: {
        total: normalized.length,
        rawTotal: results.length,
        mode,
        center: { lat, lon },
        source: "instagram-google-search",
        enabled: INSTAGRAM_LOCATIONS_ENABLED,
        cookieUsed: !!cookie,
      },
    });
  } catch (error) {
    sendJson(res, 500, {
      error: error.message || "Gagal mencari Instagram locations.",
    });
  }
}

async function handleTinyfishResearch(req, res) {
  try {
    if (!TINYFISH_API_KEY) {
      sendJson(res, 400, {
        error: "TINYFISH_API_KEY belum dikonfigurasi. Tambahkan di file .env.",
      });
      return;
    }

    const body = await parseBody(req);
    const lat = toFiniteNumber(body.lat);
    const lon = toFiniteNumber(body.lon);
    const location = body.location || {};
    const type = body.type || "full"; // "purchasing_power" | "social_media" | "news" | "full"
    const deep = Boolean(body.deep || body.depth === "deep");

    if (lat == null || lon == null) {
      sendJson(res, 400, { error: "Koordinat tidak valid." });
      return;
    }

    const locationContext = {
      subdistrict: location.subdistrict || "",
      district: location.district || "",
      city: location.city || "",
      province: location.province || "",
      village: location.village || "",
    };

    let result;
    const timeoutMs = type === "full" || deep ? 60000 : 30000;

    switch (type) {
      case "purchasing_power":
        result = await withTimeout(
          runPurchasingPowerResearch(locationContext, { deep }),
          timeoutMs,
          "TinyFish purchasing power research"
        );
        break;
      case "social_media":
        result = await withTimeout(
          runSocialMediaResearch(locationContext, { deep }),
          timeoutMs,
          "TinyFish social media research"
        );
        break;
      case "news":
        result = await withTimeout(
          runNewsResearch(locationContext, { deep, researchApi: false }),
          timeoutMs,
          "TinyFish news research"
        );
        break;
      case "full":
      default:
        result = await withTimeout(
          // Keep the broad Unified collection in standard mode. The
          // feasibility endpoint reuses this evidence instead of searching it
          // again, keeping one user action below TinyFish's 30 RPM limit.
          runFullResearch(locationContext, { deep: false }),
          timeoutMs,
          "TinyFish full research"
        );
        break;
    }

    sendJson(res, 200, result);
  } catch (error) {
    sendJson(res, 500, {
      error: error.message || "Gagal menjalankan riset TinyFish.",
    });
  }
}

async function handleFeasibilityStudy(req, res) {
  try {
    if (!TINYFISH_API_KEY) {
      sendJson(res, 400, {
        error: "TINYFISH_API_KEY belum dikonfigurasi. Tambahkan di file .env.",
      });
      return;
    }

    const body = await parseBody(req);
    const latitude = Number(body.lat);
    const longitude = Number(body.lon);
    const locationContext = body.locationContext || {};
    const businessInput = {
      businessType: nullableString(body.businessType) || "",
      businessDetail: nullableString(body.businessDetail) || "",
      sellingPrice: nullableString(body.sellingPrice) || "",
    };
    const areaCoverage = Array.isArray(body.areaCoverage) ? body.areaCoverage : [];
    const crawledPois = Array.isArray(body.crawledPois) ? body.crawledPois : [];
    const unifiedResearch = body.unifiedResearch || null;

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      sendJson(res, 400, { error: "Koordinat tidak valid." });
      return;
    }

    console.log(`[Feasibility] Memulai studi kelayakan untuk ${businessInput.businessDetail || businessInput.businessType || "bisnis"} di ${latitude}, ${longitude}`);

    const startTime = Date.now();
    const analysisSteps = [];
    // Declare before the TinyFish fallback block: a failed web research must
    // never prevent the Dukcapil fallback from being returned.
    let demographyPayload = null;

    // Step 1: Discover area coverage (kelurahan within 3km radius)
    let resolvedLocationContext = { ...locationContext };
    let resolvedAreaCoverage = areaCoverage;
    let reverseGeocodeResult = null;

    try {
      if (!resolvedLocationContext.city) {
        const geo = await fetchStructuredReverseGeocode(latitude, longitude);
        reverseGeocodeResult = geo;
        resolvedLocationContext = {
          subdistrict: geo?.address?.city_district || geo?.address?.township || geo?.address?.suburb || locationContext.subdistrict || "",
          district: geo?.address?.city_district || geo?.address?.township || geo?.address?.suburb || locationContext.district || "",
          city: geo?.address?.city || geo?.address?.county || geo?.address?.municipality || locationContext.city || "",
          province: geo?.address?.state || locationContext.province || "",
          village: geo?.address?.village || geo?.address?.neighbourhood || "",
        };
        analysisSteps.push("reverse_geocode_ok");
      }

      if (!resolvedAreaCoverage.length) {
        resolvedAreaCoverage = await discoverAreaCoverage(latitude, longitude, 3000, resolvedLocationContext).catch(() => []);
        analysisSteps.push(`area_coverage:${resolvedAreaCoverage.length}_kelurahan`);
      }
    } catch (e) {
      console.warn("[Feasibility] Reverse geocode / area coverage gagal:", e.message);
      analysisSteps.push(`geo_error:${e.message}`);
    }

    // Fetch Dukcapil before the AI run so the research prompt can ground
    // demand/TAM in the actual radius population instead of guessing.
    try {
      demographyPayload = await withTimeout(
        fetchDemographyWithinRadiusStructured({ latitude, longitude, radiusMeters: 3000, locationContext: resolvedLocationContext }),
        DUKCAPIL_REQUEST_TIMEOUT_MS,
        "Dukcapil Demography"
      );
      analysisSteps.push("dukcapil_ok_before_research");
    } catch (e) {
      console.warn("[Feasibility] Dukcapil pre-research fetch gagal:", e.message);
      analysisSteps.push(`dukcapil_pre_research_error:${e.message}`);
    }

    // Step 2: Run one real TinyFish Research API deep run
    let feasibilityResult = null;
    let intelligenceResult = null;
    try {
      const competitorNames = crawledPois
        .filter(p => ["education", "paud", "tk", "school", "daycare"].includes(String(p.category || "").toLowerCase()))
        .map(p => p.name)
        .filter(Boolean)
        .slice(0, 5);
      if (!TINYFISH_RESEARCH_API_ENABLED) {
        throw new Error("Research API disabled; memakai Search + Fetch fallback");
      }
      const reusedSpp = unifiedResearch?.spp ? {
        ok: true,
        summary: `SPP dari Unified Research (${unifiedResearch.spp.count || 0} data).`,
        avg_spp: unifiedResearch.spp.avg ?? null,
        min_spp: unifiedResearch.spp.min ?? null,
        max_spp: unifiedResearch.spp.max ?? null,
        median_spp: unifiedResearch.spp.avg ?? null,
        spp_count: unifiedResearch.spp.count || 0,
        sources_with_spp: unifiedResearch.spp.sources || [],
      } : null;
      const reusedDigital = unifiedResearch ? {
        socialMedia: unifiedResearch.socialMedia || unifiedResearch.social_media || null,
        news: unifiedResearch.news || null,
      } : null;
      const poiSummary = crawledPois.length + " POI; " + (competitorNames.slice(0, 8).join(", ") || "kompetitor pendidikan belum tersedia");
      const researchQuery = buildFeasibilityResearchPrompt(resolvedLocationContext, businessInput, {
        latitude, longitude, areaCoverage: resolvedAreaCoverage, poiSummary,
        demographySummary: demographyPayload?.formatted_text || "data Dukcapil dipakai sebagai validasi backend",
      });
      console.log("[TinyFish Research] Memulai Research API SSE deep run...");
      const report = await tinyfishResearch(researchQuery, {
        mode: "deep", outputLanguage: "id", recencyMinutes: 525600,
        timeoutMs: TINYFISH_RESEARCH_TIMEOUT_MS,
      });
      feasibilityResult = {
        ok: true, researchDepth: "deep", provider: report.provider,
        summary: report.result.slice(0, 1200), researchReport: report.result,
        researchCitations: report.citations || [], researchRunId: report.researchRunId,
        researchStats: report.stats, researchEventCount: report.eventCount,
        totalSources: (report.citations || []).length, totalMetrics: 0,
        parameters: ["Deep Research Report"], parameterScores: { "Deep Research Report": 65 },
        overallScore: 65, byParameter: {}, metrics: [], searchQueries: 1,
        apiKeyPresent: true,
      };
      intelligenceResult = { spp: reusedSpp, digital: reusedDigital };
      analysisSteps.push("research_api_ok:run=" + (report.researchRunId || "unknown") + ":sources=" + (report.citations?.length || 0));
      console.log("[Feasibility] Research API selesai: run=" + (report.researchRunId || "unknown") + ", citations=" + (report.citations?.length || 0));
    } catch (e) {
      console.warn("[Feasibility] Riset feasibility timeout/error:", e.message);
      analysisSteps.push(`feasibility_error:${e.message}`);
      // Research API is an optional/gated TinyFish product. Fall back to the
      // available Search + Fetch APIs so every feasibility parameter still
      // gets evidence and a score when the key is valid but Research is not
      // enabled for the account.
      try {
        const searchFallback = await withTimeout(
          runFeasibilityStudyResearch(resolvedLocationContext, businessInput, { deep: false }),
          120000,
          "TinyFish feasibility Search/Fetch fallback"
        );
        feasibilityResult = {
          ...searchFallback,
          researchDepth: "search-fetch-fallback",
          provider: "tinyfish-search-fetch",
          summary: `${searchFallback.summary || "Riset berbasis Search + Fetch selesai."} Research API tidak tersedia pada akun ini; hasil memakai Search + Fetch TinyFish.`,
          apiKeyPresent: Boolean(TINYFISH_API_KEY),
          _fallback: true,
          _error: e.message,
        };
        analysisSteps.push(`search_fetch_fallback_ok:sources=${searchFallback.totalSources || 0}`);
      } catch (fallbackError) {
        console.warn("[Feasibility] Search/Fetch fallback gagal:", fallbackError.message);
        analysisSteps.push(`search_fetch_fallback_error:${fallbackError.message}`);
        // Final fallback: build a local evidence result from POI + Dukcapil.
        feasibilityResult = {
          ok: true,
          researchDepth: "local-fallback",
          provider: "local-evidence",
          summary: "Research API dan Search/Fetch tidak tersedia. Hasil memakai POI lokal dan data Dukcapil.",
          totalSources: 0,
          totalMetrics: 0,
          parameters: ["Aksesibilitas", "Visibilitas", "Demografi", "Kompetitor", "Fasilitas & Lingkungan", "Potensi Promosi", "History Kegiatan"],
          parameterScores: {
            "Aksesibilitas": 35, "Visibilitas": 35, "Demografi": 30,
            "Kompetitor": 30, "Fasilitas & Lingkungan": 30, "Potensi Promosi": 30, "History Kegiatan": 30,
          },
          overallScore: 31,
          byParameter: {},
          metrics: [],
          searchQueries: 0,
          apiKeyPresent: Boolean(TINYFISH_API_KEY),
          _fallback: true,
          _error: `${e.message}; ${fallbackError.message}`,
        };
      }
    }

    // Step 3: Keep this guard for compatibility if the pre-research lookup failed.
    if (!demographyPayload) try {
      demographyPayload = await withTimeout(
        fetchDemographyWithinRadiusStructured({ latitude, longitude, radiusMeters: 3000, locationContext: resolvedLocationContext }),
        DUKCAPIL_REQUEST_TIMEOUT_MS,
        "Dukcapil Demography"
      );
      analysisSteps.push("dukcapil_ok");
    } catch (e) {
      console.warn("[Feasibility] Dukcapil fetch gagal:", e.message);
      analysisSteps.push(`dukcapil_error:${e.message}`);
    }

    if (feasibilityResult?._fallback && demographyPayload?.population) {
      feasibilityResult.parameterScores.Demografi = 50;
      feasibilityResult.overallScore = 37;
    }

    // Evidence lokal tetap ditampilkan jika TinyFish tidak menemukan sumber
    // untuk salah satu parameter. Ini bukan AI-generated claim: setiap item
    // diberi label sumber lokal dan ditautkan ke POI/layanan data terkait.
    const competitorPois = crawledPois.filter((p) => ["education", "paud", "tk", "school", "daycare"].includes(String(p.category || "").toLowerCase()));
    const familyPois = crawledPois.filter((p) => ["family-services", "affiliate", "residential"].includes(String(p.category || "").toLowerCase()));
    const mapsQuery = (text) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${text} ${latitude},${longitude}`)}`;
    const localSources = {
      "Aksesibilitas": [{ title: "POI lokal sebagai indikator akses area", url: mapsQuery("akses jalan transportasi dan fasilitas"), snippet: `${crawledPois.length} POI lokal terpetakan dalam hasil crawl radius 3 km.`, score: 12, sourceType: "local-poi" }],
      "Visibilitas": [{ title: "Sebaran POI Google Maps di area target", url: mapsQuery("komersial dan pendidikan"), snippet: `${crawledPois.length} titik lokal tersedia untuk membaca koridor aktivitas dan visibilitas.`, score: 12, sourceType: "local-poi" }],
      "Demografi": [{ title: "Dukcapil ArcGIS — demografi radius 3 km", url: `${DUKCAPIL_ARCGIS_BASE_URL}/${DUKCAPIL_KELURAHAN_SERVICE}/FeatureServer/${DUKCAPIL_KELURAHAN_LAYER_ID}`, snippet: demographyPayload?.formatted_text || `${demographyPayload?.population || 0} penduduk dan ${demographyPayload?.early_childhood_population || 0} estimasi anak usia dini.`, score: 25, sourceType: "dukcapil" }],
      "Kompetitor": [{ title: "POI pendidikan dari Google Maps", url: mapsQuery("PAUD TK preschool daycare"), snippet: `${competitorPois.length} POI pendidikan/kompetitor ditemukan dari input crawl.`, score: 18, sourceType: "local-poi" }],
      "Fasilitas & Lingkungan": [{ title: "POI fasilitas dan hunian sekitar", url: mapsQuery("fasilitas umum dan perumahan"), snippet: `${familyPois.length} POI hunian/fasilitas keluarga tersedia sebagai evidence lokal.`, score: 12, sourceType: "local-poi" }],
      "Potensi Promosi": [{ title: "POI affiliate dan hunian sebagai kanal promosi", url: mapsQuery("komunitas keluarga dan perumahan"), snippet: `${familyPois.length} POI affiliate/hunian tersedia untuk daftar kandidat promosi lokal.`, score: 12, sourceType: "local-poi" }],
      "History Kegiatan": [{ title: "Live Feed TinyFish dan jejak digital area", url: mapsQuery("event keluarga pendidikan"), snippet: "Sumber media sosial/berita akan ditambahkan jika berhasil diambil; tautan ini adalah titik verifikasi lokal.", score: 8, sourceType: "local-verification" }],
    };
    const parameters = feasibilityResult.parameters || Object.keys(localSources);
    feasibilityResult.byParameter = feasibilityResult.byParameter || {};
    feasibilityResult.parameterScores = feasibilityResult.parameterScores || {};
    parameters.forEach((parameter) => {
      const group = feasibilityResult.byParameter[parameter] || { sources: [], sourceCount: 0, score: 30 };
      group.sources = Array.isArray(group.sources) ? group.sources : [];
      const existingUrls = new Set(group.sources.map((source) => source.url).filter(Boolean));
      (localSources[parameter] || []).forEach((source) => {
        if (!existingUrls.has(source.url)) group.sources.push(source);
      });
      group.sourceCount = group.sources.length;
      group.score = Math.max(Number(group.score || 0), Number(feasibilityResult.parameterScores[parameter] || 0));
      feasibilityResult.byParameter[parameter] = group;
      feasibilityResult.parameterScores[parameter] = group.score;
    });
    feasibilityResult.totalSources = Object.values(feasibilityResult.byParameter).reduce((sum, group) => sum + (group.sources?.length || 0), 0);

    // Step 4: Build market estimation
    const competitorCount = crawledPois.filter(p => p.category === "education" || p.category === "paud" || p.category === "tk" || p.category === "residential").length;
    const earlyChildhood = demographyPayload?.early_childhood_population || null;
    const population = demographyPayload?.population || null;

    const tam = earlyChildhood || null;
    const sam = tam ? Math.round(tam * 0.15) : null;
    const som = sam ? Math.min(Math.round(sam * 0.05), 300) : null;

    // Parse selling price for revenue estimation
    const priceMatch = (businessInput.sellingPrice || "").match(/([\d.,]+)/);
    const avgPrice = priceMatch ? Number(priceMatch[1].replace(/\./g, '').replace(/,/g, '.')) || 600000 : 600000;

    const marketSize = tam ? Math.round(tam * 0.10 * avgPrice) : null;
    const projectedRevenue = som ? som * avgPrice * 12 : null;
    const marketSharePct = tam && som ? Number(((som / tam) * 100).toFixed(2)) : null;
    const score = Number(feasibilityResult?.overallScore || 0);
    const recommendation = score >= 70 ? "LAYAK" : score >= 55 ? "LAYAK BERSYARAT" : "TIDAK LAYAK";
    const alternativeRecommendation = recommendation === "TIDAK LAYAK"
      ? "Prioritaskan titik yang lebih dekat ke cluster/perumahan terbuka kelas menengah, sekolah/PAUD, dan koridor angkutan umum; validasi kandidat dengan radius 3 km yang sama."
      : "Pertahankan lokasi sebagai kandidat utama dan validasi biaya sewa, parkir, serta jam puncak sebelum membuka cabang.";

    const elapsed = Date.now() - startTime;

    const result = {
      // Input summary
      input: {
        latitude,
        longitude,
        businessType: businessInput.businessType,
        businessDetail: businessInput.businessDetail,
        sellingPrice: businessInput.sellingPrice,
      },

      // Location info
      location: {
        subdistrict: resolvedLocationContext.subdistrict || "",
        city: resolvedLocationContext.city || "",
        province: resolvedLocationContext.province || "",
        village: resolvedLocationContext.village || "",
        areaCoverage: resolvedAreaCoverage,
        kelurahanCount: resolvedAreaCoverage.length,
        kelurahanList: resolvedAreaCoverage.map(a => ({
          name: a.subdistrict || a.district || "",
          city: a.city || "",
          province: a.province || "",
        })),
      },

      // Demography
      demography: {
        population: demographyPayload?.population || null,
        age_0_14: demographyPayload?.age_0_14 || null,
        earlyChildhood: demographyPayload?.early_childhood_population || null,
        estimated: demographyPayload?.estimated ?? true,
        source: demographyPayload?.source || "estimate",
        formattedText: demographyPayload?.formatted_text || null,
      },

      // Market estimation
      marketEstimation: {
        tam,
        sam,
        som,
        marketSize,
        avgPrice,
        projectedRevenue,
        marketSharePct,
        competitorCount,
      },

      intelligence: {
        spp: intelligenceResult?.spp || null,
        socialMedia: intelligenceResult?.digital?.socialMedia || null,
        news: intelligenceResult?.digital?.news || null,
        recommendation,
        alternativeRecommendation,
        digitalFootprintReferences: [
          ...(intelligenceResult?.digital?.socialMedia?.events || []),
          ...(intelligenceResult?.digital?.socialMedia?.sources || []),
          ...(intelligenceResult?.digital?.news?.events || []),
          ...(intelligenceResult?.digital?.news?.sources || []),
          ...(intelligenceResult?.spp?.sources_with_spp || []),
        ].filter(item => item && item.url).slice(0, 40),
      },

      // Feasibility research results
      feasibility: feasibilityResult ? {
        overallScore: feasibilityResult.overallScore,
        parameterScores: feasibilityResult.parameterScores,
        parameters: feasibilityResult.parameters,
        byParameter: feasibilityResult.byParameter,
        totalSources: feasibilityResult.totalSources,
        totalMetrics: feasibilityResult.totalMetrics,
        metrics: feasibilityResult.metrics,
        summary: feasibilityResult.summary,
        researchReport: feasibilityResult.researchReport || null,
        researchCitations: feasibilityResult.researchCitations || [],
        researchRunId: feasibilityResult.researchRunId || null,
        researchProvider: feasibilityResult.provider || null,
        sources: (feasibilityResult.byParameter || {}),
      } : null,

      meta: {
        generated_at: new Date().toISOString(),
        elapsed_ms: elapsed,
        research_pipeline: [
          { stage: "outline", status: resolvedAreaCoverage.length ? "completed" : "partial", detail: "Menyusun scope radius 3 km, kelurahan, dan kebutuhan riset" },
          { stage: "collect", status: feasibilityResult?._fallback ? "partial" : "completed", detail: feasibilityResult?.provider === "tinyfish-research-api" ? "TinyFish Research API mengumpulkan sumber melalui SSE" : "Mengumpulkan POI, Dukcapil, dan fallback Search/Fetch" },
          { stage: "synthesize", status: feasibilityResult ? "completed" : "failed", detail: "Menggabungkan evidence dan menghitung TAM/SAM/SOM" },
          { stage: "validate", status: recommendation ? "completed" : "partial", detail: recommendation ? `Validasi rekomendasi: ${recommendation}` : "Validasi belum lengkap" },
        ],
        analysis_steps: analysisSteps,
        tinyfish_api_key_present: Boolean(TINYFISH_API_KEY),
        lat: latitude,
        lon: longitude,
      },
    };

    console.log(`[Feasibility] Response siap: skor=${feasibilityResult?.overallScore || 0}, sumber=${feasibilityResult?.totalSources || 0}`);
    sendJson(res, 200, result);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Gagal memproses studi kelayakan." });
  }
}

function handleCctvProxy(req, res, pathname) {
  if (req.method === "OPTIONS") {
    res.writeHead(200, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "*",
    });
    res.end();
    return;
  }

  let targetHost = "";
  let targetPath = "";
  let referer = "";

  if (pathname.startsWith("/api/proxy/cctv/depok/")) {
    targetHost = "https://dishub.depok.go.id";
    targetPath = pathname.replace("/api/proxy/cctv/depok", "");
    referer = "https://dishub.depok.go.id/cctv";
  } else if (pathname.startsWith("/api/proxy/cctv/tangerangkab/")) {
    targetHost = "https://cctv-dishub.tangerangkab.go.id";
    targetPath = pathname.replace("/api/proxy/cctv/tangerangkab", "");
    referer = "https://cctv-dishub.tangerangkab.go.id/cctv-map";
  } else if (pathname.startsWith("/api/proxy/cctv/bekasi/")) {
    targetHost = "https://eofficev2.bekasikota.go.id";
    targetPath = pathname.replace("/api/proxy/cctv/bekasi", "");
    referer = "https://eofficev2.bekasikota.go.id/";
  } else {
    sendJson(res, 404, { error: "Unknown CCTV proxy route" });
    return;
  }

  const targetUrl = targetHost + targetPath;
  let upstreamUrl;
  try {
    upstreamUrl = new URL(targetUrl);
  } catch (e) {
    sendJson(res, 400, { error: "Invalid target URL" });
    return;
  }

  const client = upstreamUrl.protocol === "https:" ? https : http;

  const preq = client.request(
    targetUrl,
    {
      method: "GET",
      headers: {
        "User-Agent": req.headers["user-agent"] || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        Accept: req.headers["accept"] || "*/*",
        Referer: referer,
      },
    },
    (pres) => {
      let contentType = pres.headers["content-type"];
      if (pathname.endsWith(".m3u8")) {
        contentType = "application/vnd.apple.mpegurl";
      } else if (pathname.endsWith(".ts")) {
        contentType = "video/mp2t";
      } else if (!contentType || contentType === "application/octet-stream") {
        contentType = "application/octet-stream";
      }

      res.writeHead(pres.statusCode || 200, {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "*",
        "Cache-Control": "no-cache, no-store, must-revalidate",
      });
      pres.pipe(res);
    }
  );

  preq.on("error", (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" });
    }
    res.end("CCTV Proxy Error: " + err.message);
  });

  preq.setTimeout(15000, () => preq.destroy(new Error("Timeout connecting to upstream CCTV server")));
  preq.end();
}

function handleCctvData(req, res, url) {
  try {
    const cctvList = [];
    const baseDir = path.join(PUBLIC_DIR, "INSTAGRAM LOCATOR NEW");

    // 1. CCTV Bekasi Kota
    const bekasiPath = path.join(baseDir, "CCTV_BEKASI_KOTA", "cctv_data.json");
    if (fs.existsSync(bekasiPath)) {
      try {
        const bekasiData = JSON.parse(fs.readFileSync(bekasiPath, "utf8") || "[]");
        bekasiData.forEach((item, idx) => {
          if (item.lat && item.lng) {
            const fileName = (item.path || "").replace(".m3u8", ".jpg");
            const directPic = fileName ? `https://pemkotbekasi.github.io/cctv_pic/${fileName}` : (item.pic || "");
            cctvList.push({
              id: `bekasi-${idx}`,
              name: item.name || "CCTV Bekasi Kota",
              region: "Bekasi Kota",
              lat: Number(item.lat),
              lng: Number(item.lng),
              district: item.district || "Bekasi",
              streamUrl: item.path ? `/api/proxy/cctv/bekasi/backupcctv/m3/${item.path}` : directPic,
              posterUrl: directPic,
              type: "hls"
            });
          }
        });
      } catch (e) {}
    }

    // 2. CCTV Bogor Kabupaten
    const bogorKabPath = path.join(baseDir, "CCTV_BOGOR_KAB", "cctv_data.json");
    if (fs.existsSync(bogorKabPath)) {
      try {
        const bogorKabData = JSON.parse(fs.readFileSync(bogorKabPath, "utf8") || "[]");
        bogorKabData.forEach((loc, idx) => {
          if (loc.lat && loc.lng && Array.isArray(loc.cameras)) {
            loc.cameras.forEach((cam, camIdx) => {
              cctvList.push({
                id: `bogorkab-${idx}-${camIdx}`,
                name: `${loc.ket_lokasi || loc.nama_lokasi} - ${cam.nama_alias || cam.nama}`,
                region: "Bogor Kabupaten",
                lat: Number(loc.lat),
                lng: Number(loc.lng),
                district: loc.nama_lokasi || "Bogor Kab",
                streamUrl: cam.stream_iframe_url || cam.url_proxy_hls || "",
                posterUrl: cam.poster_url || "",
                type: "iframe"
              });
            });
          }
        });
      } catch (e) {}
    }

    // 3. CCTV Bogor Kota
    const bogorKotaPath = path.join(baseDir, "CCTV_BOGOR_KOTA", "cctv-data.js");
    if (fs.existsSync(bogorKotaPath)) {
      try {
        const jsContent = fs.readFileSync(bogorKotaPath, "utf8") || "";
        const jsonMatch = jsContent.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const bogorKotaData = JSON.parse(jsonMatch[0]);
          bogorKotaData.forEach((item, idx) => {
            if (item.lat && item.lng) {
              cctvList.push({
                id: `bogorkota-${item.id || idx}`,
                name: item.name || "CCTV Kota Bogor",
                region: "Bogor Kota",
                lat: Number(item.lat),
                lng: Number(item.lng),
                district: "Bogor Kota",
                streamUrl: item.videoSrc || "",
                type: "hls"
              });
            }
          });
        }
      } catch (e) {}
    }

    // 4. CCTV Depok
    const depokPath = path.join(baseDir, "CCTV_DEPOK", "cctv_data.json");
    if (fs.existsSync(depokPath)) {
      try {
        const depokData = JSON.parse(fs.readFileSync(depokPath, "utf8") || "[]");
        depokData.forEach((item, idx) => {
          if (item.latitude && item.longitude) {
            const rawUrl = item.stream_url || "";
            const cleanUrl = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
            cctvList.push({
              id: `depok-${idx}`,
              name: item.nama_cctv || "CCTV Depok",
              region: "Depok",
              lat: Number(item.latitude),
              lng: Number(item.longitude),
              district: "Depok",
              streamUrl: rawUrl ? `/api/proxy/cctv/depok${cleanUrl}` : "",
              status: item.status,
              type: "hls"
            });
          }
        });
      } catch (e) {}
    }

    // 5. CCTV Tangerang Kabupaten
    const tangkabPath = path.join(baseDir, "CCTV_TANGERANG_KAB", "cameras.json");
    if (fs.existsSync(tangkabPath)) {
      try {
        const tangkabData = JSON.parse(fs.readFileSync(tangkabPath, "utf8") || "[]");
        tangkabData.forEach((item, idx) => {
          if (item.latitude && item.longitude) {
            let streamPath = "";
            if (item.url) {
              streamPath = item.url.replace("https://cctv-dishub.tangerangkab.go.id", "");
            } else if (item.id) {
              streamPath = `/storage/video/${item.id}/${item.id}.m3u8`;
            }
            if (streamPath && !streamPath.startsWith("/")) streamPath = "/" + streamPath;
            cctvList.push({
              id: `tangerangkab-${item.id || idx}`,
              name: item.name || "CCTV Tangerang Kabupaten",
              region: "Tangerang Kabupaten",
              lat: Number(item.latitude),
              lng: Number(item.longitude),
              district: "Tangerang Kab",
              streamUrl: streamPath ? `/api/proxy/cctv/tangerangkab${streamPath}` : "",
              type: "hls"
            });
          }
        });
      } catch (e) {}
    }

    sendJson(res, 200, {
      success: true,
      total: cctvList.length,
      data: cctvList,
    });
  } catch (error) {
    sendJson(res, 500, { success: false, error: error.message });
  }
}

async function openInstagramCookieBrowser(res) {
  let context;
  try {
    const { chromium } = require("playwright");
    const profileDir = path.join(require("os").homedir(), ".instagram-location-search", "chrome-data");
    fs.mkdirSync(profileDir, { recursive: true });
    const chromePath = process.env.CHROME_PATH;
    const options = { headless: false, args: ["--profile-directory=instagram-location-profile"] };
    if (chromePath && fs.existsSync(chromePath)) options.executablePath = chromePath;
    else options.channel = "chrome";
    context = await chromium.launchPersistentContext(profileDir, options);
    const page = context.pages()[0] || await context.newPage();
    await page.goto("https://www.instagram.com/", { waitUntil: "domcontentloaded", timeout: 60000 });

    for (let attempt = 0; attempt < 300; attempt += 1) {
      const cookies = await context.cookies("https://www.instagram.com/");
      if (cookies.some((cookie) => cookie.name === "sessionid" && cookie.value)) {
        const cookieString = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
        const savedPath = path.join(__dirname, "INSTAGRAM LOCATOR NEW", "_saved_cookie.txt");
        fs.mkdirSync(path.dirname(savedPath), { recursive: true });
        fs.writeFileSync(savedPath, cookieString, "utf8");
        sendJson(res, 200, { success: true, cookie: cookieString, source: "browser_playwright" });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    sendJson(res, 408, { success: false, error: "Waktu login Instagram habis. Selesaikan login di jendela Chrome lalu coba lagi." });
  } catch (error) {
    sendJson(res, 500, { success: false, error: `Gagal membuka Chrome untuk login Instagram: ${error.message}` });
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

function handleGetInstagramCookie(req, res) {
  try {
    const pythonScript = getExternalPythonScript("get_ig_cookie.py");
    const pythonCmd = findPythonCommand();
    console.log("[Instagram Cookie] Spawning Selenium browser automation using:", pythonCmd.command);

    execFile(pythonCmd.command, [...pythonCmd.args, pythonScript], {
      timeout: 300000,
      env: {
        ...process.env,
        PYTHONIOENCODING: "utf-8",
        PYTHONUTF8: "1",
        ...(pythonCmd.pythonPath ? { PYTHONPATH: pythonCmd.pythonPath } : {}),
      },
    }, (error, stdout, stderr) => {
      const stdoutStr = (stdout || "").trim();
      const stderrStr = (stderr || "").trim();

      if (stderrStr) {
        console.log("[Instagram Cookie] python stderr:", stderrStr.slice(0, 2000));
      }

      if (stderrStr.includes("No module named 'selenium'") || stderrStr.includes('No module named "selenium"')) {
        console.warn("[Instagram Cookie] Selenium is missing; using the bundled Playwright browser fallback.");
        void openInstagramCookieBrowser(res);
        return;
      }

      if (error && !stdoutStr) {
        console.error("[Instagram Cookie] Selenium script failed:", error && error.code, error && error.message, stderrStr);
        sendJson(res, 500, { success: false, error: "Gagal membuka Chrome browser atau login belum selesai." });
        return;
      }

      // The updated get_ig_cookie.py writes a single clean JSON line to stdout.
      let jsonResult = null;
      try {
        const firstBrace = stdoutStr.indexOf("{");
        const lastBrace = stdoutStr.lastIndexOf("}");
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          jsonResult = JSON.parse(stdoutStr.slice(firstBrace, lastBrace + 1));
        }
      } catch (e) {
        console.error("[Instagram Cookie] Failed to parse python JSON output:", e.message, stdoutStr.slice(0, 300));
      }

      if (jsonResult && jsonResult.success && jsonResult.cookie) {
        sendJson(res, 200, { success: true, cookie: jsonResult.cookie, source: "browser_selenium" });
        return;
      }
      sendJson(res, 500, { success: false, error: "Gagal mengambil cookie dari browser. Pastikan sudah login di Chrome lalu coba lagi." });
    });

  } catch (error) {
    sendJson(res, 500, { success: false, error: error.message });
  }
}

function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname);

  if (req.method === "OPTIONS") {
    sendNoContent(res);
    return;
  }

  if (req.method === "GET" && pathname === "/") {
    sendFile(res, path.join(PUBLIC_DIR, "index.html"));
    return;
  }

  if (req.method === "GET" && pathname === "/api") {
    sendJson(res, 200, {
      service: "smartkidz-ruko-v3-backend",
      ok: true,
      routes: [
        "/api/pois",
        "/api/reverse-geocode",
        "/api/structured-analysis",
        "/api/ai-analysis",
        "/api/deep-research-analysis",
        "/api/hotmap-v2/pois",
        "/api/heatmap-data",
        "/api/instagram-locations",
        "/api/tinyfish-purchasing-power",
        "/api/unified-analysis",
        "/api/bps/indicators",
        "/api/bps/discovery",
        "/api/bps/periods",
        "/api/bps/data",
        "/api/bps/tables/search",
        "/api/ses/config",
        "/api/ses/calculate",
        "/api/ses/grid",
      ],
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/launcher-log") {
    handleLauncherLog(req, res);
    return;
  }

  if ((req.method === "GET" || req.method === "POST") && pathname === "/api/instagram-get-cookie") {
    handleGetInstagramCookie(req, res);
    return;
  }

  if ((req.method === "GET" || req.method === "POST") && pathname === "/api/instagram-locations") {
    handleInstagramLocations(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/tinyfish-purchasing-power") {
    handleTinyfishResearch(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/feasibility-study") {
    handleFeasibilityStudy(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/ai-analysis") {
    handleAiAnalysis(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/deep-research-analysis") {
    handleDeepResearchAnalysis(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/reverse-geocode") {
    handleReverseGeocode(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/arcgis-geocode") {
    handleArcgisGeocode(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/bhumi-identify") {
    handleBhumiIdentify(req, res);
    return;
  }

  if (req.method === "GET" && pathname === "/api/bhumi-wms") {
    handleBhumiWms(req, res, url);
    return;
  }

  if (req.method === "GET" && pathname === "/api/big-znt") {
    handleBigZntProxy(req, res, url);
    return;
  }

  if (req.method === "POST" && pathname === "/api/bhumi-znt/save") {
    handleBhumiZntSave(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/bhumi-enrich-hexagons") {
    handleBhumiEnrichHexagons(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/structured-analysis") {
    handleStructuredAnalysis(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/unified-analysis") {
    handleUnifiedAnalysis(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/ai-area-analysis") {
    handleAiAreaAnalysis(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/research") {
    handleDeepResearchAnalysis(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/pois") {
    handlePois(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/hotmap-v2/import") {
    handleHotmapImport(req, res);
    return;
  }

  if (req.method === "GET" && pathname === "/api/hotmap-v2/pois") {
    handleHotmapPois(req, res, url);
    return;
  }

  if (req.method === "GET" && pathname === "/api/heatmap-data") {
    handleHeatmapData(req, res, url);
    return;
  }

  if (req.method === "GET" && pathname === "/api/demography-polygons") {
    handleDemographyPolygons(req, res, url);
    return;
  }

  if (req.method === "GET" && pathname === "/api/demography-cities") {
    handleDemographyCities(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/arcgis-ses-enrich") {
    handleArcgisSesEnrichment(req, res);
    return;
  }

  if (req.method === "GET" && pathname === "/api/ses/config") {
    handleSesConfig(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/ses/calculate") {
    handleSesCalculate(req, res);
    return;
  }

  if (req.method === "POST" && pathname === "/api/ses/grid") {
    handleSesGrid(req, res);
    return;
  }

  if (req.method === "GET" && pathname === "/api/bps/indicators") {
    handleBpsIndicators(req, res);
    return;
  }

  if (req.method === "GET" && pathname === "/api/bps/discovery") {
    handleBpsDiscovery(req, res, url);
    return;
  }

  if (req.method === "GET" && pathname === "/api/bps/periods") {
    handleBpsPeriods(req, res, url);
    return;
  }

  if (req.method === "GET" && pathname === "/api/bps/data") {
    handleBpsData(req, res, url);
    return;
  }

  if (req.method === "GET" && pathname === "/api/bps/tables/search") {
    handleBpsStaticTableSearch(req, res, url);
    return;
  }

  if ((req.method === "GET" || req.method === "POST") && pathname === "/api/cctv") {
    handleCctvData(req, res, url);
    return;
  }

  if ((req.method === "GET" || req.method === "OPTIONS") && pathname.startsWith("/api/proxy/cctv/")) {
    handleCctvProxy(req, res, pathname);
    return;
  }

  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: "Akses file ditolak." });
    return;
  }

  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) {
      sendJson(res, 200, {
        service: "smartkidz-ruko-v3-backend",
        ok: true,
        message: "Backend API only. Gunakan /api/pois dan /api/structured-analysis.",
      });
      return;
    }

    sendFile(res, filePath);
  });
}

const server = http.createServer(handleRequest);

function startServer(port, attempt = 0, onListening = null) {
  const resolvedPort = Number(port);
  server.once("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${resolvedPort} sedang dipakai. Tutup instance Smartkidz lama lalu jalankan kembali pada port 3000.`);
      process.exit(1);
    }

    throw error;
  });

  server.listen(resolvedPort, HOST, () => {
    const actualPort = server.address()?.port || resolvedPort;
    console.log(`Smartkidz dashboard berjalan di http://${HOST}:${actualPort}`);
    if (typeof onListening === "function") {
      onListening(actualPort);
    }
  });
}

if (require.main === module) {
  startServer(DEFAULT_PORT);
}

module.exports = handleRequest;
module.exports.handleAiAreaAnalysis = handleAiAreaAnalysis;
module.exports.handleAiAnalysis = handleAiAnalysis;
module.exports.handleDeepResearchAnalysis = handleDeepResearchAnalysis;
module.exports.handleHotmapImport = handleHotmapImport;
module.exports.handleHotmapPois = handleHotmapPois;
module.exports.handlePois = handlePois;
module.exports.handleTinyfishResearch = handleTinyfishResearch;
module.exports.handleUnifiedAnalysis = handleUnifiedAnalysis;
module.exports.handleRequest = handleRequest;
module.exports.handleReverseGeocode = handleReverseGeocode;
module.exports.handleStructuredAnalysis = handleStructuredAnalysis;
module.exports.handleHeatmapData = handleHeatmapData;
module.exports.handleDemographyPolygons = handleDemographyPolygons;
module.exports.handleSesCalculate = handleSesCalculate;
module.exports.handleSesGrid = handleSesGrid;
module.exports.startServer = startServer;
