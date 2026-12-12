const DEFAULT_CENTER = { lat: -6.171296275285527, lon: 106.68302278968127 };
// Launcher dapat memilih port dinamis ketika 3000 sedang digunakan. Gunakan
// origin halaman aktif supaya request POI/AI selalu menuju server yang benar.
const API_BASE = window.__POI_API_BASE__ || (
  window.location.protocol === "file:"
    ? "http://127.0.0.1:3000"
    : window.location.origin
);

const form = document.getElementById("search-form");
const hardResetButtonEl = document.getElementById("hard-reset-button");
const statusBox = document.getElementById("status-box");
const streetNameEl = document.getElementById("street-name");
const districtNameEl = document.getElementById("district-name");
const cityNameEl = document.getElementById("city-name");
const poiTotalEl = document.getElementById("poi-total");
const positiveScoreEl = document.getElementById("positive-score");
const riskScoreEl = document.getElementById("risk-score");

async function hardResetApplication() {
  if (hardResetButtonEl) {
    hardResetButtonEl.disabled = true;
    hardResetButtonEl.title = "Sedang membersihkan aplikasi...";
  }
  try { window.localStorage.clear(); } catch {}
  try { window.sessionStorage.clear(); } catch {}
  try {
    if (window.caches) {
      const cacheNames = await window.caches.keys();
      await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
    }
  } catch {}
  const separator = window.location.href.includes("?") ? "&" : "?";
  window.location.replace(`${window.location.href.split("#")[0]}${separator}hard_reset=${Date.now()}`);
}

hardResetButtonEl?.addEventListener("click", hardResetApplication);
const residentialBreakdownBody = document.getElementById("residential-breakdown-body");
const educationBreakdownBody = document.getElementById("education-breakdown-body");
const affiliateBreakdownBody = document.getElementById("affiliate-breakdown-body");
const summaryBox = document.getElementById("summary-box");
const deepResearchBox = document.getElementById("deep-research-box");
const poiSourceBox = document.getElementById("poi-source-box");
const researchSourceBox = document.getElementById("research-source-box");
const supportingPoiEl = document.getElementById("supporting-poi");
const riskPoiEl = document.getElementById("risk-poi");
const poiEvidencePanelEl = document.getElementById("poi-evidence-panel");
const supportingPoiVisibleEl = document.getElementById("supporting-poi-visible");
const riskPoiVisibleEl = document.getElementById("risk-poi-visible");
const analysisStatusBanner = document.getElementById("analysis-status-banner");
const unifiedAnalysisBtn = document.getElementById("unified-analysis-button");
const unifiedLoadingEl = document.getElementById("unified-loading");
const unifiedLoadingText = document.getElementById("unified-loading-text");
const structuredResultsEl = document.getElementById("structured-results");
const deepResearchResultsEl = document.getElementById("deep-research-results");
const socialNewsResultsEl = document.getElementById("social-news-results");
const tinyfishStatusEl = document.getElementById("tinyfish-status");
const litellmStatusEl = document.getElementById("litellm-status");
const manualStatusEl = document.getElementById("manual-status");
const aiAnalysisResultsEl = document.getElementById("ai-analysis-results");
const resultsPaginationEl = document.getElementById("results-pagination");
const resultsPaginationInfoEl = document.getElementById("results-pagination-info");
const resultsPrevBtn = document.getElementById("results-prev");
const resultsNextBtn = document.getElementById("results-next");
const aiAreaLoadingEl = document.getElementById("ai-area-loading");
const aiAreaResultsEl = document.getElementById("ai-area-results");
const aiAreaStatusEl = document.getElementById("ai-area-status");
const topDistrictsEl = document.getElementById("top-districts");
const opportunitySnapshotEl = document.getElementById("opportunity-snapshot");
const summaryCardEls = Array.from(document.querySelectorAll("#summary-cards .summary-card strong"));
const resultsBody = document.getElementById("results-body");
const useMyLocationBtn = document.getElementById("use-my-location");
const downloadPdfBtn = document.getElementById("download-pdf");
const downloadPoiXlsBtn = document.getElementById("download-poi-xls");
const generateFsdBtn = document.getElementById("generate-fsd");
const fsdDialog = document.getElementById("fsd-dialog");
const fsdForm = document.getElementById("fsd-form");
const fsdSaveStatus = document.getElementById("fsd-save-status");
const cancelProcessBtn = document.getElementById("cancel-process");
const coordinatesInput = document.getElementById("coordinates");
const addressSearchEl = document.getElementById("address-search");
const arcgisGeocodeBtnEl = document.getElementById("arcgis-geocode-btn");
const arcgisGeocodeStatusEl = document.getElementById("arcgis-geocode-status");
const poiSourceInput = document.getElementById("poi-source");
const activityLogEl = document.getElementById("activity-log");
const mapLoadingEl = document.getElementById("map-loading");
const analysisLoadingEl = document.getElementById("analysis-loading");
const tableLoadingEl = document.getElementById("table-loading");
const loadingPillEl = document.getElementById("loading-pill");

let loadingHeartbeat = null;
let loadingStartedAt = 0;
let activeController = null;
let isProcessing = false;
let currentMapContext = null;
let latestBasePois = [];
let latestHotmapPois = [];
let hotmapPollTimer = null;
let latestPoiMeta = {};
let latestAiSummary = {
  suitabilityLabel: "",
  analysis: "",
  recommendation: "",
};
let latestDeepResearchSummary = {
  headline: "",
  accessibility: "",
  demography: "",
  marketNeed: "",
  facilitiesEnvironment: "",
  promotionPartnership: "",
  digitalFootprint: "",
  digitalFootprintExamples: [],
  digitalFootprintReferences: [],
  sourceDetails: [],
  marketSizeShare: "",
  implication: "",
  sourcesUsed: [],
};
let latestShortlist = [];
let currentResultsPage = 1;
const RESULTS_PER_PAGE = 8;
let latestStructuredAnalysis = null;
let latestAnalysisContext = null;
let latestAnalysisFallbackContext = null;
// Hasil studi kelayakan terakhir. Harus dideklarasikan sebelum submit handler
// agar response backend dapat disimpan lalu dirender ke drawer Analisa/News.
let latestFeasibilityResult = null;
let shortlistReady = false;

// Diadaptasi dari pola workflow RISET AI, dengan 20 tahap analisis terperinci
// mencakup crawler, geocoding, demografi Dukcapil, riset web AI, dan keputusan.
const RESEARCH_WORKFLOW_STEPS = [
  ["Validasi input lokasi & parameter cabang", "Memeriksa koordinat target, radius layanan 3 km, dan tipe bisnis."],
  ["Reverse geocoding & pemetaan hierarki administrasi", "Menentukan nama jalan, kelurahan, kecamatan, kota, dan provinsi."],
  ["Pemetaan catchment area & kelurahan penyangga", "Menyusun zona kelurahan utama dan penyangga dalam radius 3 km."],
  ["Crawl POI Google Maps & anchor point", "Mengumpulkan fasilitas umum, pemukiman, sekolah, dan anchor point."],
  ["Normalisasi data POI, kategori, & koordinat", "Merapikan kategori POI, jarak, rating, serta sinyal peluang & risiko."],
  ["Pengolahan baseline Dukcapil & populasi total", "Membaca data demografi Dukcapil untuk populasi total dan usia target."],
  ["Estimasi populasi anak usia 2-7 tahun", "Menghitung rasio anak usia dini sebagai baseline calon konsumen."],
  ["Pemetaan sebaran kompetitor Bimba, PAUD, TK", "Menelaah jumlah, sebaran, dan positioning kompetitor Bimba & TK."],
  ["Analisis kepadatan & jarak pesaing terdekat", "Mengukur tingkat persaingan dan jarak ke kompetitor terdekat."],
  ["Riset web SPP & estimasi biaya pendidikan", "Mengumpulkan sinyal harga SPP lokal dari hasil pencarian web AI."],
  ["Riset indikator daya beli & UMK lokal", "Menilai tingkat pengeluaran, UMK kota, dan kemampuan belanja warga."],
  ["Memindai percakapan media sosial & parenting", "Mencari tren parenting, grup warga, dan komunitas keluarga lokal."],
  ["Monitoring berita lokal & kegiatan event anak", "Mencari berita event, lomba anak, dan aktivitas keluarga di radius target."],
  ["Identifikasi perumahan & kanal promosi", "Mendeteksi perumahan cluster, sekolah mitra, dan titik promosi offline."],
  ["Validasi evidence, tautan sumber, & digital footprint", "Memverifikasi keabsahan link referensi, citations, dan sinyal digital."],
  ["Kalkulasi TAM (Total Addressable Market)", "Menghitung batas maksimum pasar potensial anak usia dini."],
  ["Kalkulasi SAM & SOM (Target & Revenue)", "Menilai pasar terlayani (SAM), target siswa 3 tahun (SOM), & simulasi revenue."],
  ["Skoring multi-dimensi kelayakan (0-100)", "Menilai skor Aksesibilitas, Visibilitas, Demografi, & Persaingan."],
  ["Evaluasi matriks risiko & mitigasi lokasi", "Menganalisis risiko utama lokasi dan rekomendasi strategi mitigasi."],
  ["Menerbitkan Laporan AI & Intelligence Feed", "Rekomendasi final GO/NO GO, visualisasi hasil, & feed news live."]
];
let researchWorkflowState = { active: false, current: 0, error: null, initialized: false, timer: null };

function renderResearchWorkflow() {
  const hosts = document.querySelectorAll(".research-workflow-host");
  const { active, current, error, initialized } = researchWorkflowState;
  const total = RESEARCH_WORKFLOW_STEPS.length;
  const completed = active ? current : (error ? Math.max(0, current - 1) : total);
  const countLabel = error
    ? `${completed} / ${total} TERHENTI`
    : active
    ? `${Math.min(current, total)} / ${total} TAHAP`
    : initialized
    ? `${total} / ${total} SELESAI`
    : `0 / ${total} TAHAP`;

  const rows = RESEARCH_WORKFLOW_STEPS.map(([title, detail], index) => {
    const step = index + 1;
    const isError = error && step === current;
    const isActive = active && step === current;
    const isDone = step < current || (!active && !error && initialized);
    const state = isError ? "GAGAL" : isActive ? "MEMPROSES" : isDone ? "SELESAI" : "MENUNGGU";
    return `<div class="research-workflow-step${isActive ? " is-active" : ""}${isDone ? " is-done" : ""}${isError ? " is-error" : ""}"><span class="research-workflow-step-no">${String(step).padStart(2, "0")}</span><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail)}</small></div><span class="research-workflow-state">${state}</span></div>`;
  }).join("");

  hosts.forEach((host) => {
    host.innerHTML = `<section class="research-workflow"><div class="research-workflow-header"><div><div class="research-workflow-kicker">SMART FINDER RESEARCH WORKFLOW</div><h4>${total} tahap analisa lokasi terperinci</h4></div><span class="research-workflow-count">${countLabel}</span></div><div class="research-workflow-list">${rows}</div></section>`;
  });
}

function startResearchWorkflow() {
  if (researchWorkflowState.timer) clearInterval(researchWorkflowState.timer);
  researchWorkflowState = { active: true, current: 1, error: null, initialized: true, timer: null };
  renderResearchWorkflow();

  researchWorkflowState.timer = setInterval(() => {
    if (!researchWorkflowState.active) {
      clearInterval(researchWorkflowState.timer);
      return;
    }
    if (researchWorkflowState.current < RESEARCH_WORKFLOW_STEPS.length - 1) {
      researchWorkflowState.current += 1;
      renderResearchWorkflow();
    }
  }, 1200);
}

function advanceResearchWorkflow(step) {
  if (!researchWorkflowState.active) return;
  const targetStep = Math.min(Math.max(step, 1), RESEARCH_WORKFLOW_STEPS.length);
  if (targetStep > researchWorkflowState.current) {
    researchWorkflowState.current = targetStep;
    renderResearchWorkflow();
  }
}

function completeResearchWorkflow() {
  if (researchWorkflowState.timer) clearInterval(researchWorkflowState.timer);
  researchWorkflowState = { active: false, current: RESEARCH_WORKFLOW_STEPS.length, error: null, initialized: true, timer: null };
  renderResearchWorkflow();
}

function failResearchWorkflow(step) {
  if (researchWorkflowState.timer) clearInterval(researchWorkflowState.timer);
  researchWorkflowState = { active: false, current: Math.min(Math.max(step, 1), RESEARCH_WORKFLOW_STEPS.length), error: true, initialized: true, timer: null };
  renderResearchWorkflow();
}

// === MAPLIBRE GL JS MAP INSTANCE ===
// Map instance diinisialisasi di index.html (window.maplibreMap)
// Kita referensi dari window untuk konsistensi dengan index.html
let map = null; // akan diset saat DOM ready
let poiGeoJsonSource = null;
let centerMarkerLayer = null;
let radiusLayerAdded = false;
let mapLayersAdded = false;
let poiMapEventsBound = false;

// Default radius circle configuration
const DEFAULT_RADIUS_KM = 3;
const RADIUS_COLOR = '#f59e0b'; // emas
let poiLayerEnabled = false;
let instagramLayerEnabled = false;

function isDrawerOpen(drawerId) {
  return Boolean(document.getElementById(drawerId)?.classList.contains("open"));
}

function setSidebarToggleState(selector, enabled, onLabel, offLabel, onTitle, offTitle) {
  const buttons = document.querySelectorAll(selector);
  buttons.forEach((button) => {
    button.classList.toggle("active", enabled);
    button.setAttribute("aria-pressed", enabled ? "true" : "false");
    button.textContent = enabled ? onLabel : offLabel;
    button.title = enabled ? onTitle : offTitle;
  });
}

function updateNotificationBadge(badgeId, show) {
  const badge = document.getElementById(badgeId);
  if (!badge) return;
  badge.classList.toggle("hidden", !show);
}

function syncPoiToggleUi() {
  setSidebarToggleState(
    '.layer-poi',
    poiLayerEnabled,
    "ON",
    "OFF",
    "Nonaktifkan POI",
    "Aktifkan POI",
  );
}

function syncInstagramToggleUi() {
  setSidebarToggleState(
    '.layer-instagram',
    instagramLayerEnabled,
    "ON",
    "OFF",
    "Nonaktifkan Instagram Locator",
    "Aktifkan Instagram Locator",
  );

  const statusBadge = document.getElementById("ig-layer-status");
  if (statusBadge) {
    if (instagramLayerEnabled) {
      statusBadge.textContent = "AKTIF";
      statusBadge.style.background = "rgba(214, 36, 159, 0.25)";
      statusBadge.style.color = "#f472b6";
      statusBadge.style.borderColor = "#d6249f";
    } else {
      statusBadge.textContent = "NONAKTIF";
      statusBadge.style.background = "rgba(148, 163, 184, 0.2)";
      statusBadge.style.color = "#94a3b8";
      statusBadge.style.borderColor = "rgba(255,255,255,0.2)";
    }
  }
}

function setLayerVisibility(layerId, enabled) {
  const mbMap = getMaplibreMap();
  if (!mbMap || !mbMap.getLayer(layerId)) return;
  try {
    mbMap.setLayoutProperty(layerId, "visibility", enabled ? "visible" : "none");
  } catch (error) {
    console.warn(`Failed to set visibility for ${layerId}:`, error);
  }
}

function syncPoiLayerVisibility() {
  const mbMap = getMaplibreMap();
  if (mbMap && (!mbMap.isStyleLoaded || mbMap.isStyleLoaded())) {
    // Toggle bisa diklik sesaat setelah ganti style, ketika layer custom belum
    // dibuat ulang. Pastikan layer tersedia sebelum mengubah visibility.
    ensureMapLayers();
  } else if (mbMap && typeof mbMap.once === "function") {
    // Terapkan ulang setelah style selesai dimuat agar klik toggle tidak hilang.
    mbMap.once("style.load", syncPoiLayerVisibility);
  }
  setLayerVisibility("poi-markers-layer", poiLayerEnabled);
  syncPoiToggleUi();
}

function syncInstagramLayerVisibility() {
  setLayerVisibility("ig-locations-layer", instagramLayerEnabled);
  syncInstagramToggleUi();
}

function syncShortlistNotification() {
  updateNotificationBadge("shortlist-notification-badge", shortlistReady && !isDrawerOpen("drawer-shortlist"));
}

function setPoiLayerVisible(enabled) {
  poiLayerEnabled = Boolean(enabled);
  syncPoiLayerVisibility();
}

function setInstagramLayerVisible(enabled) {
  instagramLayerEnabled = Boolean(enabled);
  syncInstagramLayerVisibility();
}

window.setPoiLayerVisible = setPoiLayerVisible;
window.setInstagramLayerVisible = setInstagramLayerVisible;
window.togglePoiLayer = function togglePoiLayer() {
  setPoiLayerVisible(!poiLayerEnabled);
};
window.toggleInstagramLayer = function toggleInstagramLayer() {
  setInstagramLayerVisible(!instagramLayerEnabled);
};
window.refreshLayerNotifications = function refreshLayerNotifications() {
  syncPoiToggleUi();
  syncInstagramToggleUi();
  syncShortlistNotification();
};

function getMaplibreMap() {
  // Dapatkan instance maplibre dari window (diinisialisasi di index.html)
  if (window.maplibreMap) {
    return window.maplibreMap;
  }
  // Fallback: tunggu sebentar
  return null;
}

function waitForMap(callback, maxWaitMs = 10000, intervalMs = 100) {
  const startTime = Date.now();
  const check = setInterval(() => {
    if (window.maplibreMap && (!window.maplibreMap.isStyleLoaded || window.maplibreMap.isStyleLoaded())) {
      clearInterval(check);
      callback(window.maplibreMap);
    } else if (Date.now() - startTime > maxWaitMs) {
      clearInterval(check);
      console.warn('MapLibre map not ready after timeout');
    }
  }, intervalMs);
}

function setStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.style.background = isError ? "rgba(159, 45, 45, 0.12)" : "rgba(15, 118, 110, 0.08)";
  statusBox.style.color = isError ? "#9f2d2d" : "#0b5c55";
}

function getTimestampLabel() {
  return new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function appendActivityLog(message, emphasis = "") {
  const item = document.createElement("li");
  item.innerHTML = `<strong>${escapeHtml(getTimestampLabel())}</strong> ${escapeHtml(message)}`;
  if (emphasis === "error") {
    item.style.color = "#9f2d2d";
  }
  if (emphasis === "success") {
    item.style.color = "#1d6b3a";
  }
  activityLogEl.prepend(item);

  while (activityLogEl.children.length > 18) {
    activityLogEl.removeChild(activityLogEl.lastChild);
  }
}

async function loadLauncherLog() {
  if (!activityLogEl) return;
  try {
    const response = await fetch(`${API_BASE}/api/launcher-log`, { cache: "no-store" });
    if (!response.ok) return;
    const logText = await response.text();
    const lines = logText.split(/\r?\n/).filter(Boolean).slice(-20);
    if (!lines.length) return;
    lines.forEach((line) => {
      const emphasis = /ERROR|WARNING/i.test(line) ? "error" : "";
      appendActivityLog(`Launcher: ${line}`, emphasis);
    });
  } catch {
    // Server log is optional; the main app remains usable if it is unavailable.
  }
}

function setLoadingState(active, panels = { map: true, analysis: true, table: true }) {
  if (active) {
    loadingStartedAt = Date.now();
    mapLoadingEl.classList.toggle("hidden", !panels.map);
    analysisLoadingEl.classList.toggle("hidden", !panels.analysis);
    tableLoadingEl.classList.toggle("hidden", !panels.table);
    loadingPillEl.classList.remove("hidden");

    if (loadingHeartbeat) {
      clearInterval(loadingHeartbeat);
    }

    loadingHeartbeat = setInterval(() => {
      const elapsedSeconds = Math.max(1, Math.round((Date.now() - loadingStartedAt) / 1000));
      appendActivityLog(`Proses masih berjalan (${elapsedSeconds} detik). Sistem sedang menunggu crawl atau analisa backend selesai.`);
    }, 10000);
    return;
  }

  mapLoadingEl.classList.add("hidden");
  analysisLoadingEl.classList.add("hidden");
  tableLoadingEl.classList.add("hidden");
  loadingPillEl.classList.add("hidden");
  if (loadingHeartbeat) {
    clearInterval(loadingHeartbeat);
    loadingHeartbeat = null;
  }
}

function setResearchLoading(active, phase = "Menyiapkan riset AI area...") {
  const feed = document.getElementById("news-feed-list");
  if (active) {
    if (feasibilityStatusEl) {
      feasibilityStatusEl.textContent = "Riset AI berjalan...";
      feasibilityStatusEl.classList.add("is-loading");
    }
    if (feasibilityResultsEl) {
      feasibilityResultsEl.innerHTML = `<div class="research-loading-card"><span class="research-spinner"></span><div><strong>Riset Studi Kelayakan sedang berjalan</strong><p>${escapeHtml(phase)}</p><small>POI sudah selesai. Sistem sedang menyelesaikan Dukcapil, TinyFish, SPP, media sosial, berita, dan rekomendasi.</small></div></div>`;
    }
    if (feed) {
      feed.innerHTML = `<div id="news-research-workflow" class="research-workflow-host"></div><article class="news-item research-loading-card"><span class="research-spinner"></span><div><h4>News & Intelligence Live Feed sedang dikumpulkan</h4><p>${escapeHtml(phase)}</p><small>Feed akan diperbarui otomatis setelah seluruh batch riset selesai. Sumber yang tersedia sebagian tetap akan ditampilkan.</small></div></article>`;
    }
    renderResearchWorkflow();
    return;
  }
  feasibilityStatusEl?.classList.remove("is-loading");
}

function syncActionButtons() {
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = isProcessing;
  useMyLocationBtn.disabled = isProcessing;
  // PDF boleh diunduh begitu titik analisa siap; riset lanjutan bisa tetap berjalan.
  downloadPdfBtn.disabled = !currentMapContext;
  if (generateFsdBtn) generateFsdBtn.disabled = !currentMapContext;
  if (downloadPoiXlsBtn) {
    downloadPoiXlsBtn.disabled = isProcessing || !latestBasePois.length;
  }
  cancelProcessBtn.disabled = !isProcessing;
  if (unifiedAnalysisBtn) {
    unifiedAnalysisBtn.disabled = isProcessing || !latestAnalysisContext;
  }
}

function downloadPoiXls() {
  if (!latestBasePois.length) {
    setStatus("Belum ada hasil crawl POI yang bisa diunduh.", true);
    return;
  }
  if (!window.XLSX) {
    setStatus("Library XLS belum siap. Muat ulang halaman lalu coba lagi.", true);
    return;
  }

  const categoryGroups = new Map();
  latestBasePois.forEach((poi) => {
    const category = poi.categoryLabel || poi.category || "Lainnya";
    if (!categoryGroups.has(category)) categoryGroups.set(category, []);
    categoryGroups.get(category).push(poi);
  });

  const getReviewCount = (poi) => getPoiReviewCount(poi);
  const toExportRow = (poi, index) => ({
    No: index + 1,
    "Nama POI": poi.name || "",
    Kategori: poi.categoryLabel || poi.category || "Lainnya",
    Rating: poi.tags?.rating || "",
    "Jumlah Review": getReviewCount(poi),
    Alamat: poi.tags?.address || "",
    Kecamatan: poi.tags?.search_area_subdistrict || "",
    Kota: poi.tags?.search_area_city || "",
    Telepon: poi.tags?.phone || "",
    Website: poi.tags?.website || "",
    "Link Google Maps": poi.tags?.maps_link || poi.tags?.header_link_raw || "",
    Latitude: poi.lat ?? "",
    Longitude: poi.lon ?? "",
    Keyword: poi.tags?.keyword || poi.tags?.query || "",
    "Area Crawl": poi.tags?.search_area_label || "",
    Sumber: getPoiSourceLabel(poi.source),
  });

  const workbook = XLSX.utils.book_new();
  const usedSheetNames = new Set();
  Array.from(categoryGroups.entries())
    .sort(([left], [right]) => left.localeCompare(right, "id"))
    .forEach(([category, categoryPois]) => {
      const sortedPois = [...categoryPois].sort((left, right) => {
        const reviewDiff = getReviewCount(right) - getReviewCount(left);
        return reviewDiff || String(left.name || "").localeCompare(String(right.name || ""), "id");
      });
      const rows = sortedPois.map(toExportRow);
      const worksheet = XLSX.utils.json_to_sheet(rows);
      worksheet["!cols"] = [
        { wch: 6 }, { wch: 32 }, { wch: 24 }, { wch: 10 }, { wch: 15 },
        { wch: 42 }, { wch: 20 }, { wch: 20 }, { wch: 18 }, { wch: 32 },
        { wch: 48 }, { wch: 13 }, { wch: 13 }, { wch: 28 }, { wch: 30 }, { wch: 20 },
      ];
      const baseSheetName = String(category).replace(/[\\/?*\[\]:]/g, " ").trim().slice(0, 31) || "Lainnya";
      let sheetName = baseSheetName;
      let suffix = 2;
      while (usedSheetNames.has(sheetName)) {
        sheetName = `${baseSheetName.slice(0, 28)} (${suffix++})`;
      }
      usedSheetNames.add(sheetName);
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    });

  const datePart = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `POI_Smart_Finder_${datePart}.xls`, { bookType: "biff8" });
  setStatus(`File XLS berhasil dibuat: ${latestBasePois.length} POI dalam ${categoryGroups.size} kategori.`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeHtml(text = "") {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(text = "") {
  return escapeHtml(text).replaceAll("`", "&#096;");
}

function renderAnalysisDropdown(title, bodyHtml) {
  if (!aiAnalysisResultsEl) {
    return;
  }

  aiAnalysisResultsEl.innerHTML = `
    <summary>${escapeHtml(title || "Hasil analisis")}</summary>
    <div class="analysis-dropdown-body">${bodyHtml}</div>
  `;
}

function getPoiSourceLabel(source) {
  if (source === "google-maps-crawl") {
    return "Google Maps Crawl";
  }
  if (source === "google-maps-crawl-fallback") {
    return "Google Maps Crawl (Fallback)";
  }
  if (source === "hotmap-v2-extension") {
    return "Hotspot Map V2";
  }
  if (source === "google-places") {
    return "Google Places";
  }
  if (source === "arcgis-places") {
    return "ArcGIS Places";
  }
  if (source === "overpass") {
    return "OpenStreetMap / Overpass";
  }
  return "POI";
}

function getMarkerColor(poi) {
  if (poi.category === "residential") {
    return "#16a34a";
  }
  if (poi.category === "education") {
    return "#2563eb";
  }
  if (poi.category === "kids-store") {
    return "#8b5cf6";
  }
  if (poi.category === "day-care") {
    return "#ffffff";
  }
  if (poi.category === "family-services") {
    return "#eab308";
  }
  if (poi.signal === "risk") {
    return "#9f2d2d";
  }
  return "#0f766e";
}

function getPoiReviewCount(poi) {
  const raw = poi?.tags?.review_count ?? poi?.review_count ?? poi?.reviewCount ?? 0;
  const normalized = String(raw).replace(/[^0-9]/g, "");
  return normalized ? Number(normalized) : 0;
}

function parseCoordinatesFromPoiLinks(poi) {
  const candidates = [
    poi?.tags?.header_link_raw,
    poi?.tags?.maps_link,
    poi?.href,
  ].filter(Boolean);

  for (const candidate of candidates) {
    const value = String(candidate);
    const headerLatMatch = value.match(/8m2!3d(-?\d+(?:\.\d+)?)/i);
    const headerLonMatch = value.match(/!4d(-?\d+(?:\.\d+)?)(?:!|$)/i);
    if (headerLatMatch && headerLonMatch) {
      return {
        lat: Number(headerLatMatch[1]),
        lon: Number(headerLonMatch[1]),
        coordSource: "frontend-header-link",
      };
    }

    const fallbackMatch = value.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i);
    if (fallbackMatch) {
      return {
        lat: Number(fallbackMatch[1]),
        lon: Number(fallbackMatch[2]),
        coordSource: "frontend-fallback-link",
      };
    }
  }

  return { lat: null, lon: null, coordSource: "" };
}

function normalizePoiForMap(poi) {
  const rawLat = poi?.lat ?? poi?.latitude;
  const rawLon = poi?.lon ?? poi?.lng ?? poi?.longitude;
  const lat = rawLat == null || rawLat === "" ? NaN : Number(rawLat);
  const lon = rawLon == null || rawLon === "" ? NaN : Number(rawLon);
  if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
    return { ...poi, lat, lon };
  }

  const parsed = parseCoordinatesFromPoiLinks(poi);
  if (!Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lon)) {
    return poi;
  }

  return {
    ...poi,
    lat: parsed.lat,
    lon: parsed.lon,
    tags: {
      ...(poi.tags || {}),
      coord_source: poi?.tags?.coord_source || parsed.coordSource,
    },
  };
}

function dedupeMapPois(items = []) {
  if (!Array.isArray(items)) return [];
  const map = new Map();
  items.map(normalizePoiForMap).forEach((poi) => {
    if (!poi) return;
    const key = `${String(poi.name || "").toLowerCase()}|${Number(poi.lat || 0).toFixed(6)}|${Number(poi.lon || 0).toFixed(6)}|${poi.category || ""}|${poi.source || ""}`;
    if (!map.has(key)) {
      map.set(key, poi);
    }
  });
  return Array.from(map.values());
}

function buildPoiPopup(poi) {
  try {
    const name = poi.name || "-";
    const category = poi.categoryLabel || "";
    const source = getPoiSourceLabel(poi.source);
    const address = poi.tags?.address || "";
    const rating = poi.tags?.rating || "";
    const reviewCount = getPoiReviewCount(poi);
    const mapsLink = poi.tags?.maps_link || poi.tags?.header_link_raw || poi.href
      || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${poi.lat},${poi.lon}`)}`;
    const ftScore = poi.tags?.foot_traffic_score;
    const ftLevel = poi.tags?.foot_traffic_level;
    const ftPeak = poi.tags?.foot_traffic_peak_hour;
    const popularTimes = poi.tags?.popular_times;

    let html = '<div style="font-family:system-ui,sans-serif;min-width:220px;max-width:300px;background:#0f172a;color:#e2e8f0;padding:4px;">';
    html += '<div style="font-weight:700;font-size:14px;margin-bottom:4px;color:#ffffff;">' + escapeHtml(name) + '</div>';
    html += '<div style="font-size:12px;color:#6b7280;margin-bottom:2px;">' + escapeHtml(category) + '</div>';
    html += '<div style="font-size:11px;color:#9ca3af;">' + escapeHtml(source) + '</div>';
    
    if (address) {
      html += '<div style="font-size:11px;color:#6b7280;margin-top:4px;">' + escapeHtml(address) + '</div>';
    }
    
    if (rating) {
      html += '<div style="font-size:11px;color:#eab308;margin-top:2px;">⭐ ' + escapeHtml(rating);
      if (reviewCount) html += ' (' + escapeHtml(String(reviewCount)) + ')';
      html += '</div>';
    }

    html += '<a href="' + escapeAttribute(mapsLink) + '" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:8px;color:#38bdf8;font-size:11px;font-weight:700;text-decoration:none;">Buka di Google Maps ↗</a>';

    // Foot Traffic Score
    if (ftScore != null) {
      var ftColors = { very_high: '#ef4444', high: '#f97316', medium: '#eab308', low: '#3b82f6' };
      var ftLabels = { very_high: 'Sangat Ramai', high: 'Ramai', medium: 'Sedang', low: 'Sepi' };
      var ftColor = ftColors[ftLevel] || '#6b7280';
      var ftLabel = ftLabels[ftLevel] || ftLevel;
      html += '<div style="margin-top:8px;padding:6px 8px;background:' + ftColor + '15;border:1px solid ' + ftColor + '40;border-radius:8px;">';
      html += '<div style="font-weight:700;color:' + ftColor + ';font-size:13px;">📊 Foot Traffic: ' + ftScore + '%</div>';
      html += '<div style="font-size:11px;color:#6b7280;">' + ftLabel;
      if (ftPeak) html += ' • Peak: ' + escapeHtml(ftPeak);
      html += '</div></div>';
    }

    // Popular Times Chart
    if (popularTimes && popularTimes.weeklyData && Object.keys(popularTimes.weeklyData).length > 0) {
      var days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
      var dayLabels = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
      var todayIdx = new Date().getDay();
      todayIdx = todayIdx === 0 ? 6 : todayIdx - 1;

      html += '<div style="margin-top:8px;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">';
      html += '<div style="font-weight:700;font-size:11px;color:#475569;margin-bottom:4px;">⏰ Popular Times</div>';

      days.forEach(function(day, idx) {
        var hours = popularTimes.weeklyData[day];
        if (!hours || hours.length === 0) return;
        var isToday = idx === todayIdx;
        var fw = isToday ? '700' : '400';
        var fc = isToday ? '#2563eb' : '#9ca3af';
        var bg = isToday ? 'background:#eff6ff;' : '';

        html += '<div style="display:flex;align-items:end;gap:2px;padding:1px 0;' + bg + '">';
        html += '<span style="width:22px;font-size:8px;color:' + fc + ';font-weight:' + fw + ';flex-shrink:0;">' + dayLabels[idx] + '</span>';
        html += '<div style="display:flex;align-items:end;gap:1px;">';

        for (var h = 6; h <= 22; h++) {
          var val = hours[h];
          var barH = val != null ? Math.max(2, Math.round(val * 0.35)) : 2;
          var barC = val != null ? getBarColor(val) : '#e5e7eb';
          html += '<div style="width:3px;height:' + barH + 'px;background:' + barC + ';border-radius:1px;"></div>';
        }

        html += '</div></div>';
      });

      html += '<div style="display:flex;justify-content:space-between;font-size:7px;color:#9ca3af;margin-top:2px;padding-left:22px;">';
      html += '<span>6am</span><span>10</span><span>2pm</span><span>6</span><span>10pm</span>';
      html += '</div>';
      html += '</div>';
    }

    html += '<div style="font-size:9px;color:#d1d5db;margin-top:6px;">' + escapeHtml(String(poi.lat)) + ', ' + escapeHtml(String(poi.lon)) + '</div>';
    html += '</div>';
    return html;
  } catch (e) {
    console.error('BUILD_POPUP_ERROR:', e);
    return '<div>' + escapeHtml(poi.name || 'POI') + '</div>';
  }
}

function getBarColor(value) {
  if (value >= 65) return "#ef4444";      // Merah = sangat ramai
  if (value >= 45) return "#f97316";      // Orange = ramai
  if (value >= 25) return "#eab308";      // Kuning = sedang
  return "#3b82f6";                       // Biru = sepi
}

function ensureMapLayers() {
  if (!window.maplibreMap) return false;
  
  const mbMap = window.maplibreMap;
  if (mbMap.isStyleLoaded && !mbMap.isStyleLoaded()) return false;
  
  // Set up poi GeoJSON source jika belum ada
  if (!poiGeoJsonSource) {
    poiGeoJsonSource = {
      sourceId: 'poi-markers',
      layerId: 'poi-markers-layer',
      popupLayerId: 'poi-markers-popup',
    };
    
    // Tambah source GeoJSON untuk POI markers
  }

  if (!mbMap.getSource('poi-markers')) {
    mbMap.addSource('poi-markers', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  // Tambah ulang source/layer bila style 2D/3D/satelit baru saja diganti.
  if (!mbMap.getLayer('poi-markers-layer')) {
      mbMap.addLayer({
        id: 'poi-markers-layer',
        type: 'circle',
        source: 'poi-markers',
        paint: {
          'circle-radius': ['case',
            ['==', ['get', 'source'], 'google-maps-crawl'], 8,
            7
          ],
          'circle-color': ['coalesce', ['get', '_markerColor'], ['case',
            ['==', ['get', 'category'], 'residential'], '#16a34a',
            ['==', ['get', 'category'], 'education'], '#2563eb',
            ['==', ['get', 'category'], 'kids-store'], '#8b5cf6',
            ['==', ['get', 'category'], 'day-care'], '#ffffff',
            ['==', ['get', 'category'], 'family-services'], '#eab308',
            ['==', ['get', 'signal'], 'risk'], '#9f2d2d',
            '#0f766e'
          ]],
          // Semua marker dibuat solid agar warna kategori tetap tajam.
          'circle-opacity': 1,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': ['case', ['==', ['get', 'category'], 'day-care'], '#334155', 'rgba(255,255,255,0.85)'],
        },
      });
      
  }

  // Click handler untuk POI markers hanya didaftarkan sekali per instance map.
  if (!poiMapEventsBound) {
      mbMap.on('click', 'poi-markers-layer', (e) => {
        if (!e.features || !e.features.length) return;
        const feature = e.features[0];
        const poi = feature.properties;
        
        if (poi && poi.name) {
          const maplibreglObj = window.maplibregl || (typeof maplibregl !== 'undefined' ? maplibregl : null);
          if (maplibreglObj) {
            new maplibreglObj.Popup({ maxWidth: 320, minWidth: 280, closeOnClick: true, autoClose: true })
              .setLngLat([poi.lon, poi.lat])
              .setHTML(poi._popupContent || `<div>${poi.name}</div>`)
              .addTo(mbMap);
          }
        }
      });
      
      // Cursor change saat hover
      mbMap.on('mouseenter', 'poi-markers-layer', () => {
        if (mbMap) mbMap.getCanvas().style.cursor = 'pointer';
      });
      
      mbMap.on('mouseleave', 'poi-markers-layer', () => {
        if (mbMap) mbMap.getCanvas().style.cursor = '';
      });
      poiMapEventsBound = true;
  }
  
  mapLayersAdded = true;
  return true;
}

function renderMapPois(lat, lon, radius, pois) {
  console.log('RENDER_MAP_POIS: called with', pois.length, 'POIs');
  
  const mbMap = getMaplibreMap();
  if (!mbMap) {
    // Tunggu Maplibre map siap
    waitForMap((m) => renderMapPois(lat, lon, radius, pois));
    return;
  }
  
  if (!ensureMapLayers()) {
    waitForMap(() => renderMapPois(lat, lon, radius, pois));
    return;
  }
  
  // Update center & radius
  mbMap.setCenter([lon, lat]);
  mbMap.setZoom(15);
  
  // Update radius circle (gunakan fungsi dari index.html jika tersedia)
  if (window.updateRadiusCircle) {
    window.updateRadiusCircle(lat, lon, radius / 1000); // radius dalam meter -> km
  } else {
    // Fallback: buat sendiri
    addRadiusCircleLocal(lat, lon, radius / 1000);
  }
  
  // Siapkan GeoJSON features untuk POI markers
  const withCoordinates = pois.filter((poi) => {
    const lat = poi?.lat == null || poi.lat === "" ? NaN : Number(poi.lat);
    const lon = poi?.lon == null || poi.lon === "" ? NaN : Number(poi.lon);
    return Number.isFinite(lat) && Number.isFinite(lon)
      && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  });
  // Backend sudah memvalidasi radius, tetapi filter kedua di frontend menjaga
  // peta tetap aman jika ada cache lama atau sumber tambahan yang mengirim
  // koordinat di luar radius aktif.
  const markerCandidates = withCoordinates.filter((poi) => {
    const distanceKm = haversineDistance(lat, lon, Number(poi.lat), Number(poi.lon));
    return Number.isFinite(distanceKm) && distanceKm <= Number(radius) / 1000;
  });

  console.log('RENDER_MAP_POIS: markerCandidates in radius:', markerCandidates.length, 'of', withCoordinates.length);
  
  const features = [];
  
  appendActivityLog(`Render peta menerima ${markerCandidates.length} kandidat marker berkordinat.`);
  
  markerCandidates.forEach((poi) => {
    if (poi?.lat == null || poi?.lon == null || !Number.isFinite(Number(poi.lat)) || !Number.isFinite(Number(poi.lon))) return;
    
    // Build popup content
    let popupContent = '';
    try {
      popupContent = buildPoiPopup(poi);
      console.log('MARKER_CREATED:', poi.name, '| popup length:', popupContent.length);
    } catch (e) {
      console.error('MARKER_ERROR:', poi.name, e);
      popupContent = `<div>${poi.name || 'POI'}</div>`;
    }
    
    // Dapatkan warna marker
    const color = getMarkerColor(poi);
    
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [Number(poi.lon), Number(poi.lat)],
      },
      properties: {
        name: poi.name || 'POI',
        lat: poi.lat,
        lon: poi.lon,
        category: poi.category || '',
        source: poi.source || '',
        signal: poi.signal || '',
        reviewCount: getPoiReviewCount(poi),
        _popupContent: popupContent,
        _markerColor: color,
      },
    });
  });
  
  // Update GeoJSON source
  const source = mbMap.getSource('poi-markers');
  if (source) {
    source.setData({
      type: 'FeatureCollection',
      features: features,
    });
  }

  setLayerVisibility("poi-markers-layer", poiLayerEnabled);
  syncPoiToggleUi();
}

function updateMap(lat, lon, radius, pois) {
  currentMapContext = { lat, lon, radius };
  // Normalisasi dahulu karena beberapa sumber backend memakai latitude/longitude
  // atau lng. Pengecekan koordinat mentah sebelumnya membuat layer tetap OFF
  // walaupun daftar POI sudah tampil di CMD.
  latestBasePois = Array.isArray(pois) ? dedupeMapPois(pois) : [];
  const mapPois = dedupeMapPois([...latestBasePois, ...latestHotmapPois]);
  // POI hasil analisa harus langsung terlihat setelah input lokasi diproses.
  if (mapPois.some((poi) => Number.isFinite(Number(poi.lat)) && Number.isFinite(Number(poi.lon)))) {
    setPoiLayerVisible(true);
  }
  renderMapPois(lat, lon, radius, mapPois);
}

// setStyle() menghapus seluruh source/layer custom MapLibre. Bangun kembali
// layer POI dan isi ulang datanya setelah pengguna mengganti mode peta.
window.addEventListener("map-style-loaded", () => {
  if (!currentMapContext) return;
  const { lat, lon, radius } = currentMapContext;
  renderMapPois(lat, lon, radius, dedupeMapPois([...latestBasePois, ...latestHotmapPois]));
});

// Fungsi helper untuk menambah radius circle secara lokal (fallback jika window.updateRadiusCircle tidak tersedia)
function addRadiusCircleLocal(lat, lon, radiusKm) {
  const mbMap = getMaplibreMap();
  if (!mbMap) return;
  
  // Import turf jika belum ada
  if (typeof turf === 'undefined') {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@turf/turf@7/turf.min.js';
    script.onload = () => addRadiusCircleLocal(lat, lon, radiusKm);
    document.head.appendChild(script);
    return;
  }
  
  try {
    mbMap.removeLayer('radius-fill');
    mbMap.removeSource('radius-source');
    mbMap.removeLayer('radius-outline');
  } catch (e) {}
  
  const circle = turf.circle([lon, lat], radiusKm, {
    steps: 64,
    units: 'kilometers',
  });
  
  mbMap.addSource('radius-source', {
    type: 'geojson',
    data: circle,
  });
  
  mbMap.addLayer({
    id: 'radius-fill',
    type: 'fill',
    source: 'radius-source',
    paint: {
      'fill-color': RADIUS_COLOR,
      'fill-opacity': 0,
    },
  });
  
  mbMap.addLayer({
    id: 'radius-outline',
    type: 'line',
    source: 'radius-source',
    paint: {
      'line-color': RADIUS_COLOR,
      'line-width': 2.5,
      'line-dasharray': [6, 4],
    },
  });
}

async function fetchHotmapPois(lat, lon, radius, signal) {
  const url = new URL(`${API_BASE}/api/hotmap-v2/pois`, window.location.origin);
  url.searchParams.set("lat", lat);
  url.searchParams.set("lon", lon);
  url.searchParams.set("radius", radius);

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error("Gagal mengambil POI Hotmap V2.");
  }
  return response.json();
}

function startHotmapPolling() {
  if (hotmapPollTimer) {
    clearInterval(hotmapPollTimer);
    hotmapPollTimer = null;
  }

  hotmapPollTimer = setInterval(async () => {
    if (!currentMapContext) {
      return;
    }

    try {
      const payload = await fetchHotmapPois(currentMapContext.lat, currentMapContext.lon, currentMapContext.radius);
      const nextHotmapPois = Array.isArray(payload.items) ? payload.items : [];
      const changed = JSON.stringify(nextHotmapPois.map((poi) => [poi.name, poi.lat, poi.lon, poi.source])) !== JSON.stringify(latestHotmapPois.map((poi) => [poi.name, poi.lat, poi.lon, poi.source]));
      latestHotmapPois = nextHotmapPois;
      if (changed) {
        renderMapPois(currentMapContext.lat, currentMapContext.lon, currentMapContext.radius, dedupeMapPois([...latestBasePois, ...latestHotmapPois]));
        appendActivityLog(`Sinkronisasi Hotmap V2: ${latestHotmapPois.length} titik siap ditampilkan di peta.`, latestHotmapPois.length ? "success" : "");
      }
    } catch {
      // ignore polling errors to avoid noisy UI
    }
  }, 5000);
}

async function reverseGeocode(lat, lon, signal) {
  const response = await fetch(`${API_BASE}/api/reverse-geocode`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ lat, lon }),
    signal,
  });
  if (!response.ok) {
    let detail = "";
    try {
      const payload = await response.json();
      detail = payload.error || payload.detail || "";
    } catch {
      detail = "";
    }
    throw new Error(detail ? `Gagal mengambil nama jalan: ${detail}` : "Gagal mengambil nama jalan.");
  }
  return response.json();
}

async function searchAddressWithArcgis() {
  const address = String(addressSearchEl?.value || "").trim();
  if (!address) {
    if (arcgisGeocodeStatusEl) arcgisGeocodeStatusEl.textContent = "Isi alamat terlebih dahulu.";
    return;
  }
  if (arcgisGeocodeBtnEl) arcgisGeocodeBtnEl.disabled = true;
  if (arcgisGeocodeStatusEl) arcgisGeocodeStatusEl.textContent = "Mencari alamat...";
  try {
    const response = await fetch(`${API_BASE}/api/arcgis-geocode`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    const candidate = payload.candidates?.[0];
    if (!candidate) throw new Error("Alamat tidak ditemukan.");
    coordinatesInput.value = `${candidate.lat.toFixed(6)}, ${candidate.lon.toFixed(6)}`;
    coordinatesInput.dispatchEvent(new Event("input", { bubbles: true }));
    const mbMap = getMaplibreMap();
    if (mbMap) {
      mbMap.flyTo({ center: [candidate.lon, candidate.lat], zoom: 15, duration: 800 });
      if (window.updateRadiusCircle) window.updateRadiusCircle(candidate.lat, candidate.lon, 3);
    }
    const providerNote = payload.meta?.provider === "arcgis" ? "ArcGIS" : "fallback OpenStreetMap";
    if (arcgisGeocodeStatusEl) arcgisGeocodeStatusEl.textContent = `${candidate.address} (${providerNote}${candidate.score ? `, akurasi ${candidate.score.toFixed(0)}` : ""})`;
  } catch (error) {
    if (arcgisGeocodeStatusEl) arcgisGeocodeStatusEl.textContent = error.message;
  } finally {
    if (arcgisGeocodeBtnEl) arcgisGeocodeBtnEl.disabled = false;
  }
}

if (arcgisGeocodeBtnEl) arcgisGeocodeBtnEl.addEventListener("click", searchAddressWithArcgis);
if (addressSearchEl) addressSearchEl.addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); searchAddressWithArcgis(); }
});

async function fetchPois(lat, lon, radius, location = {}, signal, sourceMode = "maps-crawler") {
  try {
    const response = await fetch(`${API_BASE}/api/pois`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat, lon, radius, location, sourceMode }),
      signal,
    });

    if (!response.ok) {
      let detail = "";
      try {
        const payload = await response.json();
        detail = payload.error || payload.detail || "";
      } catch {
        detail = "";
      }
      return {
        items: [],
        meta: {
          effectiveRadius: radius,
          areaCoverage: [],
          crawlPlan: [],
          externalResearch: { summary: "", sources: [], metricHighlights: [] },
          degradedSources: {
            googleHousingTimedOut: false,
            externalResearchTimedOut: false,
          },
          backendError: detail || `HTTP ${response.status}`,
        },
      };
    }

    const data = await response.json();
    return {
      items: Array.isArray(data.items) ? data.items : [],
      meta: data.meta || {},
    };
  } catch (error) {
    return {
      items: [],
      meta: {
        effectiveRadius: radius,
        areaCoverage: [],
        crawlPlan: [],
        externalResearch: { summary: "", sources: [], metricHighlights: [] },
        degradedSources: {
          googleHousingTimedOut: false,
          externalResearchTimedOut: false,
        },
        backendError: error.message || "Network error",
      },
    };
  }
}

function formatCategoryCountLine(label, value) {
  return `<tr><td style="padding:8px 10px;border:1px solid #d6d0c7;">${escapeHtml(label)}</td><td style="padding:8px 10px;border:1px solid #d6d0c7;text-align:right;">${escapeHtml(String(value))}</td></tr>`;
}

function getPdfDemographyReport(result) {
  const objectCandidate = result?.demography_report
    || result?.district_analysis?.[0]?.demography?.report
    || tryParseJsonObject(result?.demography_report)
    || tryParseJsonObject(result?.district_analysis?.[0]?.demography?.report)
    || findDemographyReportDeep(result);

  return objectCandidate && typeof objectCandidate === "object" && !Array.isArray(objectCandidate)
    ? objectCandidate
    : null;
}

function getNestedIndicator(source, aliases) {
  const wanted = new Set(aliases.map((key) => key.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const seen = new WeakSet();
  const visit = (value) => {
    if (!value || typeof value !== "object" || seen.has(value)) return null;
    seen.add(value);
    for (const [key, item] of Object.entries(value)) {
      if (wanted.has(key.toLowerCase().replace(/[^a-z0-9]/g, "")) && item != null && String(item).trim() !== "") return item;
    }
    for (const item of Object.values(value)) {
      const found = visit(item);
      if (found != null) return found;
    }
    return null;
  };
  return visit(source);
}

function calculateNielsenSes(source) {
  // GEOTENCY's Nielsen-style 26-point household score: food spending,
  // drinking-water source, cooking-energy source and home electricity.
  const foodRaw = getNestedIndicator(source, ["food_expenditure_monthly", "food_expenditure_monthly_hh", "food_expenditure_hh", "monthly_food_expenditure", "ses_food_expenditure", "food_expenditure", "food_expenditure_class", "pengeluaran_makanan", "pengeluaran_pangan", "pengeluaran_makanan_bulanan"]);
  const waterRaw = getNestedIndicator(source, ["source_of_drinking_water", "drinking_water_source", "drinking_water", "water_source", "ses_drinking_water", "drinking_water_score", "sumber_air_minum", "air_minum_utama"]);
  const cookingRaw = getNestedIndicator(source, ["energy_source_for_cooking", "cooking_energy_source", "cooking_energy", "ses_cooking_energy", "energy_source", "cooking_energy_score", "sumber_energi_memasak", "bahan_bakar_memasak"]);
  const electricityRaw = getNestedIndicator(source, ["electricity_at_home", "home_electricity", "electricity_power", "electricity_watt", "ses_electricity", "electricity", "electricity_score", "installed_electricity_wattage", "daya_listrik_rumah", "daya_listrik", "listrik_watt"]);
  if ([foodRaw, waterRaw, cookingRaw, electricityRaw].some((value) => value == null)) return null;

  const numericValues = (value) => {
    const text = String(value).toLowerCase();
    const sharedUnit = text.match(/\b(million|juta|m|thousand|ribu|k)\b/)?.[1] || "";
    return [...text.matchAll(/([\d]+(?:[.,][\d]+)*)\s*(million|juta|m|thousand|ribu|k)?/g)].map((match) => {
      const token = match[1];
      let amount = /^\d{1,3}(?:[.,]\d{3})+$/.test(token)
        ? Number(token.replace(/[.,]/g, ""))
        : Number(token.replace(",", "."));
      if (!Number.isFinite(amount)) return null;
      const unit = match[2] || sharedUnit;
      if (/million|juta|^m$/.test(unit)) amount *= 1000000;
      else if (/thousand|ribu|^k$/.test(unit)) amount *= 1000;
      return amount;
    }).filter(Number.isFinite);
  };
  const numeric = (value) => {
    const values = numericValues(value);
    return values.length > 1 ? (values[0] + values[1]) / 2 : values[0] ?? null;
  };
  const foodAmount = numeric(foodRaw);
  let foodScore = null;
  const foodCode = Number(foodRaw);
  if (Number.isInteger(foodCode) && [1, 2, 3, 4, 5].includes(foodCode)) foodScore = foodCode;
  else if (foodAmount != null) {
    if (foodAmount < 750000) foodScore = 1;
    else if (foodAmount < 1200000) foodScore = 2;
    else if (foodAmount <= 5000000) foodScore = 3;
    else if (foodAmount <= 7000000) foodScore = 4;
    else foodScore = 5;
  }
  const waterText = String(waterRaw).toLowerCase();
  const waterCode = Number(waterRaw);
  const waterScore = Number.isFinite(waterCode) && [1, 2, 4, 5, 6, 8].includes(waterCode) ? waterCode
    : /air kemasan bermerk|bottled.*branded/.test(waterText) ? 8
    : /air isi ulang|refill/.test(waterText) ? 6
    : /ledeng|piped|meteran|eceran/.test(waterText) ? 5
    : /sumur bor|pompa|borewell/.test(waterText) ? 4
    : /sumur terlindung|protected well/.test(waterText) ? 2
    : /sumur tak terlindung|unprotected well|lainnya|others/.test(waterText) ? 1
    : null;
  const cookingText = String(cookingRaw).toLowerCase();
  const cookingCode = Number(cookingRaw);
  const cookingScore = Number.isFinite(cookingCode) && [1, 2, 4, 5].includes(cookingCode) ? cookingCode
    : /listrik|electric/.test(cookingText) ? 5
    : /elpiji\s*12|lpg\s*12/.test(cookingText) ? 4
    : /elpiji\s*3|lpg\s*3|minyak tanah|kerosene|gas kota|city gas/.test(cookingText) ? 2
    : /arang|briket|kayu|lainnya|others|tidak memasak|does not cook/.test(cookingText) ? 1
    : null;
  const powerText = String(electricityRaw).toLowerCase();
  const power = numeric(electricityRaw);
  const powerCode = Number(electricityRaw);
  const electricityScore = Number.isFinite(powerCode) && [1, 3, 4, 5, 6, 8].includes(powerCode) ? powerCode
    : /tanpa meter|n\/a|tidak ada|no meter/.test(powerText) ? 1
    : power != null ? (power > 2200 ? 8 : power >= 2200 ? 6 : power >= 1300 ? 5 : power >= 900 ? 4 : power >= 450 ? 3 : null)
    : null;
  if ([foodScore, waterScore, cookingScore, electricityScore].some((score) => score == null)) return null;
  const score = foodScore + waterScore + cookingScore + electricityScore;
  const segment = score >= 23 ? "A1 · Upper Class"
    : score >= 20 ? "A2 · Upper Class"
    : score >= 17 ? "B · Upper Middle"
    : score >= 14 ? "C1 · Middle"
    : score >= 11 ? "C2 · Middle Lower"
    : score >= 7 ? "D · Lower"
    : "E · Lower Class";
  return { score, segment, components: { food: foodScore, water: waterScore, cooking: cookingScore, electricity: electricityScore } };
}

function buildPdfDataTable(title, headers = [], rows = []) {
  return `
    <div class="pdf-subsection">
      <h3>${escapeHtml(title)}</h3>
      <table>
        ${headers.length ? `
          <thead>
            <tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr>
          </thead>
        ` : ""}
        <tbody>
          ${rows.length ? rows.map((row) => `
            <tr>
              ${row.map((cell, index) => `<td class="${index > 0 ? "number-cell" : ""}">${index === 1 && String(cell).startsWith("<a ") ? cell : escapeHtml(cell)}</td>`).join("")}
            </tr>
          `).join("") : `
            <tr>
              <td colspan="${Math.max(headers.length, 1)}">Data belum tersedia.</td>
            </tr>
          `}
        </tbody>
      </table>
    </div>
  `;
}

function buildPdfBarChart(items = [], { valueFormatter = formatNumber } = {}) {
  const cleanItems = items
    .map((item) => ({
      label: item?.label || "-",
      value: Number(item?.value) || 0,
      color: item?.color || "#2563eb",
    }))
    .filter((item) => item.value > 0);

  if (!cleanItems.length) {
    return `<p class="muted">Grafik belum tersedia karena data numerik belum lengkap.</p>`;
  }

  const maxValue = cleanItems.reduce((max, item) => Math.max(max, item.value), 0) || 1;
  return `
    <div class="chart-grid">
      ${cleanItems.map((item) => {
        const width = Math.max(8, Math.round((item.value / maxValue) * 100));
        return `
          <div class="chart-row">
            <div class="chart-meta">
              <span>${escapeHtml(item.label)}</span>
              <strong>${escapeHtml(valueFormatter(item.value))}</strong>
            </div>
            <div class="chart-track">
              <div class="chart-fill" style="width:${width}%;background:${escapeAttribute(item.color)};"></div>
            </div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function buildPdfLineChart(items = [], { valueFormatter = (value) => `${Number(value).toFixed(2)}%` } = {}) {
  const values = items.map((item) => ({ label: String(item.label), value: Number(item.value) })).filter((item) => Number.isFinite(item.value));
  if (values.length < 2) return '<p class="muted">Grafik kelahiran belum tersedia.</p>';
  const width = 680, height = 280, left = 62, right = 24, top = 24, bottom = 48;
  const minValue = Math.min(0, ...values.map((item) => item.value));
  const maxValue = Math.max(...values.map((item) => item.value), 1);
  const x = (index) => left + (index * (width - left - right)) / (values.length - 1);
  const y = (value) => top + ((maxValue - value) * (height - top - bottom)) / (maxValue - minValue || 1);
  const points = values.map((item, index) => `${x(index)},${y(item.value)}`).join(" ");
  const grid = [0, 1, 2, 3, 4].map((step) => {
    const value = maxValue - ((maxValue - minValue) * step) / 4;
    const yy = y(value);
    return `<line x1="${left}" y1="${yy}" x2="${width - right}" y2="${yy}" stroke="#e2e8f0"/><text x="${left - 8}" y="${yy + 4}" text-anchor="end" font-size="11" fill="#64748b">${escapeHtml(valueFormatter(value))}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik garis jumlah kelahiran" style="width:100%;height:auto;font-family:Arial,sans-serif">${grid}<polyline points="${points}" fill="none" stroke="#2563eb" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${values.map((item, index) => `<circle cx="${x(index)}" cy="${y(item.value)}" r="5" fill="#0f766e"/><text x="${x(index)}" y="${height - 20}" text-anchor="middle" font-size="12" fill="#334155">${escapeHtml(item.label)}</text><text x="${x(index)}" y="${y(item.value) - 10}" text-anchor="middle" font-size="10" fill="#0f172a">${escapeHtml(valueFormatter(item.value))}</text>`).join("")}</svg>`;
}

function buildPdfVerticalBarChart(items = [], { valueFormatter = formatNumber } = {}) {
  const values = items.map((item) => ({ label: String(item?.label || "-"), value: Number(item?.value), color: item?.color || "#2563eb" }))
    .filter((item) => Number.isFinite(item.value) && item.value > 0);
  if (!values.length) return '<p class="muted">Grafik usia belum tersedia karena data numerik belum lengkap.</p>';
  const width = 1040, height = 430, left = 72, right = 24, top = 30, bottom = 130;
  const plotHeight = height - top - bottom;
  const maxValue = Math.max(...values.map((item) => item.value));
  const axisMax = Math.ceil(maxValue / 5) * 5 || maxValue || 1;
  const slot = (width - left - right) / values.length;
  const barWidth = slot * 0.62;
  const grid = [0, 1, 2, 3, 4, 5].map((step) => {
    const value = axisMax * (step / 5);
    const y = top + plotHeight - (value / axisMax) * plotHeight;
    return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" stroke="#e2e8f0"/><text x="${left - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${escapeHtml(valueFormatter(value))}</text>`;
  }).join("");
  const bars = values.map((item, index) => {
    const barHeight = (item.value / axisMax) * plotHeight;
    const x = left + index * slot + (slot - barWidth) / 2;
    const y = top + plotHeight - barHeight;
    const center = x + barWidth / 2;
    return `<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="3" fill="${escapeAttribute(item.color)}"/><text x="${center}" y="${y - 7}" text-anchor="middle" font-size="10" fill="#0f172a">${escapeHtml(valueFormatter(item.value))}</text><text transform="translate(${center - 3},${top + plotHeight + 18}) rotate(-45)" text-anchor="end" font-size="11" fill="#334155">${escapeHtml(item.label)}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik batang vertikal kelompok usia" style="width:100%;height:auto;font-family:Arial,sans-serif">${grid}${bars}</svg>`;
}

function buildPdfPieChart(items = []) {
  const values = items.map((item) => ({ label: String(item?.label || "-"), value: Number(item?.value) || 0, color: item?.color || "#2563eb" }))
    .filter((item) => item.value > 0);
  const total = values.reduce((sum, item) => sum + item.value, 0);
  if (!total) return '<p class="muted">Grafik pekerjaan belum tersedia karena data numerik belum lengkap.</p>';
  const cx = 165, cy = 215, radius = 145;
  let angle = -Math.PI / 2;
  const slices = values.map((item) => {
    const sweep = (item.value / total) * Math.PI * 2;
    const startX = cx + radius * Math.cos(angle), startY = cy + radius * Math.sin(angle);
    const endAngle = angle + sweep;
    const endX = cx + radius * Math.cos(endAngle), endY = cy + radius * Math.sin(endAngle);
    const slice = sweep >= Math.PI * 2 - 1e-6
      ? `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${escapeAttribute(item.color)}"/>`
      : `<path d="M ${cx} ${cy} L ${startX} ${startY} A ${radius} ${radius} 0 ${sweep > Math.PI ? 1 : 0} 1 ${endX} ${endY} Z" fill="${escapeAttribute(item.color)}" stroke="#fff" stroke-width="1"/>`;
    angle = endAngle;
    return slice;
  }).join("");
  const legend = values.map((item, index) => {
    const y = 28 + index * 37;
    return `<rect x="340" y="${y}" width="14" height="14" rx="3" fill="${escapeAttribute(item.color)}"/><text x="364" y="${y + 12}" font-size="12" fill="#334155">${escapeHtml(item.label)}: ${escapeHtml(formatNumber(item.value))} (${escapeHtml(((item.value / total) * 100).toFixed(1))}%)</text>`;
  }).join("");
  return `<svg viewBox="0 0 900 470" role="img" aria-label="Grafik pie komposisi pekerjaan" style="width:100%;height:auto;font-family:Arial,sans-serif">${slices}${legend}<text x="165" y="390" text-anchor="middle" font-size="12" fill="#64748b">Total: ${escapeHtml(formatNumber(total))} orang</text></svg>`;
}

function buildPdfDemographyCharts(report) {
  if (!report) return '<p class="muted">Data demografi belum tersedia.</p>';
  const ageGroups = [
    ["0-4", "usia_0_4_tahun"], ["5-9", "usia_5_9_tahun"], ["10-14", "usia_10_14_tahun"], ["15-19", "usia_15_19_tahun"],
    ["20-24", "usia_20_24_tahun"], ["25-29", "usia_25_29_tahun"], ["30-34", "usia_30_34_tahun"], ["35-39", "usia_35_39_tahun"],
    ["40-44", "usia_40_44_tahun"], ["45-49", "usia_45_49_tahun"], ["50-54", "usia_50_54_tahun"], ["55-59", "usia_55_59_tahun"],
    ["60-64", "usia_60_64_tahun"], ["65-69", "usia_65_69_tahun"], ["70-74", "usia_70_74_tahun"], ["75+", "usia_75_tahun_ke_atas"],
  ];
  const occupationLabels = {
    belum_tidak_bekerja: "Belum/tidak bekerja", nelayan: "Nelayan", pelajar_dan_mahasiswa: "Pelajar/mahasiswa", pensiunan: "Pensiunan",
    perdagangan: "Perdagangan", mengurus_rumah_tangga: "Mengurus rumah tangga", wiraswasta: "Wiraswasta", guru: "Guru",
    perawat: "Perawat", pengacara: "Pengacara", pekerjaan_lainnya: "Pekerjaan lainnya",
  };
  const occupations = Object.entries(report.pekerjaan || {}).map(([key, value], index) => ({
    label: occupationLabels[key] || formatJsonKeyLabel(key), value,
    color: ["#0f766e", "#2563eb", "#f59e0b", "#7c3aed", "#db2777", "#0891b2", "#65a30d"][index % 7],
  }));
  const births = [2020, 2021, 2022, 2023, 2024].map((year) => ({
    label: String(year), value: report?.pertumbuhan_penduduk?.[`lahir_tahun_${year}`],
  }));
  const totalPopulation = Number(report?.jumlah_penduduk || report?.total_penduduk || report?.penduduk || 0);
  return `<div class="pdf-chart-stack"><div class="card"><h3>Kelompok Usia</h3>${buildPdfVerticalBarChart(ageGroups.map(([label, key], index) => ({ label, value: report?.kelompok_usia?.[key], color: ["#0f766e", "#1d4ed8", "#3b82f6", "#f59e0b"][index % 4] })))}</div><div class="card"><h3>Jumlah Kelahiran per Tahun</h3>${buildPdfLineChart(births, { valueFormatter: formatNumber })}</div><div class="card"><h3>Komposisi Pekerjaan</h3>${buildPdfPieChart(occupations)}</div>${totalPopulation ? `<div class="card pdf-kpi"><span>Total penduduk</span><strong>${escapeHtml(formatNumber(totalPopulation))}</strong><small>jiwa</small></div>` : ""}</div>`;
}

function buildPdfReportHtml(landValueSummary = null, selectedPois = null) {
  const allPois = dedupeMapPois(Array.isArray(selectedPois) ? selectedPois : [...latestBasePois, ...latestHotmapPois]);
  const groupedPois = Array.from(allPois.reduce((acc, poi) => {
    const label = poi.categoryLabel || poi.category || "Lainnya";
    acc.set(label, (acc.get(label) || 0) + 1);
    return acc;
  }, new Map()).entries()).sort((left, right) => right[1] - left[1]);
  const areaName = [districtNameEl.textContent || "", cityNameEl.textContent || ""].filter(Boolean).join(", ") || streetNameEl.textContent || "Area analisa";
  const coordinates = currentMapContext ? `${currentMapContext.lat}, ${currentMapContext.lon}` : "-";
  const mapLink = currentMapContext
    ? `https://www.google.com/maps/@${encodeURIComponent(`${currentMapContext.lat},${currentMapContext.lon},15z`)}`
    : "https://www.google.com/maps";
  const market = latestStructuredAnalysis?.market_estimation || {};
  const formula = market?.market_size_formula || {};
  const marketSizeChildren = market.market_size_children ?? (Number(formula.competitor_poi_count) > 0 && Number(formula.average_capacity_benchmark) > 0
    ? Math.round(Number(formula.competitor_poi_count) * Number(formula.average_capacity_benchmark))
    : null);
  const competitorMap = latestStructuredAnalysis?.competitor_map || {};
  const poiSummary = latestStructuredAnalysis?.poi_summary || {};
  const decision = latestStructuredAnalysis?.decision || {};
  const quality = latestStructuredAnalysis?.data_quality || {};
  const topDistrict = latestStructuredAnalysis?.district_analysis?.[0] || {};
  const scenarios = market?.market_size_scenarios || {};
  const samFactor = Number(formula.sam_factor) || 0;
  const midPenetrationRate = Number(scenarios?.mid?.penetration_rate) || 0.02;
  const branchCapacityMax = Number(latestStructuredAnalysis?.unit_economics?.branch_capacity_band?.max) || 300;
  const demographyReport = getPdfDemographyReport(latestStructuredAnalysis)
    || getPdfDemographyReport(latestAnalysisContext?.demographyPayload)
    || latestAnalysisContext?.demographyPayload?.report
    || null;
  const nielsenSes = calculateNielsenSes({
    analysis: latestStructuredAnalysis,
    demography: latestAnalysisContext?.demographyPayload,
  });
  const areaCoverage = Array.isArray(latestAnalysisContext?.areaCoverage) ? latestAnalysisContext.areaCoverage : [];
  const landValueChartItems = Object.entries(landValueSummary?.rangeCounts || {})
    .map(([label, value], index) => ({ label, value, color: ["#0f766e", "#2563eb", "#f59e0b", "#7c3aed", "#db2777", "#0891b2"][index % 6] }));
  const landUseCounts = landValueSummary?.landUseCounts || {};
  const landUseSampleCount = landValueSummary?.landUseSampleCount
    || Object.values(landUseCounts).reduce((sum, count) => sum + (Number(count) || 0), 0);
  const landUseChartItems = Object.entries(landUseCounts)
    .sort((left, right) => Number(right[1]) - Number(left[1]))
    .slice(0, 12)
    .map(([label, count], index) => ({
      label: `${label} (${formatNumber(count)} titik)`,
      value: landUseSampleCount ? (Number(count) / landUseSampleCount) * 100 : 0,
      color: ["#0f766e", "#1d4ed8", "#f59e0b", "#7c3aed", "#db2777", "#0891b2"][index % 6],
    }));
  const analysisBars = [
    { label: "Market Size (anak)", value: Number(marketSizeChildren) || 0, display: marketSizeChildren != null ? `${formatNumber(marketSizeChildren)} anak` : "-", color: "#0f766e" },
    { label: "TAM", value: Number(market.tam) || 0, display: formatNumber(market.tam), color: "#1d4ed8" },
    { label: "SAM", value: Number(market.sam) || 0, display: formatNumber(market.sam), color: "#2563eb" },
    { label: "SOM", value: Number(market.som) || 0, display: formatNumber(market.som), color: "#3b82f6" },
    { label: "Kompetitor", value: Number(competitorMap.count_estimate) || 0, display: formatNumber(competitorMap.count_estimate), color: "#f59e0b" },
    { label: "Fasilitas keluarga", value: Number(latestStructuredAnalysis?.district_analysis?.[0]?.facilities?.total_family_facilities) || 0, display: formatNumber(latestStructuredAnalysis?.district_analysis?.[0]?.facilities?.total_family_facilities), color: "#7c3aed" },
  ];
  const maxBarValue = analysisBars.reduce((max, item) => Math.max(max, item.value), 0) || 1;
  const barHtml = analysisBars.map((item) => {
    const width = Math.max(6, Math.round((item.value / maxBarValue) * 100));
    return `
      <div class="chart-row">
        <div class="chart-meta">
          <span>${escapeHtml(item.label)}</span>
          <strong>${escapeHtml(item.display)}</strong>
        </div>
        <div class="chart-track">
          <div class="chart-fill" style="width:${width}%;background:${escapeAttribute(item.color)};"></div>
        </div>
      </div>
    `;
  }).join("");
  const poiChartHtml = groupedPois.length
    ? buildPdfBarChart(groupedPois.slice(0, 12).map(([label, value], index) => ({ label, value, color: ["#0f766e", "#1d4ed8", "#f59e0b", "#7c3aed", "#db2777", "#0891b2"][index % 6] })))
    : '<p class="muted">Data POI belum tersedia.</p>';

  const marketShareChartHtml = buildPdfBarChart([
    { label: "Low 1%", value: scenarios?.low?.students, color: "#94a3b8" },
    { label: "Mid 2%", value: scenarios?.mid?.students, color: "#2563eb" },
    { label: "High 5%", value: scenarios?.high?.students, color: "#0f766e" },
  ]);
  const fixedMonthlyFee = Number(formula.spp_monthly) || 560000;
  const scenarioRevenueChartHtml = buildPdfBarChart([
    { label: "Low · 1%", value: (Number(scenarios?.low?.students) || 0) * fixedMonthlyFee * 12, color: "#94a3b8" },
    { label: "Mid · 2%", value: (Number(scenarios?.mid?.students) || 0) * fixedMonthlyFee * 12, color: "#2563eb" },
    { label: "High · 5%", value: (Number(scenarios?.high?.students) || 0) * fixedMonthlyFee * 12, color: "#0f766e" },
  ], { valueFormatter: formatCurrency });

  return `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="UTF-8">
      <title></title>
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
      <style>
        @page { margin: 12mm; }
        body { font-family: "Segoe UI", Arial, sans-serif; margin: 24px; color: #172033; background: #fffdfa; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        h1 { margin: 0; font-size: 28px; }
        h2 { margin: 0 0 12px; font-size: 18px; color: #0f172a; }
        p { line-height: 1.6; margin: 6px 0; }
        .muted { color: #5b6472; }
        .section { margin-top: 20px; page-break-inside: avoid; }
        .hero { border: 1px solid #d9d0c3; border-radius: 16px; padding: 20px; background: linear-gradient(135deg, #fff7ed, #eff6ff); }
        .meta-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 14px; }
        .meta-card, .card { border: 1px solid #d9d0c3; border-radius: 14px; padding: 16px; background: #ffffff; }
        #map { width: 100%; height: 460px; border: 1px solid #d9d0c3; border-radius: 16px; overflow: hidden; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 10px 12px; border: 1px solid #d9d0c3; text-align: left; }
        th { background: #f8fafc; }
        a { color: #1d4ed8; text-decoration: underline; }
        .number-cell { text-align: right; }
        .chart-grid { display: grid; gap: 12px; }
        .chart-row { display: grid; gap: 8px; }
        .chart-meta { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
        .chart-track { width: 100%; height: 14px; border-radius: 999px; background: #e5e7eb; overflow: hidden; border: 1px solid #cbd5e1; }
        .chart-fill { height: 100%; border-radius: 999px; min-width: 10px; box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.12); }
        .analysis-grid { display: grid; grid-template-columns: 1.2fr 1fr; gap: 16px; }
        .pdf-subsection { margin-top: 16px; }
        .pdf-subsection h3 { margin: 0 0 10px; font-size: 16px; color: #0f172a; }
        .nested-subsection { padding-left: 8px; border-left: 3px solid #e2e8f0; }
        .pdf-chart-stack { display: grid; gap: 16px; }
        .pdf-pre { margin: 0; padding: 14px; border: 1px solid #d9d0c3; border-radius: 12px; background: #fff; white-space: pre-wrap; word-break: break-word; font-family: Consolas, monospace; font-size: 12px; line-height: 1.5; }
        .insight-list { margin: 0; padding-left: 18px; }
        .insight-list li { margin-bottom: 8px; line-height: 1.5; }
        /* Compact editorial report styling shared by the standalone PDF and FSD appendix. */
        :root { color-scheme: light; }
        body { max-width: 210mm; margin: 0 auto; padding: 0; color: #172b3a; background: #fff; font-family: Arial, sans-serif; font-size: 10pt; line-height: 1.38; }
        h1 { font-size: 25pt; letter-spacing: -.04em; color: #102f3b; }
        h2 { font-size: 15pt; color: #123f4c; padding-bottom: 5px; border-bottom: 1px solid #d6e2e5; }
        h3 { font-size: 10.5pt; }
        p { line-height: 1.42; }
        .hero { padding: 16px 18px; border: 0; border-left: 5px solid #0f766e; border-radius: 4px; background: #f1f7f6; }
        .meta-grid { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; margin-top: 10px; }
        .meta-card,.card { padding: 10px 12px; border: 1px solid #dce7e8; border-radius: 6px; box-shadow: none; }
        .section { margin-top: 14px; break-inside: auto; page-break-inside: auto; }
        .section h2 { margin-bottom: 8px; }
        .pdf-subsection { margin-top: 9px; }
        .pdf-subsection h3 { margin-bottom: 5px; }
        table { font-size: 8.5pt; }
        th,td { padding: 5px 7px; border: 1px solid #dce5e7; }
        th { color: #244652; background: #eef4f4; font-weight: 700; }
        tbody tr:nth-child(even) { background: #f8fbfb; }
        .chart-grid { gap: 7px; }
        .chart-row { gap: 4px; }
        .chart-track { height: 9px; border: 0; background: #e8eff0; }
        .chart-fill { box-shadow: none; }
        .analysis-grid { grid-template-columns: 1.05fr .95fr; gap: 9px; }
        .pdf-chart-stack { grid-template-columns: minmax(0,1fr); gap: 14px; }
        .pdf-chart-stack>.card { min-width: 0; padding: 14px; }
        .pdf-chart-stack>.card:first-child { grid-column: auto; }
        .pdf-chart-stack svg { display: block; width: 100%; max-height: none; }
        .muted { font-size: 8pt; color: #687b82; }
        .pdf-kpi-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
        .pdf-kpi { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
        .pdf-kpi span,.pdf-kpi small { color: #687b82; font-size: 8pt; }
        .pdf-kpi strong { color: #123f4c; font-size: 15pt; overflow-wrap: anywhere; }
        .compact-kpis { margin-top: 8px; }
        .coverage-tags { display: flex; flex-wrap: wrap; gap: 5px; }
        .coverage-tags span { padding: 3px 7px; border-radius: 999px; background: #eef4f4; color: #244652; font-size: 8pt; }
        @media print {
          @page { size: A4 portrait; margin: 10mm 11mm; }
          body { max-width: none; margin: 0; padding: 0; font-size: 9pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .section { margin-top: 10px; }
          .analysis-grid { grid-template-columns: 1.05fr .95fr; }
          .meta-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
          .pdf-chart-stack { grid-template-columns: minmax(0,1fr); gap: 12px; }
          h2,.pdf-subsection h3 { break-after: avoid; page-break-after: avoid; }
          thead { display: table-header-group; }
          tr,.card,.meta-card { break-inside: avoid; page-break-inside: avoid; }
          .pdf-subsection { break-inside: auto; page-break-inside: auto; }
          a { color: #0f5260; text-decoration: none; }
        }
      </style>
    </head>
    <body>
      <section class="hero">
        <h1>${escapeHtml(areaName)}</h1>
        <p class="muted">Koordinat: ${escapeHtml(coordinates)}</p>
        <div class="meta-grid">
          <div class="meta-card">
            <strong>Alamat acuan</strong>
            <p>${escapeHtml(streetNameEl.textContent || "-")}</p>
          </div>
          <div class="meta-card">
            <strong>Ringkasan keputusan</strong>
            <p>${escapeHtml(decision.recommendation || "-")} | Confidence ${escapeHtml(quality.overall_confidence || "-")}</p>
          </div>
        </div>
      </section>

      <section class="section">
        <h2>Peta Lokasi Analisa</h2>
        <div class="card">
          <p>Lokasi pusat analisa: ${escapeHtml(coordinates)}</p>
          <p><a href="${escapeAttribute(mapLink)}" target="_blank" rel="noopener">Buka titik analisa di Google Maps</a></p>
        </div>
      </section>

      <section class="section">
        <h2>Jumlah Masing-Masing POI</h2>
        <div class="card pdf-kpi"><span>Total titik terpetakan</span><strong>${escapeHtml(formatNumber(allPois.length))}</strong></div>
      </section>

      <section class="section">
        <h2>Ringkasan Cakupan Radius 3 km</h2>
        <div class="pdf-kpi-grid">
          <div class="card pdf-kpi"><span>Kelurahan terjangkau</span><strong>${escapeHtml(formatNumber(areaCoverage.length))}</strong></div>
          <div class="card pdf-kpi"><span>Rata-rata ZNT / m²</span><strong>${landValueSummary?.average != null ? escapeHtml(formatCurrency(landValueSummary.average)) : "-"}</strong></div>
          <div class="card pdf-kpi"><span>Median ZNT / m²</span><strong>${landValueSummary?.median != null ? escapeHtml(formatCurrency(landValueSummary.median)) : "-"}</strong></div>
          <div class="card pdf-kpi"><span>Titik sampel tanah</span><strong>${escapeHtml(formatNumber(landValueSummary?.sampleCount || 0))}</strong></div>
        </div>
        <p class="muted">Rata-rata ZNT dihitung dari nilai tengah range pada titik sampel yang berhasil ditemukan. Grafik penggunaan tanah menunjukkan proporsi kategori pada titik sampel, bukan proporsi luas bidang.</p>
        <div class="card" style="margin-top:14px;">
          <h3>Grafik Sebaran Kelas Nilai Tanah</h3>
          ${landValueChartItems.length ? buildPdfBarChart(landValueChartItems) : '<p class="muted">Grafik belum tersedia karena tidak ada kelas nilai tanah yang dikembalikan untuk titik sampel.</p>'}
          <p class="muted">Grafik menunjukkan jumlah titik sampel pada setiap kelas nilai tanah, bukan jumlah bidang tanah.</p>
        </div>
        <div class="card" style="margin-top:10px;">
          <h3>Rata-rata penggunaan tanah dalam radius 3 km</h3>
          ${landValueSummary?.majorityLandUse ? `<p><b>Jenis terbanyak:</b> ${escapeHtml(landValueSummary.majorityLandUse.label)} — ${escapeHtml(formatNumber(landValueSummary.majorityLandUse.count))} dari ${escapeHtml(formatNumber(landUseSampleCount))} titik (${landUseSampleCount ? ((landValueSummary.majorityLandUse.count / landUseSampleCount) * 100).toFixed(1) : 0}%).</p>` : ""}
          ${landUseChartItems.length ? buildPdfBarChart(landUseChartItems, { valueFormatter: (value) => `${Number(value).toFixed(1)}%` }) : '<p class="muted">Grafik penggunaan tanah belum tersedia karena tidak ada hasil identifikasi.</p>'}
          <p class="muted">Persentase dihitung dari kategori penggunaan tanah yang teridentifikasi pada titik sampel; bukan estimasi persentase luas wilayah.</p>
        </div>
        <p class="muted">Nilai tanah adalah sampel titik yang tersebar di dalam radius 3 km; hasil mengikuti cakupan layer BIG ZNT/BHUMI dan tidak mewakili setiap bidang tanah.</p>
      </section>

      <section class="section">
        <h2>Grafik Distribusi POI (${escapeHtml(formatNumber(allPois.length))})</h2>
        <div class="card"><h3>12 kategori POI terbanyak</h3>${poiChartHtml}<p class="muted">Menampilkan kategori dengan titik terbanyak; total ${escapeHtml(formatNumber(groupedPois.length))} kategori.</p></div>
      </section>

      <section class="section">
        <h2>Market Sizing & Potensi Pendapatan Investor</h2>
        <div class="analysis-grid">
          <div class="card">
            <div class="chart-grid">
              ${barHtml}
            </div>
          </div>
          <div class="pdf-kpi-grid">
            <div class="card pdf-kpi"><span>Benchmark wilayah</span><strong>${escapeHtml(formula.region_benchmark || "-")}</strong></div>
            <div class="card pdf-kpi"><span>Kompetitor</span><strong>${escapeHtml(formatNumber(competitorMap.count_estimate))}</strong></div>
            <div class="card pdf-kpi"><span>Market size (setara anak)</span><strong>${marketSizeChildren != null ? `${escapeHtml(formatNumber(marketSizeChildren))} anak` : "-"}</strong></div>
            <div class="card pdf-kpi"><span>Potensi omzet kapasitas penuh / tahun</span><strong>${escapeHtml(formatCurrency(market.market_size))}</strong></div>
            <div class="card pdf-kpi"><span>TAM · SAM · SOM</span><strong>${escapeHtml(`${formatNumber(market.tam)} · ${formatNumber(market.sam)} · ${formatNumber(market.som)}`)}</strong></div>
          </div>
        </div>
        <div class="card market-formula-card">
          <h3>Rumus dan asumsi utama</h3>
          <p><b>TAM · total pasar:</b> ${escapeHtml(formatNumber(market.tam))} anak usia 2–7 tahun di area analisa.</p>
          <p><b>SAM · pasar yang dapat dilayani:</b> TAM × ${(samFactor * 100).toFixed(0)}% faktor wilayah (${escapeHtml(formula.pricing_segment || formula.region_benchmark || "segmentasi area")}) = <b>${escapeHtml(formatNumber(market.sam))} anak</b>.</p>
          <p><b>SOM · target realistis:</b> SAM × ${(midPenetrationRate * 100).toFixed(0)}% penetrasi, dibatasi kapasitas cabang maksimum ${escapeHtml(formatNumber(branchCapacityMax))} siswa = <b>${escapeHtml(formatNumber(market.som))} siswa</b>.</p>
          <p><b>Market Size · kapasitas pasar saat ini:</b> ${escapeHtml(formatNumber(formula.competitor_poi_count))} kompetitor × ${escapeHtml(formatNumber(formula.average_capacity_benchmark))} kursi rata-rata = <b>${marketSizeChildren != null ? `${escapeHtml(formatNumber(marketSizeChildren))} kursi anak` : "belum tersedia"}</b>.</p>
          <p><b>Potensi omzet kapasitas penuh/tahun:</b> kompetitor × kapasitas rata-rata × SPP ${escapeHtml(formatCurrency(fixedMonthlyFee))}/bulan × 12 = <b>${escapeHtml(formatCurrency(market.market_size))}/tahun</b>.</p>
          <p><b>Proyeksi omzet target SOM:</b> ${escapeHtml(formatNumber(market.som))} siswa × SPP ${escapeHtml(formatCurrency(fixedMonthlyFee))}/bulan × 12 = <b>${escapeHtml(formatCurrency(scenarios?.mid?.annual_revenue ?? ((Number(market.som) || 0) * fixedMonthlyFee * 12)))}/tahun</b>.</p>
          <p class="muted">TAM/SAM/SOM mengukur permintaan anak; Market Size kursi mengukur kapasitas pesaing yang terdata. Potensi omzet kapasitas penuh bukan pendapatan aktual dan belum mengurangi okupansi. Validasi dengan survei keterisian kursi dan kesediaan bayar.</p>
        </div>
        <div class="analysis-grid">
          <div class="card">
            <h3>Target siswa menurut penetrasi SAM</h3>${marketShareChartHtml}
          </div>
          <div class="card">
            <h3>Potensi revenue tahunan</h3>${scenarioRevenueChartHtml}
            <div class="pdf-kpi-grid compact-kpis"><div class="pdf-kpi"><span>Market share</span><strong>${escapeHtml(market.market_share != null ? `${market.market_share}%` : "-")}</strong></div><div class="pdf-kpi"><span>Market gap</span><strong>${escapeHtml(formatNumber(market.market_gap))}</strong></div></div>
            <p class="muted">Market Share Backend membandingkan target siswa SOM dengan total kapasitas kompetitor yang terdata. Nilai ini menunjukkan porsi terhadap kapasitas pesaing, bukan penetrasi SAM.</p>
          </div>
        </div>
      </section>

      <section class="section">
        <h2>Demografi Dukcapil</h2>
        <div class="card">
          ${buildPdfDemographyCharts(demographyReport)}
        </div>
      </section>
      ${nielsenSes ? `<section class="section"><h2>SES Rumah Tangga · Metode Nielsen</h2><div class="pdf-kpi-grid"><div class="card pdf-kpi"><span>Skor gabungan</span><strong>${nielsenSes.score} / 26</strong></div><div class="card pdf-kpi"><span>Kelas sosial ekonomi</span><strong>${escapeHtml(nielsenSes.segment)}</strong></div></div><p class="muted">Skor dihitung dari pengeluaran pangan bulanan, sumber air minum, energi memasak, dan daya listrik rumah sesuai tabel skoring GEOTENCY. Skor komponen: pangan ${nielsenSes.components.food}, air ${nielsenSes.components.water}, energi ${nielsenSes.components.cooking}, listrik ${nielsenSes.components.electricity}.</p></section>` : ""}
    </body>
    </html>
  `;
}

function parseLandValueRange(raw) {
  if (raw == null || raw === "") return null;
  const parts = String(raw).match(/\d{1,3}(?:[.,]\d{3})+|\d+/g) || [];
  const values = parts.map((part) => Number(part.replace(/[.,]/g, ""))).filter((value) => Number.isFinite(value) && value >= 10000);
  return values.length > 1 ? (values[0] + values[1]) / 2 : values[0] ?? null;
}

function getPdfFeatureProperties(payload) {
  const feature = payload?.result?.features?.[0] || payload?.result?.data?.features?.[0];
  if (feature?.properties || feature?.attributes) return feature.properties || feature.attributes;
  if (Array.isArray(payload?.result?.data)) return payload.result.data[0] || {};
  return payload?.result?.data || {};
}

function getPdfProperty(properties, names = []) {
  for (const name of names) {
    const key = Object.keys(properties || {}).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
    const value = key ? properties[key] : null;
    if (value != null && value !== "") return value;
  }
  return null;
}

async function collectPdfLandValueSamples() {
  const { lat, lon } = currentMapContext;
  const radiusKm = 3;
  const spacingKm = 0.9;
  const rowSpacingKm = spacingKm * Math.sqrt(3) / 2;
  const longitudeScale = 111.32 * Math.cos((lat * Math.PI) / 180);
  const points = [];
  for (let row = -Math.ceil(radiusKm / rowSpacingKm); row <= Math.ceil(radiusKm / rowSpacingKm); row += 1) {
    const yKm = row * rowSpacingKm;
    const xOffsetKm = Math.abs(row % 2) ? spacingKm / 2 : 0;
    for (let column = -Math.ceil(radiusKm / spacingKm); column <= Math.ceil(radiusKm / spacingKm); column += 1) {
      const xKm = column * spacingKm + xOffsetKm;
      if ((xKm * xKm) + (yKm * yKm) > radiusKm * radiusKm) continue;
      points.push([
        lat + (yKm / 111.32),
        lon + (xKm / longitudeScale),
      ]);
    }
  }
  const samplePoint = async (sampleLat, sampleLon, layer) => {
    const halfDegree = 0.005;
    const body = {
      service_layer_name: layer, query_layers: layer, lat: sampleLat, lng: sampleLon,
      width: 512, height: 512, bbox: [sampleLon - halfDegree, sampleLat - halfDegree, sampleLon + halfDegree, sampleLat + halfDegree].join(","),
      x: 256, y: 256, sample: layer === "umum:ZNTRANGE" || layer === "umum:nbt3",
    };
    const response = await fetch(`${API_BASE}/api/bhumi-identify`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    return { payload, properties: getPdfFeatureProperties(payload) };
  };
  const samples = [];
  const landUseCounts = new Map();
  const sources = new Set();
  for (let offset = 0; offset < points.length; offset += 4) {
    const batch = points.slice(offset, offset + 4);
    const settled = await Promise.all(batch.map(async ([sampleLat, sampleLon], index) => {
      const sampleIndex = offset + index;
      const [valueResult, useResult] = await Promise.allSettled([
        samplePoint(sampleLat, sampleLon, "umum:ZNTRANGE"),
        samplePoint(sampleLat, sampleLon, "umum:PenggunaanTanah"),
      ]);
      const label = `Titik sampel ${sampleIndex + 1}`;
      let landValue = null;
      if (valueResult.status === "fulfilled") {
        const { payload, properties } = valueResult.value;
        const value = getPdfProperty(properties, ["range", "RANGENILAI", "nilai_tanah", "nilai"]);
        if (value != null && value !== "") {
          landValue = { label, value: String(value), price: parseLandValueRange(value) };
          if (payload.source) sources.add(payload.source);
        }
      }
      if (useResult.status === "fulfilled") {
        const { payload, properties } = useResult.value;
        const useValue = getPdfProperty(properties, ["GUNATANAH", "NAMAOBJ", "ptnobjname", "ptnsbjname", "namobj", "fcode"]);
        if (useValue != null && String(useValue).trim()) {
          const name = String(useValue).trim();
          landUseCounts.set(name, (landUseCounts.get(name) || 0) + 1);
          if (payload.source) sources.add(payload.source);
        }
      }
      return landValue;
    }));
    samples.push(...settled.filter(Boolean));
  }
  const prices = samples.map((sample) => sample.price).filter(Number.isFinite).sort((a, b) => a - b);
  const majorityEntry = [...landUseCounts.entries()].sort((a, b) => b[1] - a[1])[0] || null;
  const landUseSampleCount = [...landUseCounts.values()].reduce((sum, count) => sum + count, 0);
  const rangeCounts = samples.reduce((counts, sample) => {
    counts[sample.value] = (counts[sample.value] || 0) + 1;
    return counts;
  }, {});
  const middle = Math.floor(prices.length / 2);
  return {
    samples, sampleCount: samples.length, rangeCounts,
    average: prices.length ? prices.reduce((sum, value) => sum + value, 0) / prices.length : null,
    median: prices.length ? (prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2) : null,
    majorityLandUse: majorityEntry ? { label: majorityEntry[0], count: majorityEntry[1] } : null,
    landUseCounts: Object.fromEntries(landUseCounts), landUseSampleCount,
    source: `${[...sources].join(", ") || "BIG ZNT / BHUMI"} (${samples.length} titik ZNT dan ${landUseSampleCount} titik penggunaan tanah, tersebar pada grid 0,9 km di radius 3 km)`,
  };
}

function openPdfPoiPicker() {
  const allPois = dedupeMapPois([...latestBasePois, ...latestHotmapPois]);
  let dialog = document.getElementById("pdf-poi-picker");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "pdf-poi-picker";
    dialog.style.cssText = "width:min(760px,94vw);max-height:86vh;border:1px solid #cbd5e1;border-radius:14px;padding:0;box-shadow:0 24px 70px #0f172a66;color:#0f172a";
    document.body.appendChild(dialog);
  }
  const groups = Array.from(allPois.reduce((map, poi, index) => {
    const name = poi.categoryLabel || poi.category || "Lainnya";
    if (!map.has(name)) map.set(name, []);
    map.get(name).push({ poi, index });
    return map;
  }, new Map()).entries());
  dialog.innerHTML = `<div style="padding:20px;border-bottom:1px solid #e2e8f0"><h2 style="margin:0 0 6px">Pilih POI untuk PDF</h2><p style="margin:0;color:#64748b">Centang titik yang ingin disertakan. Pilihan berlaku per kategori atau per POI.</p></div><div style="padding:12px 20px;border-bottom:1px solid #e2e8f0"><label style="font-weight:700"><input type="checkbox" data-select-all checked> Pilih semua (${allPois.length})</label></div><div style="padding:8px 20px;overflow:auto;max-height:55vh">${groups.length ? groups.map(([category, entries], groupIndex) => `<section style="padding:10px 0;border-bottom:1px solid #e2e8f0"><label style="font-weight:700"><input type="checkbox" data-group-toggle="${groupIndex}" checked> ${escapeHtml(category)} (${entries.length})</label><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:6px 14px;margin:10px 0 0 22px">${entries.map(({ poi, index }) => `<label style="font-size:13px;display:flex;gap:7px;align-items:flex-start"><input type="checkbox" data-poi-index="${index}" data-group="${groupIndex}" checked><span>${escapeHtml(poi.name || "POI")}${poi.tags?.address ? `<small style="display:block;color:#64748b">${escapeHtml(poi.tags.address)}</small>` : ""}</span></label>`).join("")}</div></section>`).join("") : '<p>Belum ada POI. PDF tetap dapat dibuat tanpa daftar POI.</p>'}</div><div style="padding:14px 20px;display:flex;justify-content:flex-end;gap:10px;border-top:1px solid #e2e8f0"><button type="button" data-cancel style="padding:9px 16px">Batal</button><button type="button" data-continue style="padding:9px 16px;background:#2563eb;color:white;border:0;border-radius:8px;font-weight:700">Lanjutkan ke PDF</button></div>`;
  const itemCheckboxes = [...dialog.querySelectorAll("input[data-poi-index]")];
  const selectAll = dialog.querySelector("[data-select-all]");
  selectAll.addEventListener("change", () => itemCheckboxes.forEach((input) => { input.checked = selectAll.checked; }));
  dialog.querySelectorAll("[data-group-toggle]").forEach((toggle) => toggle.addEventListener("change", () => {
    dialog.querySelectorAll(`input[data-group="${toggle.dataset.groupToggle}"]`).forEach((input) => { input.checked = toggle.checked; });
    selectAll.checked = itemCheckboxes.every((input) => input.checked);
  }));
  itemCheckboxes.forEach((input) => input.addEventListener("change", () => {
    const groupItems = [...dialog.querySelectorAll(`input[data-group="${input.dataset.group}"]`)];
    const groupToggle = dialog.querySelector(`[data-group-toggle="${input.dataset.group}"]`);
    if (groupToggle) groupToggle.checked = groupItems.every((item) => item.checked);
    selectAll.checked = itemCheckboxes.every((item) => item.checked);
  }));
  dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
  dialog.querySelector("[data-continue]").addEventListener("click", () => {
    const selectedIndexes = new Set(itemCheckboxes.filter((input) => input.checked).map((input) => Number(input.dataset.poiIndex)));
    const selectedPois = allPois.filter((_, index) => selectedIndexes.has(index));
    dialog.close();
    downloadPdfReport(selectedPois);
  });
  if (!dialog.open) dialog.showModal();
}

async function downloadPdfReport(selectedPois = []) {
  if (!currentMapContext) {
    setStatus("Masukkan koordinat lokasi terlebih dahulu sebelum mengunduh rangkuman PDF.", true);
    return;
  }

  const reportWindow = window.open("", "_blank", "width=1200,height=900");
  if (!reportWindow) {
    setStatus("Popup diblokir browser. Izinkan popup untuk membuat PDF.", true);
    return;
  }
  reportWindow.document.write("<p style='font-family:Arial;padding:24px'>Menunggu analisa lokasi selesai sebelum menyusun rangkuman PDF...</p>");
  setStatus("Menyiapkan rangkuman PDF...");
  const analysisWaitStartedAt = Date.now();
  while (isProcessing && Date.now() - analysisWaitStartedAt < 180000) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  let landValueSummary = null;
  try {
    if (currentMapContext) {
      setStatus("Mengambil sampel nilai tanah dan penggunaan tanah di radius 3 km...");
      landValueSummary = await collectPdfLandValueSamples();
    }
  }
  catch (error) { console.warn("PDF land value samples unavailable:", error); }

  reportWindow.document.open();
  reportWindow.document.write(buildPdfReportHtml(landValueSummary, selectedPois));
  reportWindow.document.close();
  reportWindow.focus();
  setStatus("Rangkuman siap. Pada dialog cetak, pilih Save as PDF untuk menyimpan berkas.");
  setTimeout(() => {
    reportWindow.print();
  }, 1200);
}

async function getStructuredAiAnalysis(context, signal) {
  const response = await fetch(`${API_BASE}/api/structured-analysis`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(context),
    signal,
  });

  if (!response.ok) {
    let detail = "";
    try {
      const payload = await response.json();
      detail = payload.detail || payload.error || "";
    } catch {
      detail = "";
    }
    throw new Error(detail ? `Structured analysis error ${response.status}: ${detail}` : `Structured analysis error ${response.status}`);
  }

  return response.json();
}

async function getAiAnalysis(context, signal) {
  const response = await fetch(`${API_BASE}/api/ai-analysis`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(context),
    signal,
  });

  if (!response.ok) {
    let detail = "";
    try {
      const payload = await response.json();
      detail = payload.detail || payload.error || "";
    } catch {
      detail = "";
    }
    throw new Error(detail ? `AI backend error ${response.status}: ${detail}` : `AI backend error ${response.status}`);
  }

  const parsed = await response.json();
  return {
    suitabilityLabel: parsed.suitabilityLabel || "Perlu validasi lapangan",
    analysis: parsed.analysis || "Analisa area tidak tersedia.",
    recommendation: parsed.recommendation || "Rekomendasi area tidak tersedia.",
  };
}

async function getDeepResearchAnalysis(context, signal) {
  const response = await fetch(`${API_BASE}/api/deep-research-analysis`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(context),
    signal,
  });

  if (!response.ok) {
    let detail = "";
    try {
      const payload = await response.json();
      detail = payload.detail || payload.error || "";
    } catch {
      detail = "";
    }
    throw new Error(detail ? `Deep research backend error ${response.status}: ${detail}` : `Deep research backend error ${response.status}`);
  }

  const parsed = await response.json();
  return {
    headline: parsed.headline || "Riset mendalam belum tersedia.",
    accessibility: parsed.accessibility || "Uraian aksesibilitas belum tersedia.",
    demography: parsed.demography || "Uraian demografi belum tersedia.",
    marketNeed: parsed.marketNeed || "Uraian kebutuhan pasar belum tersedia.",
    facilitiesEnvironment: parsed.facilitiesEnvironment || "Uraian fasilitas dan lingkungan belum tersedia.",
    promotionPartnership: parsed.promotionPartnership || "Uraian potensi promosi dan kerjasama belum tersedia.",
    digitalFootprint: parsed.digitalFootprint || "Uraian digital footprint belum tersedia.",
    digitalFootprintExamples: Array.isArray(parsed.digitalFootprintExamples) ? parsed.digitalFootprintExamples : [],
    digitalFootprintReferences: Array.isArray(parsed.digitalFootprintReferences) ? parsed.digitalFootprintReferences : [],
    sourceDetails: Array.isArray(parsed.sourceDetails) ? parsed.sourceDetails : [],
    marketSizeShare: parsed.marketSizeShare || "Estimasi market size dan market share belum tersedia.",
    implication: parsed.implication || "Implikasi bisnis belum tersedia.",
    sourcesUsed: Array.isArray(parsed.sourcesUsed) ? parsed.sourcesUsed : [],
  };
}

function summarizePois(pois = []) {
  const safePois = Array.isArray(pois) ? pois : [];
  const counts = { total: 0, positive: 0, risk: 0, neutral: 0 };
  const categoryCounts = {};

  safePois.forEach((poi) => {
    if (!poi) return;
    counts.total += 1;
    if (typeof counts[poi.signal] === "number") {
      counts[poi.signal] += 1;
    } else {
      counts.neutral += 1;
    }
    categoryCounts[poi.category] = (categoryCounts[poi.category] || 0) + 1;
  });

  return {
    counts,
    categoryCounts,
    categories: {
      ...categoryCounts,
      familyServices: (categoryCounts["family-services"] || 0) + (categoryCounts["kids-store"] || 0),
    },
  };
}

function getTopPois(pois = [], signal, limit = 10) {
  const safePois = Array.isArray(pois) ? pois : [];
  return safePois
    .filter((poi) => poi && poi.signal === signal)
    .slice(0, limit)
    .map((poi) => `${poi.name || "POI"} (${poi.categoryLabel || poi.category || ""} - ${getPoiSourceLabel(poi.source)})`);
}

function getTopPoiEntries(pois = [], signal, limit = 10) {
  const safePois = Array.isArray(pois) ? pois : [];
  return safePois
    .filter((poi) => poi && poi.signal === signal)
    .slice(0, limit)
    .map((poi) => ({
      name: poi.name || "POI",
      categoryLabel: poi.categoryLabel || poi.category || "",
      source: poi.source || "",
    }));
}

function renderPoiLists(supporting = [], risks = [], poiItems = []) {
  if (supportingPoiEl) {
    supportingPoiEl.innerHTML = supporting.length
      ? supporting.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
      : "<li>Belum ada POI pendukung yang menonjol.</li>";
  }

  if (riskPoiEl) {
    riskPoiEl.innerHTML = risks.length
      ? risks.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
      : "<li>Tidak ada POI risiko yang dominan dalam hasil saat ini.</li>";
  }

  renderPoiEvidencePanel(
    getTopPoiEntries(poiItems, "positive"),
    getTopPoiEntries(poiItems, "risk"),
    latestPoiMeta,
  );
}

function renderPoiEvidencePanel(supporting = [], risks = [], meta = {}) {
  if (!poiEvidencePanelEl) {
    return;
  }

  const buildList = (items, emptyLabel) => items.length
    ? items.slice(0, 8).map((item) => {
      const name = typeof item === "string" ? item : item?.name || "-";
      const metaLabel = typeof item === "object" && item
        ? [item.categoryLabel, getPoiSourceLabel(item.source)].filter(Boolean).join(" - ")
        : "";
      return `
        <li>
          <strong>${escapeHtml(name)}</strong>
          ${metaLabel ? `<span>${escapeHtml(metaLabel)}</span>` : ""}
        </li>
      `;
    }).join("")
    : `<li class="poi-empty-item">${escapeHtml(emptyLabel)}</li>`;

  if (supportingPoiVisibleEl) {
    supportingPoiVisibleEl.innerHTML = buildList(supporting, "Belum ada POI pendukung yang menonjol.");
  }
  if (riskPoiVisibleEl) {
    riskPoiVisibleEl.innerHTML = buildList(risks, "Belum ada POI risiko yang dominan.");
  }

  const sourceLabel = ["google-maps-crawl", "google-maps-crawl-only"].includes(meta?.sourceMode)
    ? "Google Maps asli"
    : ["mix-search", "mix-search-fallback"].includes(meta?.sourceMode)
      ? "Mix Search (Hunian ArcGIS + POI lain Google Maps)"
    : ["arcgis-places", "arcgis-places-fallback"].includes(meta?.sourceMode)
      ? "ArcGIS Places"
    : ["google-maps-crawl-fallback", "openstreetmap-fallback"].includes(meta?.sourceMode)
      ? "Crawl sementara"
      : meta?.sourceMode === "openstreetmap"
        ? "OpenStreetMap / Overpass"
      : "Sumber POI aktif";
  const sourceCount = Array.isArray(meta?.crawlPlan) ? meta.crawlPlan.length : 0;
  const sourcePill = poiEvidencePanelEl.querySelector(".pill-muted");
  if (sourcePill) {
    sourcePill.textContent = sourceLabel;
  }
  poiEvidencePanelEl.setAttribute("data-mode", meta?.sourceMode || "");
  poiEvidencePanelEl.setAttribute("data-source-label", sourceLabel);
  poiEvidencePanelEl.setAttribute("data-source-count", String(sourceCount));
}

function renderPoiSources(meta = {}, pois = []) {
  if (!poiSourceBox) return;
  const sourceSet = new Set((pois || []).map((poi) => poi?.source).filter(Boolean));
  const chips = [];

  if (sourceSet.has("google-maps-crawl")) {
    chips.push('<span class="source-chip-inline">Google Maps Crawl</span>');
  }
  if (sourceSet.has("hotmap-v2-extension")) {
    chips.push('<span class="source-chip-inline">Hotmap V2 Extension</span>');
  }
  if (sourceSet.has("google-places")) {
    chips.push('<span class="source-chip-inline">Google Places</span>');
  }
  if (sourceSet.has("overpass")) {
    chips.push('<span class="source-chip-inline">OpenStreetMap / Overpass</span>');
  }
  if (sourceSet.has("arcgis-places")) {
    chips.push('<span class="source-chip-inline">ArcGIS Places</span>');
  }

  const notes = [];
  if (meta.usedGoogleMapsCrawler) {
    notes.push("Marker peta diprioritaskan dari Google Maps Crawl untuk hunian, kids education, dan affiliate.");
  }
  if (meta.hotmapV2InRadius) {
    notes.push(`Hotmap V2 menyumbang ${meta.hotmapV2InRadius} titik dalam radius aktif.`);
  }
  if (meta.backendHotmapInRadius) {
    notes.push(`Backend crawl berbasis Hotspot V2 menambahkan ${meta.backendHotmapInRadius} titik ke peta.`);
  }
  if (meta.usedGooglePlaces) {
    notes.push("Google Places API aktif.");
  }

  poiSourceBox.innerHTML = chips.length
    ? `<div>${chips.join("")}</div><div>${escapeHtml(notes.join(" ") || "POI digabung dari beberapa sumber.")}</div>`
    : "Sumber POI tidak tersedia.";
}

function renderResearchSources(research = {}) {
  if (!researchSourceBox) return;
  const sources = Array.isArray(research.sources) ? research.sources : [];
  const summary = research.summary || "";

  if (!sources.length && !summary) {
    researchSourceBox.textContent = "Sumber riset eksternal tidak tersedia.";
    return;
  }

  researchSourceBox.innerHTML = `
    <div><strong>Riset eksternal:</strong> ${escapeHtml(summary || "Tersedia.")}</div>
    <div class="research-links">
      ${sources.map((source) => `<a href="${escapeAttribute(source.url)}" target="_blank" rel="noreferrer">${escapeHtml(source.label)}</a>`).join("")}
    </div>
  `;
}

function formatNumber(value) {
  if (value == null || Number.isNaN(Number(value))) {
    return "-";
  }

  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Number(value));
}

function formatCurrency(value) {
  if (value == null || Number.isNaN(Number(value))) {
    return "-";
  }

  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function formatTextList(items = []) {
  const filtered = (items || []).filter(Boolean);
  return filtered.length ? filtered.join(", ") : "-";
}

function buildTableSection(title, rows = []) {
  return `
    <div class="narrative-block">
      <h4>${escapeHtml(title)}</h4>
      <table class="narrative-table">
        <tbody>
          ${rows.map((row) => `
            <tr>
              <th>${escapeHtml(row.label)}</th>
              <td>${escapeHtml(row.value)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function formatJsonKeyLabel(key = "") {
  return String(key)
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatJsonValue(value) {
  if (value == null) {
    return "-";
  }
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? formatNumber(value)
      : new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(value);
  }
  if (typeof value === "boolean") {
    return value ? "Ya" : "Tidak";
  }
  if (Array.isArray(value)) {
    return value.length ? value.map((item) => {
      if (item && typeof item === "object") {
        return JSON.stringify(item);
      }
      return String(item);
    }).join(", ") : "-";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

function buildNestedJsonTables(title, data, level = 0) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return "";
  }

  const primitiveRows = [];
  const nestedSections = [];

  Object.entries(data).forEach(([key, value]) => {
    if (key === "raw_attributes") {
      return;
    }

    if (value && typeof value === "object" && !Array.isArray(value)) {
      nestedSections.push(buildNestedJsonTables(formatJsonKeyLabel(key), value, level + 1));
      return;
    }

    primitiveRows.push({
      label: formatJsonKeyLabel(key),
      value: formatJsonValue(value),
    });
  });

  const tableHtml = primitiveRows.length
    ? `
      <table class="narrative-table narrative-table-compact">
        <tbody>
          ${primitiveRows.map((row) => `
            <tr>
              <th>${escapeHtml(row.label)}</th>
              <td>${escapeHtml(row.value)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `
    : "";

  return `
    <div class="demography-json-group level-${level}">
      <h5>${escapeHtml(title)}</h5>
      ${tableHtml}
      ${nestedSections.join("")}
    </div>
  `;
}

function tryParseJsonObject(value) {
  if (!value || typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return null;
  }

  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function buildDemographyTablesFromText(rawText) {
  const text = String(rawText || "").trim();
  if (!text) {
    return "";
  }

  const lines = text.split(/\r?\n/);
  const sections = [];
  let currentSection = {
    title: "Wilayah dan Ringkasan",
    rows: [],
  };

  const pushCurrentSection = () => {
    if (currentSection.rows.length) {
      sections.push(currentSection);
    }
  };

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    if (!trimmed.includes("\t")) {
      pushCurrentSection();
      currentSection = {
        title: trimmed,
        rows: [],
      };
      return;
    }

    const [label, ...valueParts] = trimmed.split("\t");
    currentSection.rows.push({
      label: label.trim(),
      value: valueParts.join(" ").trim() || "-",
    });
  });

  pushCurrentSection();

  return sections.map((section) => `
    <div class="demography-json-group">
      <h5>${escapeHtml(section.title)}</h5>
      <table class="narrative-table narrative-table-compact">
        <tbody>
          ${section.rows.map((row) => `
            <tr>
              <th>${escapeHtml(row.label)}</th>
              <td>${escapeHtml(row.value)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `).join("");
}

function looksLikeDemographyReport(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const keys = Object.keys(value);
  return ["wilayah", "ringkasan", "agama", "penduduk", "status_perkawinan", "kelompok_usia"].some((key) => keys.includes(key));
}

function findDemographyReportDeep(value, seen = new WeakSet()) {
  if (!value || typeof value !== "object") {
    return null;
  }

  if (seen.has(value)) {
    return null;
  }
  seen.add(value);

  if (looksLikeDemographyReport(value)) {
    return value;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findDemographyReportDeep(item, seen);
      if (found) {
        return found;
      }
    }
    return null;
  }

  for (const nestedValue of Object.values(value)) {
    const found = findDemographyReportDeep(nestedValue, seen);
    if (found) {
      return found;
    }
  }

  return null;
}

function findDemographyTextDeep(value, seen = new WeakSet()) {
  if (!value || typeof value !== "object") {
    return "";
  }

  if (seen.has(value)) {
    return "";
  }
  seen.add(value);

  if (typeof value.demography_text === "string" && value.demography_text.trim()) {
    return value.demography_text;
  }
  if (typeof value.formatted_text === "string" && value.formatted_text.trim()) {
    return value.formatted_text;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findDemographyTextDeep(item, seen);
      if (found) {
        return found;
      }
    }
    return "";
  }

  for (const nestedValue of Object.values(value)) {
    const found = findDemographyTextDeep(nestedValue, seen);
    if (found) {
      return found;
    }
  }

  return "";
}

function buildDemographyJsonSection(result) {
  const objectCandidate = result?.demography_report
    || result?.district_analysis?.[0]?.demography?.report
    || tryParseJsonObject(result?.demography_report)
    || tryParseJsonObject(result?.district_analysis?.[0]?.demography?.report)
    || findDemographyReportDeep(result);
  const demographyReport = objectCandidate && typeof objectCandidate === "object" && !Array.isArray(objectCandidate)
    ? objectCandidate
    : null;
  const demographyText = result?.demography_text
    || result?.district_analysis?.[0]?.demography?.formatted_text
    || findDemographyTextDeep(result)
    || "";
  const rawArcgisJson = demographyReport?.raw_attributes && typeof demographyReport.raw_attributes === "object"
    ? buildNestedJsonTables("Raw ArcGIS JSON", demographyReport.raw_attributes)
    : "";

  if (!demographyReport && !demographyText) {
    return `
      <div class="narrative-block">
        <h4>Demografi Dukcapil</h4>
        <p>Data demografi lengkap belum tersedia pada hasil analisa.</p>
      </div>
    `;
  }

  return `
    <div class="narrative-block">
      <h4>Demografi Dukcapil</h4>
      <p>Seluruh data demografi Dukcapil ditampilkan dalam bentuk tabel per kategori.</p>
      <div class="demography-json-layout">
        ${demographyReport
          ? Object.entries(demographyReport)
            .filter(([key]) => key !== "raw_attributes")
            .map(([key, value]) => buildNestedJsonTables(formatJsonKeyLabel(key), value))
            .join("")
          : buildDemographyTablesFromText(demographyText)}
      </div>
      ${rawArcgisJson ? `
        <details class="demography-raw-json">
          <summary>Lihat raw ArcGIS JSON</summary>
          ${rawArcgisJson}
        </details>
      ` : ""}
    </div>
  `;
}

function resetAiAnalysisPanel(message) {
  latestStructuredAnalysis = null;
  latestAiSummary = {
    suitabilityLabel: "",
    analysis: "",
    recommendation: "",
  };
  analysisStatusBanner.textContent = message;
  renderAnalysisDropdown("Hasil analisis akan muncul di sini", `<p>${escapeHtml(message)}</p>`);
  summaryCardEls.forEach((item) => {
    item.textContent = "-";
  });
  if (topDistrictsEl) {
    topDistrictsEl.innerHTML = "<li>Belum ada hasil.</li>";
  }
  if (opportunitySnapshotEl) {
    opportunitySnapshotEl.textContent = "";
  }
  renderPoiBreakdowns([]);
  renderPoiEvidencePanel([], [], latestPoiMeta);
}

function renderLocalAreaAnalysis({ streetName, districtName, cityName, areaCoverage = [], pois = [], research = {} }) {
  const summary = summarizePois(pois);
  const positivePois = getTopPois(pois, "positive", 5);
  const riskPois = getTopPois(pois, "risk", 5);
  const areaNames = (Array.isArray(areaCoverage) ? areaCoverage : [])
    .map((area) => area.subdistrict || area.district || area.city)
    .filter(Boolean);
  const areaLabel = areaNames.length ? areaNames.join(", ") : districtName || "-";
  const recommendation = summary.counts.positive >= summary.counts.risk
    ? "Area masih layak diprioritaskan untuk survei lapangan."
    : "Area perlu diverifikasi lebih hati-hati karena sinyal risiko lebih dominan.";

  latestStructuredAnalysis = null;
  latestAiSummary = {
    suitabilityLabel: summary.counts.positive >= summary.counts.risk ? "Ringkasan Lokal" : "Perlu Cek Lapangan",
    analysis: `Ringkasan area disusun dari ${formatNumber(summary.counts.total || pois.length)} POI dalam radius 3 KM tanpa analisa AI.`,
    recommendation,
  };
  latestDeepResearchSummary = {
    headline: "",
    accessibility: "",
    demography: "",
    marketNeed: "",
    facilitiesEnvironment: "",
    promotionPartnership: "",
    digitalFootprint: "",
    digitalFootprintExamples: [],
    digitalFootprintReferences: [],
    sourceDetails: [],
    marketSizeShare: "",
    implication: "",
    sourcesUsed: [],
  };

  analysisStatusBanner.textContent = `Ringkasan lokal siap untuk ${areaLabel}.`;
  if (topDistrictsEl) {
    topDistrictsEl.innerHTML = areaNames.length
      ? areaNames.slice(0, 5).map((name) => `<li>${escapeHtml(name)}</li>`).join("")
      : `<li>${escapeHtml(districtName || "Wilayah target")}</li>`;
  }
  if (summaryBox) {
    summaryBox.innerHTML = `
      <span class="tag-neutral">${escapeHtml(latestAiSummary.suitabilityLabel)}</span>
      <div>${escapeHtml(latestAiSummary.analysis)}</div>
      <p><strong>Kesimpulan:</strong> ${escapeHtml(latestAiSummary.recommendation)}</p>
    `;
  }
  if (opportunitySnapshotEl) {
    opportunitySnapshotEl.innerHTML = `
      <div class="narrative-block">
        <h4>Ringkasan Lokasi</h4>
        <p>${escapeHtml(`Lokasi berada di ${[streetName, districtName, cityName].filter(Boolean).join(", ") || "wilayah target"} dengan ringkasan radius 3 KM berbasis crawl Google Maps POI.`)}</p>
        <p>${escapeHtml(recommendation)}</p>
      </div>
    `;
  }
  renderAnalysisDropdown(
    `${latestAiSummary.suitabilityLabel || "Ringkasan lokal"} - klik untuk detail`,
    [
      buildTableSection("Ringkasan Area", [
        { label: "Alamat", value: streetName || "-" },
        { label: "Cakupan area", value: areaLabel || "-" },
        { label: "Total POI", value: formatNumber(summary.counts.total) },
        { label: "Sinyal positif", value: formatNumber(summary.counts.positive) },
        { label: "Sinyal risiko", value: formatNumber(summary.counts.risk) },
      ]),
      buildTableSection("Komposisi POI", [
        { label: "Hunian", value: formatNumber(summary.categories.residential) },
        { label: "Kompetitor", value: formatNumber(summary.categories.education) },
        { label: "Affiliate", value: formatNumber(summary.categories.familyServices) },
      ]),
      buildTableSection("Sinyal Lapangan", [
        { label: "POI pendukung", value: formatTextList(positivePois) },
        { label: "POI risiko", value: formatTextList(riskPois) },
        { label: "Riset eksternal", value: research?.summary || "Belum ada ringkasan riset tambahan." },
      ]),
    ].join(""),
  );
  renderPoiEvidencePanel(
    getTopPoiEntries(pois, "positive", 5),
    getTopPoiEntries(pois, "risk", 5),
    latestPoiMeta,
  );
}

function renderAiAnalysisTables(result, fallbackContext = {}) {
  fallbackContext = fallbackContext || {};
  if (!aiAnalysisResultsEl) {
    return;
  }

  const reverseGeocode = result?.location?.reverse_geocode || {};
  const topDistrict = result?.district_analysis?.[0] || {};
  const market = result?.market_estimation || {};
  const unitEconomics = result?.unit_economics || {};
  const competitorMap = result?.competitor_map || {};
  const dataQuality = result?.data_quality || {};
  const marketFormula = market?.market_size_formula || {};
  const decision = result?.decision || {};
  const topDistrictName = topDistrict?.district_name || reverseGeocode.district || fallbackContext.districtName || "-";
  const scenarios = market?.market_size_scenarios || {};

  renderAnalysisDropdown(
    `${decision.recommendation || "Analisa"} - klik untuk detail`,
    [
      buildTableSection("Ringkasan Keputusan", [
        { label: "Decision", value: decision.recommendation || "-" },
        { label: "Confidence", value: dataQuality.overall_confidence || "-" },
        { label: "Market Area", value: topDistrictName },
        { label: "Ringkasan", value: result?.recommendation_summary || decision.reason || "-" },
      ]),
      buildTableSection("Lokasi dan Kompetitor", [
        { label: "Alamat", value: reverseGeocode.display_name || fallbackContext.streetName || "-" },
        { label: "Kecamatan", value: reverseGeocode.district || fallbackContext.districtName || "-" },
        { label: "Kota", value: reverseGeocode.city || fallbackContext.cityName || "-" },
        { label: "Jumlah POI Kompetitor", value: formatNumber(competitorMap.count_estimate) },
        { label: "Density", value: competitorMap.density_level || "-" },
        { label: "Kompetitor Terdekat", value: competitorMap.nearest_distance_km != null ? `${competitorMap.nearest_distance_km} km` : "-" },
        { label: "Distribusi", value: `Bimba ${formatNumber(competitorMap?.type_distribution?.bimba)}, PAUD ${formatNumber(competitorMap?.type_distribution?.paud)}, TK ${formatNumber(competitorMap?.type_distribution?.tk)}, Les ${formatNumber(competitorMap?.type_distribution?.les)}, Daycare ${formatNumber(competitorMap?.type_distribution?.daycare)}` },
      ]),
      buildTableSection("Nama POI Utama", [
        { label: "Total POI", value: formatNumber(fallbackContext.poiCount != null ? fallbackContext.poiCount : latestBasePois.length) },
        { label: "POI pendukung", value: formatTextList(Array.isArray(fallbackContext.supportingPois) ? fallbackContext.supportingPois : []) },
        { label: "POI risiko", value: formatTextList(Array.isArray(fallbackContext.riskPois) ? fallbackContext.riskPois : []) },
      ]),
      buildTableSection("Market Size", [
        { label: "Market Size (anak setara kapasitas kompetitor)", value: market.market_size_children != null ? `${formatNumber(market.market_size_children)} anak` : "-" },
        { label: "Nilai omzet pasar tahunan", value: formatCurrency(market.market_size) },
        { label: "Benchmark wilayah", value: marketFormula.region_benchmark || "-" },
        { label: "Jumlah kompetitor", value: formatNumber(marketFormula.competitor_poi_count) },
        { label: "Rata-rata SPP", value: formatCurrency(marketFormula.average_spp_benchmark ?? marketFormula.spp_monthly) },
        { label: "Sumber SPP", value: marketFormula.spp_source === "tinyfish_research" ? `📊 Web Research (${marketFormula.researched_spp?.count || 0} data)` : "📊 Benchmark regional" },
        { label: "Rata-rata kapasitas", value: marketFormula.average_capacity_benchmark != null ? `${formatNumber(marketFormula.average_capacity_benchmark)} murid` : "-" },
        { label: "Periode", value: formatNumber(marketFormula.annual_multiplier) },
      ]),
      buildTableSection("Simulasi Market Share", [
        { label: "TAM", value: formatNumber(market.tam) },
        { label: "SAM", value: formatNumber(market.sam) },
        { label: "SOM", value: formatNumber(market.som) },
        { label: "Low 1%", value: `Siswa ${formatNumber(scenarios?.low?.students)} | Revenue ${formatCurrency(scenarios?.low?.annual_revenue)}` },
        { label: "Mid 2%", value: `Siswa ${formatNumber(scenarios?.mid?.students)} | Revenue ${formatCurrency(scenarios?.mid?.annual_revenue)}` },
        { label: "High 5%", value: `Siswa ${formatNumber(scenarios?.high?.students)} | Revenue ${formatCurrency(scenarios?.high?.annual_revenue)}` },
      ]),
      buildTableSection("Basis Perhitungan", [
        { label: "Anak usia dini", value: topDistrict?.demography?.early_childhood_population != null ? formatNumber(topDistrict.demography.early_childhood_population) : "-" },
        { label: "Population", value: topDistrict?.demography?.population != null ? formatNumber(topDistrict.demography.population) : "-" },
        { label: "POI kompetitor", value: formatNumber(marketFormula.competitor_poi_count) },
        { label: "Kapasitas per POI", value: formatNumber(marketFormula.max_capacity_per_poi) },
        { label: "SPP bulanan", value: formatCurrency(marketFormula.spp_monthly) },
        { label: "Sumber SPP", value: marketFormula.spp_source === "tinyfish_research" ? `📊 Web Research (${marketFormula.researched_spp?.count || 0} data)` : "📊 Benchmark regional" },
        { label: "Benchmark wilayah", value: marketFormula.region_benchmark || "-" },
        { label: "Range SPP", value: marketFormula.spp_range_min != null && marketFormula.spp_range_max != null ? `${formatCurrency(marketFormula.spp_range_min)} - ${formatCurrency(marketFormula.spp_range_max)}` : "-" },
        { label: "Range kapasitas", value: marketFormula.capacity_range_min != null && marketFormula.capacity_range_max != null ? `${formatNumber(marketFormula.capacity_range_min)} - ${formatNumber(marketFormula.capacity_range_max)} murid` : "-" },
        { label: "Periode", value: formatNumber(marketFormula.annual_multiplier) },
      ]),
      buildTableSection("Sinyal Area", [
        { label: "Opportunity Signals", value: formatTextList(result?.opportunity_signals) },
        { label: "Risk Signals", value: formatTextList(result?.risk_signals) },
        { label: "Aksesibilitas", value: topDistrict?.accessibility?.reasoning || "-" },
        { label: "Demografi", value: topDistrict?.demography?.reasoning || "-" },
        { label: "Market Need", value: topDistrict?.market_needs?.reasoning || "-" },
        { label: "Fasilitas", value: topDistrict?.facilities?.reasoning || "-" },
        { label: "Ekonomi", value: topDistrict?.economy?.reasoning || "-" },
      ]),
      buildDemographyJsonSection(result),
    ].join(""),
  );
  renderPoiEvidencePanel(
    getTopPoiEntries(latestBasePois, "positive"),
    getTopPoiEntries(latestBasePois, "risk"),
    latestPoiMeta,
  );
}

function buildStructuredNarrativeHtml(result, fallbackContext = {}) {
  fallbackContext = fallbackContext || {};
  const decision = result?.decision || {};
  const market = result?.market_estimation || {};
  const unitEconomics = result?.unit_economics || {};
  const competitorMap = result?.competitor_map || {};
  const dataQuality = result?.data_quality || {};
  const topDistrict = result?.district_analysis?.[0] || {};
  const reverseGeocode = result?.location?.reverse_geocode || {};
  const locationText = [
    reverseGeocode.district || fallbackContext.districtName,
    reverseGeocode.city || fallbackContext.cityName,
    reverseGeocode.province || fallbackContext.province,
  ].filter(Boolean).join(", ");
  const demographicText = topDistrict?.demography?.early_childhood_population != null
    ? `${formatNumber(topDistrict.demography.early_childhood_population)} anak usia dini`
    : "data anak usia dini belum lengkap";
  const districtLabel = topDistrict?.district_name || fallbackContext.districtName || "area prioritas";

  return `
    <div class="narrative-block">
      <h4>Ringkasan Lokasi</h4>
      <p>${escapeHtml(`Lokasi berada di ${locationText || "wilayah target"} dengan anchor radius 3 KM. Backend analisa membaca area utama pada ${districtLabel} dan memberi keputusan ${decision.recommendation || "CONSIDER"}.`)}</p>
      <p>${escapeHtml(result?.recommendation_summary || decision.reason || "Ringkasan rekomendasi backend belum tersedia.")}</p>
    </div>
    <div class="narrative-block">
      <h4>Snapshot Inti</h4>
      <table class="narrative-table">
        <tbody>
          <tr><th>District utama</th><td>${escapeHtml(districtLabel)}</td></tr>
          <tr><th>Confidence</th><td>${escapeHtml(dataQuality.overall_confidence || "-")}</td></tr>
          <tr><th>Competitor count</th><td>${escapeHtml(formatNumber(competitorMap.count_estimate))}</td></tr>
          <tr><th>Competitor density</th><td>${escapeHtml(competitorMap.density_level || "-")}</td></tr>
          <tr><th>Nearest competitor</th><td>${escapeHtml(competitorMap.nearest_distance_km != null ? `${competitorMap.nearest_distance_km} km` : "-")}</td></tr>
          <tr><th>Early childhood</th><td>${escapeHtml(demographicText)}</td></tr>
        </tbody>
      </table>
    </div>
    <div class="narrative-block">
      <h4>Market Sizing</h4>
      <table class="narrative-table">
        <tbody>
          <tr><th>TAM</th><td>${escapeHtml(formatNumber(market.tam))}</td></tr>
          <tr><th>SAM</th><td>${escapeHtml(formatNumber(market.sam))}</td></tr>
          <tr><th>SOM</th><td>${escapeHtml(formatNumber(market.som))}</td></tr>
          <tr><th>Market size (setara kapasitas anak)</th><td>${market.market_size_children != null ? `${escapeHtml(formatNumber(market.market_size_children))} anak` : "-"}</td></tr>
          <tr><th>Omzet pasar tahunan</th><td>${escapeHtml(formatCurrency(market.market_size))}</td></tr>
          <tr><th>Market share</th><td>${escapeHtml(market.market_share != null ? `${market.market_share}%` : "-")}</td></tr>
          <tr><th>Potential revenue</th><td>${escapeHtml(formatCurrency(market.potential_revenue))}</td></tr>
          <tr><th>Break even</th><td>${escapeHtml(unitEconomics.break_even_students != null ? `${formatNumber(unitEconomics.break_even_students)} siswa` : "-")}</td></tr>
        </tbody>
      </table>
      <p>${escapeHtml(market.reasoning || "Reasoning market estimation belum tersedia.")}</p>
    </div>
  `;
}

function renderStructuredAnalysis(result, fallbackContext = {}) {
  fallbackContext = fallbackContext || {};
  latestStructuredAnalysis = result || null;

  const aiEnrichment = result?.ai_enrichment || {};
  const decision = result?.decision?.recommendation || "-";
  const confidence = result?.data_quality?.overall_confidence || "-";
  const revenue = formatCurrency(result?.market_estimation?.potential_revenue);
  const breakEven = result?.unit_economics?.break_even_students != null
    ? `${formatNumber(result.unit_economics.break_even_students)} siswa`
    : "-";

  if (summaryCardEls[0]) summaryCardEls[0].textContent = decision;
  if (summaryCardEls[1]) summaryCardEls[1].textContent = confidence;
  if (summaryCardEls[2]) summaryCardEls[2].textContent = revenue;
  if (summaryCardEls[3]) summaryCardEls[3].textContent = breakEven;

  analysisStatusBanner.textContent = result?.recommendation_summary || result?.decision?.reason || "Analisa area berhasil dimuat.";

  const districts = Array.isArray(result?.district_analysis) ? result.district_analysis : [];
  topDistrictsEl.innerHTML = "";
  if (!districts.length) {
    const item = document.createElement("li");
    item.textContent = fallbackContext.districtName || "District analysis belum tersedia.";
    topDistrictsEl.appendChild(item);
  } else {
    districts.slice(0, 3).forEach((entry) => {
      const item = document.createElement("li");
      const score = entry?.score != null ? String(entry.score) : "-";
      const competitorDensity = entry?.market_needs?.competitor_density || entry?.market_needs?.competition_density || "-";
      item.textContent = `${entry?.district_name || "Area sekitar"} (score: ${score}, competitor: ${competitorDensity})`;
      topDistrictsEl.appendChild(item);
    });
  }

  opportunitySnapshotEl.innerHTML = buildStructuredNarrativeHtml(result, fallbackContext);
  renderAiAnalysisTables(result, fallbackContext);

  latestAiSummary = {
    suitabilityLabel: decision,
    analysis: [
      result?.recommendation_summary || result?.decision?.reason || "Analisa area terstruktur berhasil dimuat.",
      aiEnrichment?.buying_power_intel?.segment ? `Segment daya beli: ${aiEnrichment.buying_power_intel.segment}.` : "",
      aiEnrichment?.family_activity_intel?.signal_level ? `Family activity: ${aiEnrichment.family_activity_intel.signal_level}.` : "",
    ].filter(Boolean).join(" "),
    recommendation: result?.decision?.reason || result?.recommendation_summary || "Lanjutkan validasi lapangan sebelum eksekusi.",
  };

  latestDeepResearchSummary = {
    headline: result?.recommendation_summary || "",
    accessibility: topDistrictsEl.textContent || "",
    demography: result?.district_analysis?.[0]?.demography?.reasoning || "",
    marketNeed: result?.market_estimation?.reasoning || "",
    facilitiesEnvironment: result?.district_analysis?.[0]?.facilities?.reasoning || "",
    promotionPartnership: Array.isArray(result?.district_analysis?.[0]?.promotion?.community_links) ? result.district_analysis[0].promotion.community_links.join(" | ") : "",
    digitalFootprint: Array.isArray(result?.district_analysis?.[0]?.digital_footprint?.instagram) ? result.district_analysis[0].digital_footprint.instagram.join(" | ") : "",
    digitalFootprintExamples: Array.isArray(result?.district_analysis?.[0]?.promotion?.child_events) ? result.district_analysis[0].promotion.child_events : [],
    digitalFootprintReferences: Array.isArray(result?.ai_enrichment?.family_activity_intel?.source_links) ? result.ai_enrichment.family_activity_intel.source_links.map((url) => ({ title: url, url })) : [],
    sourceDetails: Array.isArray(result?.competitor_research?.sources) ? result.competitor_research.sources : [],
    marketSizeShare: result?.market_estimation?.reasoning || "",
    implication: result?.decision?.reason || "",
    sourcesUsed: [
      ...(Array.isArray(result?.ai_enrichment?.buying_power_intel?.source_links) ? result.ai_enrichment.buying_power_intel.source_links : []),
      ...(Array.isArray(result?.ai_enrichment?.family_activity_intel?.source_links) ? result.ai_enrichment.family_activity_intel.source_links : []),
    ].slice(0, 8),
  };

  summaryBox.innerHTML = `
    <span class="${getSuitabilityClass(decision)}">${escapeHtml(decision)}</span>
    <div>${escapeHtml(latestAiSummary.analysis)}</div>
    <p><strong>Rekomendasi:</strong> ${escapeHtml(latestAiSummary.recommendation)}</p>
  `;
}

function getSuitabilityClass(label) {
  if (["Sangat cocok", "GO", "STRONG GO"].includes(label)) {
    return "tag-positive";
  }
  if (["Kurang cocok", "NO GO", "WEAK GO"].includes(label)) {
    return "tag-risk";
  }
  return "tag-neutral";
}

function renderSummary(aiResult) {
  latestAiSummary = {
    suitabilityLabel: aiResult.suitabilityLabel || "",
    analysis: aiResult.analysis || "",
    recommendation: aiResult.recommendation || "",
  };
  if (summaryCardEls[0]) summaryCardEls[0].textContent = aiResult.suitabilityLabel || "-";
  if (summaryCardEls[1]) summaryCardEls[1].textContent = "Fallback";
  if (summaryCardEls[2]) summaryCardEls[2].textContent = "-";
  if (summaryCardEls[3]) summaryCardEls[3].textContent = "-";
  analysisStatusBanner.textContent = aiResult.analysis || "Analisa area fallback berhasil dimuat.";
  topDistrictsEl.innerHTML = "<li>Mode fallback aktif. District ranking terstruktur tidak tersedia.</li>";
  opportunitySnapshotEl.innerHTML = `
    <div class="narrative-block">
      <h4>Ringkasan Fallback</h4>
      <p>${escapeHtml(aiResult.analysis || "Analisa area fallback tidak tersedia.")}</p>
      <p>${escapeHtml(aiResult.recommendation || "Rekomendasi fallback tidak tersedia.")}</p>
    </div>
  `;
  summaryBox.innerHTML = `
    <span class="${getSuitabilityClass(aiResult.suitabilityLabel)}">${escapeHtml(aiResult.suitabilityLabel)}</span>
    <div>${escapeHtml(aiResult.analysis)}</div>
    <p><strong>Rekomendasi:</strong> ${escapeHtml(aiResult.recommendation)}</p>
  `;
  renderPoiEvidencePanel(
    getTopPoiEntries(latestBasePois, "positive"),
    getTopPoiEntries(latestBasePois, "risk"),
    latestPoiMeta,
  );
}

function renderDeepResearchLegacy(result) {
  latestDeepResearchSummary = {
    headline: result.headline || "",
    accessibility: result.accessibility || "",
    demography: result.demography || "",
    marketNeed: result.marketNeed || "",
    facilitiesEnvironment: result.facilitiesEnvironment || "",
    promotionPartnership: result.promotionPartnership || "",
    digitalFootprint: result.digitalFootprint || "",
    digitalFootprintExamples: Array.isArray(result.digitalFootprintExamples) ? result.digitalFootprintExamples : [],
    digitalFootprintReferences: Array.isArray(result.digitalFootprintReferences) ? result.digitalFootprintReferences : [],
    marketSizeShare: result.marketSizeShare || "",
    implication: result.implication || "",
    sourcesUsed: Array.isArray(result.sourcesUsed) ? result.sourcesUsed : [],
  };
  const exampleList = (result.digitalFootprintExamples || []).length
    ? `<ul class="poi-list">${result.digitalFootprintExamples.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    : "<p>Contoh kegiatan digital belum tersedia.</p>";
  const referenceLinks = (result.digitalFootprintReferences || []).length
    ? `<div class="research-links">${result.digitalFootprintReferences.map((item) => `
      <div class="research-link-card">
        <a href="${escapeAttribute(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.title || item.url)}</a>
        <div class="research-link-meta">${escapeHtml([item.areaLabel, item.source].filter(Boolean).join(" • ") || "Referensi kegiatan")}</div>
        <div class="research-link-meta">${escapeHtml(item.query || "")}</div>
      </div>
    `).join("")}</div>`
    : "<p>Link referensi kegiatan belum tersedia.</p>";
  deepResearchBox.innerHTML = `
    <span class="tag-neutral">Deep research independen</span>
    <p><strong>${escapeHtml(result.headline)}</strong></p>
    <p><strong>Aksesibilitas:</strong> ${escapeHtml(result.accessibility)}</p>
    <p><strong>Demografi:</strong> ${escapeHtml(result.demography)}</p>
    <p><strong>Kebutuhan pasar:</strong> ${escapeHtml(result.marketNeed)}</p>
    <p><strong>Fasilitas & lingkungan:</strong> ${escapeHtml(result.facilitiesEnvironment)}</p>
    <p><strong>Promosi & kerjasama:</strong> ${escapeHtml(result.promotionPartnership)}</p>
    <p><strong>Digital footprint:</strong> ${escapeHtml(result.digitalFootprint)}</p>
    <p><strong>Contoh referensi kegiatan:</strong></p>
    ${exampleList}
    <p><strong>Link referensi kegiatan:</strong></p>
    ${referenceLinks}
    <p><strong>Market size & share:</strong> ${escapeHtml(result.marketSizeShare || "Belum tersedia")}</p>
    <p><strong>Implikasi:</strong> ${escapeHtml(result.implication)}</p>
    <p><strong>Sumber inti:</strong> ${escapeHtml((result.sourcesUsed || []).join(" | ") || "Mengacu pada sumber resmi yang ditemukan backend.")}</p>
  `;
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

function renderDeepResearch(result) {
  latestDeepResearchSummary = {
    headline: result.headline || "",
    accessibility: result.accessibility || "",
    demography: result.demography || "",
    marketNeed: result.marketNeed || "",
    facilitiesEnvironment: result.facilitiesEnvironment || "",
    promotionPartnership: result.promotionPartnership || "",
    digitalFootprint: result.digitalFootprint || "",
    digitalFootprintExamples: Array.isArray(result.digitalFootprintExamples) ? result.digitalFootprintExamples : [],
    digitalFootprintReferences: Array.isArray(result.digitalFootprintReferences) ? result.digitalFootprintReferences : [],
    sourceDetails: Array.isArray(result.sourceDetails) ? result.sourceDetails : [],
    marketSizeShare: result.marketSizeShare || "",
    implication: result.implication || "",
    sourcesUsed: Array.isArray(result.sourcesUsed) ? result.sourcesUsed : [],
  };

  const exampleList = latestDeepResearchSummary.digitalFootprintExamples.length
    ? `<ul class="poi-list">${latestDeepResearchSummary.digitalFootprintExamples.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    : "<p>Contoh kegiatan digital belum tersedia.</p>";

  const referenceLinks = latestDeepResearchSummary.digitalFootprintReferences.length
    ? `<div class="research-links">${latestDeepResearchSummary.digitalFootprintReferences.map((item) => `
      <div class="research-link-card">
        <a href="${escapeAttribute(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.title || item.label || item.url)}</a>
        <div class="research-link-meta">${escapeHtml([item.areaLabel, item.source].filter(Boolean).join(" | ") || "Referensi kegiatan")}</div>
        <div class="research-link-meta">${escapeHtml(item.query || "")}</div>
      </div>
    `).join("")}</div>`
    : "<p>Link referensi kegiatan belum tersedia.</p>";

  const allReferenceLinks = latestDeepResearchSummary.sourceDetails.length
    ? `<div class="research-links">${latestDeepResearchSummary.sourceDetails.map((item) => `
      <div class="research-link-card">
        <a href="${escapeAttribute(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.title || item.url)}</a>
        <div class="research-link-meta">${escapeHtml([item.category, item.source].filter(Boolean).join(" | ") || "Referensi riset")}</div>
        <div class="research-link-meta">${escapeHtml(item.areaLabel || item.poiName || "")}</div>
        <div class="research-link-meta">${escapeHtml(item.query || item.snippet || "")}</div>
      </div>
    `).join("")}</div>`
    : "<p>Link referensi riset lengkap belum tersedia.</p>";

  deepResearchBox.innerHTML = `
    <span class="tag-neutral">Deep research independen</span>
    <p><strong>${escapeHtml(latestDeepResearchSummary.headline)}</strong></p>
    <p><strong>Aksesibilitas:</strong> ${escapeHtml(latestDeepResearchSummary.accessibility)}</p>
    <p><strong>Demografi:</strong> ${escapeHtml(latestDeepResearchSummary.demography)}</p>
    <p><strong>Kebutuhan pasar:</strong> ${escapeHtml(latestDeepResearchSummary.marketNeed)}</p>
    <p><strong>Fasilitas & lingkungan:</strong> ${escapeHtml(latestDeepResearchSummary.facilitiesEnvironment)}</p>
    <p><strong>Promosi & kerjasama:</strong> ${escapeHtml(latestDeepResearchSummary.promotionPartnership)}</p>
    <p><strong>Digital footprint:</strong> ${escapeHtml(latestDeepResearchSummary.digitalFootprint)}</p>
    <p><strong>Contoh referensi kegiatan:</strong></p>
    ${exampleList}
    <p><strong>Link referensi kegiatan:</strong></p>
    ${referenceLinks}
    <p><strong>Semua link referensi riset:</strong></p>
    ${allReferenceLinks}
    <p><strong>Market size & share:</strong> ${escapeHtml(latestDeepResearchSummary.marketSizeShare || "Belum tersedia")}</p>
    <p><strong>Implikasi:</strong> ${escapeHtml(latestDeepResearchSummary.implication)}</p>
    <p><strong>Sumber inti:</strong> ${escapeHtml((latestDeepResearchSummary.sourcesUsed || []).join(" | ") || "Mengacu pada sumber resmi yang ditemukan backend.")}</p>
  `;

  if (latestStructuredAnalysis && opportunitySnapshotEl) {
    opportunitySnapshotEl.innerHTML += `
      <div class="narrative-block">
        <h4>Deep Research Layer</h4>
        <p>${escapeHtml(latestDeepResearchSummary.headline || "Deep research aktif.")}</p>
        <p><strong>Market size & share:</strong> ${escapeHtml(latestDeepResearchSummary.marketSizeShare || "Belum tersedia.")}</p>
        <p><strong>Implikasi:</strong> ${escapeHtml(latestDeepResearchSummary.implication || "Belum tersedia.")}</p>
      </div>
    `;
  }
}

function parseCoordinates(rawValue) {
  const raw = String(rawValue || "").trim();
  if (!raw) {
    throw new Error("Masukkan koordinat atau tautan Google Maps terlebih dahulu.");
  }

  // Menerima format ketik biasa, hasil copy Google Maps (@lat,lon atau q=lat,lon),
  // dan URL share Maps. Ini mencegah input POI gagal hanya karena format paste berbeda.
  const decoded = (() => {
    try { return decodeURIComponent(raw.replace(/\+/g, " ")); } catch { return raw; }
  })();
  const patterns = [
    /@\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
    /(?:[?&](?:q|query|ll|center)=)\s*(-?\d+(?:\.\d+)?)\s*(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /!3d\s*(-?\d+(?:\.\d+)?)\s*!4d\s*(-?\d+(?:\.\d+)?)/i,
    /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];
  const match = patterns.map((pattern) => decoded.match(pattern)).find(Boolean);
  if (!match) {
    throw new Error("Format koordinat belum dikenali. Gunakan latitude, longitude atau tempel tautan Google Maps.");
  }

  const lat = Number(match[1]);
  const lon = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw new Error("Nilai koordinat tidak valid.");
  }

  return { lat, lon };
}

function slugifyArea(value = "") {
  return String(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function buildWebsiteShortlist(locationContext = {}, areaCoverage = []) {
  const areas = Array.isArray(areaCoverage) && areaCoverage.length
    ? areaCoverage
    : [locationContext];
  const rows = [];
  const seen = new Set();

  areas.forEach((area) => {
    const province = slugifyArea(area.province || locationContext.province || "");
    const city = slugifyArea(area.city || locationContext.city || "");
    const districtName = area.subdistrict || area.district || locationContext.subdistrict || locationContext.district || "-";
    const district = slugifyArea(districtName);
    const cityTitle = area.city || locationContext.city || "-";

    [
      { site: "Pinhome", url: `https://www.pinhome.id/sewa/${province}/${city}/${district}` },
      { site: "Mitula", url: `https://rumah.mitula.co.id/rumah/disewakan-ruko-${city}-${district}` },
      { site: "99.co", url: `https://www.99.co/id/sewa/ruko/${city}/${district}` },
      { site: "Brighton", url: `https://www.brighton.co.id/disewa/ruko/${city}/${district}` },
      { site: "Facebook Marketplace", url: `https://web.facebook.com/marketplace/${city}/search/?query=sewa%20ruko%20${district}&exact=true` },
      { site: "Rumah123", url: `https://www.rumah123.com/sewa/${city}/${district}/ruko/` },
    ].forEach((item) => {
      const key = `${item.site}|${districtName}|${cityTitle}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        rows.push({
          site: item.site,
          url: item.url,
          area: districtName,
          city: cityTitle,
        });
      }
    });
  });

  return rows;
}

function renderResults(shortlist) {
  latestShortlist = Array.isArray(shortlist) ? shortlist : [];
  currentResultsPage = 1;
  shortlistReady = latestShortlist.length > 0;
  syncShortlistNotification();
  renderResultsPage();
}

function renderResultsPage(page = currentResultsPage) {
  if (!resultsBody) {
    return;
  }

  if (!latestShortlist.length) {
    resultsBody.innerHTML = `
      <tr>
        <td colspan="3" class="empty-row">Belum ada rekomendasi ruko yang bisa ditampilkan untuk area ini.</td>
      </tr>
    `;
    if (resultsPaginationEl) {
      resultsPaginationEl.classList.add("hidden");
    }
    if (resultsPaginationInfoEl) {
      resultsPaginationInfoEl.textContent = "0 dari 0";
    }
    return;
  }

  const totalPages = Math.max(1, Math.ceil(latestShortlist.length / RESULTS_PER_PAGE));
  currentResultsPage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (currentResultsPage - 1) * RESULTS_PER_PAGE;
  const pageItems = latestShortlist.slice(startIndex, startIndex + RESULTS_PER_PAGE);

  resultsBody.innerHTML = pageItems.map((item) => `
    <tr>
      <td><strong>${escapeHtml(item.area)}</strong></td>
      <td>${escapeHtml(item.city)}</td>
      <td><a href="${escapeAttribute(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.site)}</a></td>
    </tr>
  `).join("");

  if (resultsPaginationEl) {
    resultsPaginationEl.classList.toggle("hidden", totalPages <= 1);
  }
  if (resultsPaginationInfoEl) {
    const rangeStart = startIndex + 1;
    const rangeEnd = Math.min(startIndex + RESULTS_PER_PAGE, latestShortlist.length);
    resultsPaginationInfoEl.textContent = `Halaman ${currentResultsPage} dari ${totalPages} | ${rangeStart}-${rangeEnd} dari ${latestShortlist.length}`;
  }
  if (resultsPrevBtn) {
    resultsPrevBtn.disabled = currentResultsPage <= 1;
  }
  if (resultsNextBtn) {
    resultsNextBtn.disabled = currentResultsPage >= totalPages;
  }
}

function renderPoiBreakdownTable(targetBody, pois = [], category) {
  if (!targetBody) {
    return;
  }

  const categories = Array.isArray(category) ? category : [category];
  const rows = pois.filter((poi) => categories.includes(poi.category));
  if (!rows.length) {
    targetBody.innerHTML = '<tr><td colspan="2" class="empty-row">Belum ada data.</td></tr>';
    return;
  }

  const grouped = new Map();
  rows.forEach((poi) => {
    const area = poi.tags?.search_area_subdistrict || poi.tags?.search_area_city || "tanpa area";
    grouped.set(area, (grouped.get(area) || 0) + 1);
  });

  const entries = Array.from(grouped.entries())
    .sort((left, right) => right[1] - left[1])
    .map(([area, count]) => `
      <tr>
        <td>${escapeHtml(area)}</td>
        <td>${escapeHtml(String(count))}</td>
      </tr>
    `);

  const total = rows.length;
  targetBody.innerHTML = [
    `<tr><td><strong>Total</strong></td><td><strong>${escapeHtml(String(total))}</strong></td></tr>`,
    ...entries,
  ].join("");
}

function renderPoiBreakdowns(pois = []) {
  renderPoiBreakdownTable(residentialBreakdownBody, pois, "residential");
  renderPoiBreakdownTable(educationBreakdownBody, pois, ["education", "day-care"]);
  renderPoiBreakdownTable(affiliateBreakdownBody, pois, ["family-services", "kids-store"]);
}

function buildAnalysisContext({ lat, lon, effectiveRadius, streetName, locationContext, areaCoverage, pois, externalResearch, reverseGeocodeResult = null, demographyPayload = null }) {
  const districtName = locationContext.subdistrict || locationContext.district || "Kecamatan tidak ditemukan";
  const cityName = locationContext.city || "Kota tidak ditemukan";
  const blueCompetitorPois = pois.filter((poi) => ["education", "day-care"].includes(poi.category));
  const competitorCountFromTable = blueCompetitorPois.length;

  return {
    lat,
    lon,
    radius: effectiveRadius,
    streetName,
    locationContext,
    areaCoverage,
    reverseGeocodeResult,
    demographyPayload,
    poiSources: [...new Set(pois.map((poi) => getPoiSourceLabel(poi.source)))],
    externalResearchSummary: externalResearch?.summary || "",
    externalResearchHighlights: externalResearch?.metricHighlights || [],
    externalResearch: externalResearch || {},
    competitorBlueCount: competitorCountFromTable,
    competitorCountFromTable,
    crawledPois: pois.map((poi) => ({
      name: poi.name,
      lat: poi.lat,
      lon: poi.lon,
      category: poi.category,
      categoryLabel: poi.categoryLabel,
      source: poi.source,
      tags: poi.tags || {},
    })),
    poiEvidence: pois
      .sort((left, right) => {
        if (left.source === right.source) {
          return 0;
        }
        return left.source === "google-maps-crawl" ? -1 : 1;
      })
      .slice(0, 60)
      .map((poi) => ({
        name: poi.name,
        categoryLabel: poi.categoryLabel,
        source: poi.source,
        tags: poi.tags || {},
      })),
    businessType: "Bimba Smartkidz - pendidikan anak usia dini",
    targetCustomer: "Orang tua anak usia 2-7 tahun kelas menengah di area urban/suburban Indonesia",
    analysisMode: "balanced",
    extraNotes: [
      `Fokuskan analisa pada kecocokan pembukaan cabang pendidikan anak usia dini di ${districtName}, ${cityName}.`,
      "Koordinat utama wajib memakai input awal dari Smartkidz Ruko Finder.",
      "Jumlah POI kompetitor wajib memakai hasil crawling Smartkidz Ruko Finder sebagai sumber utama perhitungan.",
      "Jika data lain kurang lengkap, jujur pada confidence dan gunakan reasoning yang konservatif.",
    ].join(" "),
  };
}

async function runAiAnalysis() {
  if (!latestAnalysisContext || !latestAnalysisFallbackContext) {
    setStatus("Jalankan analisa lokasi terlebih dulu sebelum analisa area.", true);
    return;
  }

  const controller = new AbortController();
  activeController = controller;
  isProcessing = true;
  syncActionButtons();
  setLoadingState(true, { map: false, analysis: true, table: false });
  renderLocalAreaAnalysis({
    streetName: latestAnalysisFallbackContext?.streetName || "",
    districtName: latestAnalysisFallbackContext?.districtName || "",
    cityName: latestAnalysisFallbackContext?.cityName || "",
    areaCoverage: latestAnalysisContext?.areaCoverage || [],
    pois: latestBasePois,
    research: latestAnalysisContext?.externalResearch || {},
  });
  analysisStatusBanner.textContent = "Analisa area sedang berjalan dengan data hasil crawl Google Maps dan JSON Dukcapil ArcGIS.";
  setStatus("Mengirim data crawl Google Maps dan Dukcapil ke backend analisa area...");
  appendActivityLog("Analisa area terstruktur sedang dijalankan dari hasil crawl Google Maps dan layer Dukcapil.");

  try {
    const result = await getStructuredAiAnalysis(latestAnalysisContext, controller.signal);
    renderStructuredAnalysis(result, latestAnalysisFallbackContext);
    setStatus("Analisa area selesai. Hasil tabel sudah ditampilkan.");
    appendActivityLog("Analisa area terstruktur selesai diproses dan tabel hasil berhasil ditampilkan.", "success");
  } catch (error) {
    if (error.name === "AbortError") {
      setStatus("Analisa area dibatalkan oleh pengguna.", true);
      appendActivityLog("Analisa area dibatalkan oleh pengguna.", "error");
      return;
    }
    renderLocalAreaAnalysis({
      streetName: latestAnalysisFallbackContext?.streetName || "",
      districtName: latestAnalysisFallbackContext?.districtName || "",
      cityName: latestAnalysisFallbackContext?.cityName || "",
      areaCoverage: latestAnalysisContext?.areaCoverage || [],
      pois: latestBasePois,
      research: latestAnalysisContext?.externalResearch || {},
    });    setStatus("Analisa area gagal dipanggil.", true);
    appendActivityLog(error.message || "Analisa area gagal diproses.", "error");
  } finally {
    activeController = null;
    isProcessing = false;
    syncActionButtons();
    setLoadingState(false);
  }
}

function buildDetailedTtamSamSomEstimate(structuredResult, aiResult) {
  // Build detailed TAM/SAM/SOM from structured analysis + Dukcapil data
  const structured = structuredResult || latestStructuredAnalysis || {};
  const market = structured.market_estimation || {};
  const formula = market.market_size_formula || {};
  const scenarios = market.market_size_scenarios || {};
  const topDistrict = structured?.district_analysis?.[0] || {};
  const demography = topDistrict?.demography || {};
  const competitorMap = structured?.competitor_map || {};
  const supplyBased = market.supply_based || {};
  const unitEconomics = structured.unit_economics || {};
  const nielsenSes = calculateNielsenSes(structured);

  // Core numbers
  const population = demography.population || 0;
  const age014 = demography.age_0_14 || 0;
  const earlyChildhood = demography.early_childhood_population || 0;
  const competitorCount = formula.competitor_poi_count || 0;
  const sppMonthly = formula.spp_monthly || 0;
  const capacityPerPoi = formula.average_capacity_benchmark || 40;
  const tam = market.tam || 0;
  const sam = market.sam || 0;
  const som = market.som || 0;
  const marketSize = market.market_size || 0;
  const marketSizeChildren = market.market_size_children ?? (competitorCount > 0 && capacityPerPoi > 0 ? Math.round(competitorCount * capacityPerPoi) : null);
  const marketGap = market.market_gap || 0;
  const reasoning = market.reasoning || '';

  const samFactor = formula.sam_factor || 0.35;
  const priceSegment = formula.pricing_segment || 'kelas menengah';
  const regionBenchmark = formula.region_benchmark || '-';
  const midPenetrationRate = Number(scenarios?.mid?.penetration_rate) || 0.02;
  const branchCapacityMax = Number(unitEconomics.branch_capacity_band?.max) || 300;

  let html = '';

  // TAM/SAM/SOM Cards
  html += `<div class="pp-section" style="border-left:4px solid #1d4ed8;">`;
  html += `<h4>📊 Estimasi Market (TAM / SAM / SOM) — Detail</h4>`;
  html += `<div class="pp-metrics-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));">`;
  html += `<div class="pp-metric-card" style="border-left:4px solid #1d4ed8;"><div class="metric-label">TAM</div><div class="metric-value" style="color:#1d4ed8;font-size:1.1rem;">${formatNumber(tam)}</div><div class="metric-sublabel">Total target usia 2-7 th</div></div>`;
  html += `<div class="pp-metric-card" style="border-left:4px solid #2563eb;"><div class="metric-label">SAM</div><div class="metric-value" style="color:#2563eb;font-size:1.1rem;">${formatNumber(sam)}</div><div class="metric-sublabel">Target ${priceSegment}</div></div>`;
  html += `<div class="pp-metric-card" style="border-left:4px solid #3b82f6;"><div class="metric-label">SOM</div><div class="metric-value" style="color:#3b82f6;font-size:1.1rem;">${formatNumber(som)}</div><div class="metric-sublabel">3 tahun pertama</div></div>`;
  html += `<div class="pp-metric-card" style="border-left:4px solid #0f766e;"><div class="metric-label">Market Size (anak)</div><div class="metric-value" style="color:#0f766e;font-size:1.1rem;">${marketSizeChildren != null ? `${formatNumber(marketSizeChildren)} anak` : "-"}</div><div class="metric-sublabel">Kompetitor × kapasitas rata-rata</div></div>`;
  html += `<div class="pp-metric-card" style="border-left:4px solid #0891b2;"><div class="metric-label">Potensi omzet kapasitas penuh / tahun</div><div class="metric-value" style="color:#0891b2;font-size:1.1rem;">${formatCurrency(marketSize)}</div><div class="metric-sublabel">Kompetitor × kapasitas × SPP × 12</div></div>`;
  html += `</div>`;
  if (nielsenSes) {
    html += `<div class="pp-section" style="margin-top:10px;border-left:4px solid #7c3aed;"><h4>SES Rumah Tangga · Metode Nielsen</h4><strong>${nielsenSes.score}/26 · ${escapeHtml(nielsenSes.segment)}</strong><p>Skor komponen: pangan ${nielsenSes.components.food}, air ${nielsenSes.components.water}, energi memasak ${nielsenSes.components.cooking}, listrik ${nielsenSes.components.electricity}.</p></div>`;
  }

  html += `<div style="margin-top:12px;padding:14px;background:#f8fafc;border:1px solid #dbe5eb;border-radius:10px;">`;
  html += `<h5 style="margin:0 0 8px;color:#123f4c;">Ringkasan Market untuk Investor</h5>`;
  html += `<p><b>TAM:</b> ${formatNumber(tam)} anak usia 2-7 tahun di area analisa.</p>`;
  html += `<p><b>SAM:</b> TAM ${formatNumber(tam)} × faktor wilayah ${(samFactor * 100).toFixed(0)}% (${escapeHtml(priceSegment)}) = <b>${formatNumber(sam)} anak.</b></p>`;
  html += `<p><b>SOM:</b> SAM ${formatNumber(sam)} × penetrasi ${(midPenetrationRate * 100).toFixed(0)}%, dibatasi kapasitas maksimum ${formatNumber(branchCapacityMax)} siswa = <b>${formatNumber(som)} siswa.</b></p>`;
  html += `<p><b>Market Size kapasitas:</b> ${formatNumber(competitorCount)} kompetitor × ${formatNumber(capacityPerPoi)} kursi rata-rata = <b>${marketSizeChildren != null ? `${formatNumber(marketSizeChildren)} kursi anak` : "belum tersedia"}.</b></p>`;
  html += `<p><b>Omzet pasar kompetitor/tahun:</b> ${formatNumber(competitorCount)} × ${formatNumber(capacityPerPoi)} × ${formatCurrency(sppMonthly)} × 12 = <b>${formatCurrency(marketSize)}.</b></p>`;
  html += `<p><b>Omzet target SOM/tahun:</b> ${formatNumber(som)} siswa × ${formatCurrency(sppMonthly)} × 12 = <b>${formatCurrency(scenarios?.mid?.annual_revenue ?? (som * sppMonthly * 12))}.</b></p>`;
  html += `<p style="font-size:11px;color:#64748b;margin-bottom:0;">TAM/SAM/SOM mengukur permintaan anak. Market Size kapasitas menunjukkan kursi kompetitor yang terdata. Potensi omzet memakai kapasitas penuh, bukan penjualan aktual; validasi dengan okupansi serta survei harga.</p></div>`;

  // Detailed calculation breakdown
  html += `<div style="margin-top:14px;padding:14px;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0;">`;
  html += `<h5 style="margin:0 0 10px;font-size:13px;color:#334155;">📐 Rincian Perhitungan TAM/SAM/SOM</h5>`;
  html += `<table class="narrative-table narrative-table-compact" style="margin:0;">`;
  html += `<tr><th colspan="2" style="background:#eff6ff;color:#1d4ed8;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;">Basis Data Dukcapil</th></tr>`;
  html += `<tr><th>Populasi area</th><td>${formatNumber(population)} jiwa</td></tr>`;
  html += `<tr><th>Usia 0-14 tahun</th><td>${formatNumber(age014)} (${population > 0 ? ((age014 / population) * 100).toFixed(1) : 0}%)</td></tr>`;
  html += `<tr><th>Estimasi usia 2-7 tahun (= TAM)</th><td><strong>${formatNumber(tam)} siswa</strong></td></tr>`;
  if (demography.reasoning) {
    html += `<tr><th>Metodologi TAM</th><td style="font-size:11px;color:#64748b;">${escapeHtml(demography.reasoning)}</td></tr>`;
  }
  html += `<tr><th colspan="2" style="background:#f0fdf4;color:#166534;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;">SAM (Serviceable Addressable Market)</th></tr>`;
  html += `<tr><th>SAM factor</th><td>${(samFactor * 100).toFixed(0)}% dari TAM</td></tr>`;
  html += `<tr><th>Segment pricing</th><td>${escapeHtml(priceSegment)}</td></tr>`;
  html += `<tr><th>SAM (= TAM × factor)</th><td><strong>${formatNumber(sam)} siswa</strong></td></tr>`;
  html += `<tr><th colspan="2" style="background:#eff6ff;color:#1d4ed8;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;">SOM (Serviceable Obtainable Market)</th></tr>`;
  html += `<tr><th>SOM target 3 tahun</th><td><strong>${formatNumber(som)} siswa</strong></td></tr>`;
  if (market.share_capture_rate != null) {
    html += `<tr><th>Share capture rate</th><td>${(market.share_capture_rate * 100).toFixed(1)}%</td></tr>`;
  }
  html += `<tr><th colspan="2" style="background:#fef2f2;color:#991b1b;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;">Market Size (Revenue)</th></tr>`;
  html += `<tr><th>SPP bulanan</th><td>${formatCurrency(sppMonthly)}</td></tr>`;
  html += `<tr><th>Kapasitas per POI</th><td>${formatNumber(capacityPerPoi)} murid</td></tr>`;
  html += `<tr><th>Kompetitor aktif</th><td>${formatNumber(competitorCount)} (${competitorMap?.density_level || '-'})</td></tr>`;
  html += `<tr><th>Market Size formula</th><td>Kompetitor × SPP × Kapasitas × 12 bulan = <strong>${formatCurrency(marketSize)}</strong></td></tr>`;
  if (marketGap !== 0) {
    html += `<tr><th>Market Gap</th><td><strong style="color:${marketGap > 0 ? '#16a34a' : '#dc2626'};">${marketGap > 0 ? '+' + formatNumber(marketGap) + ' siswa (peluang)' : formatNumber(marketGap) + ' siswa (over supply)'}</strong></td></tr>`;
  }
  html += `</table></div>`;

  // Simulasi Revenue per Skenario
  html += `<div style="margin-top:14px;padding:14px;background:#fff;border-radius:10px;border:1px solid #e2e8f0;">`;
  html += `<h5 style="margin:0 0 10px;font-size:13px;color:#334155;">💰 Simulasi Revenue per Skenario Market Share</h5>`;
  html += `<div class="pp-metrics-grid" style="grid-template-columns:repeat(3,1fr);">`;
  html += `<div class="pp-metric-card" style="border-left:4px solid #94a3b8;"><div class="metric-label">Low (1% penetrasi)</div><div class="metric-value">${formatNumber(scenarios?.low?.students || 0)} siswa</div><div class="metric-sublabel">${formatCurrency(scenarios?.low?.annual_revenue || 0)}/thn</div></div>`;
  html += `<div class="pp-metric-card" style="border-left:4px solid #2563eb;"><div class="metric-label">Mid (2% penetrasi)</div><div class="metric-value">${formatNumber(scenarios?.mid?.students || 0)} siswa</div><div class="metric-sublabel">${formatCurrency(scenarios?.mid?.annual_revenue || 0)}/thn</div></div>`;
  html += `<div class="pp-metric-card" style="border-left:4px solid #0f766e;"><div class="metric-label">High (5% penetrasi)</div><div class="metric-value">${formatNumber(scenarios?.high?.students || 0)} siswa</div><div class="metric-sublabel">${formatCurrency(scenarios?.high?.annual_revenue || 0)}/thn</div></div>`;
  html += `</div>`;

  html += `<table class="narrative-table narrative-table-compact" style="margin-top:12px;">`;
  html += `<tr><th>Revenue target (Mid)</th><td>${formatCurrency(scenarios?.mid?.annual_revenue || 0)}/tahun</td></tr>`;
  html += `<tr><th>Break-even siswa</th><td>${unitEconomics.break_even_students ? formatNumber(unitEconomics.break_even_students) + ' siswa' : '-'}</td></tr>`;
  if (unitEconomics.estimated_cost_monthly) {
    html += `<tr><th>Biaya operasional/bulan</th><td>${formatCurrency(unitEconomics.estimated_cost_monthly)}</td></tr>`;
  }
  if (unitEconomics.margin_estimate != null) {
    html += `<tr><th>Estimasi margin</th><td>${unitEconomics.margin_estimate}%</td></tr>`;
  }
  html += `</table></div>`;

  // Methodology reasoning
  if (reasoning) {
    html += `<div style="margin-top:12px;padding:10px;background:#f1f5f9;border-radius:8px;font-size:12px;color:#475569;">`;
    html += `<strong style="color:#334155;">📝 Catatan Metodologi:</strong> ${escapeHtml(reasoning)}`;
    html += `</div>`;
  }

  html += `</div>`;
  return html;
}

function renderAiAreaAnalysis(result) {
  if (!aiAreaResultsEl) return;

  // Merge with structured data for fallback enrichment
  const structured = latestStructuredAnalysis || {};
  const structMarket = structured.market_estimation || {};
  const structFormula = structMarket.market_size_formula || {};
  const structTopDistrict = structured?.district_analysis?.[0] || {};
  const structDemo = structTopDistrict?.demography || {};
  const structComp = structured?.competitor_map || {};
  const structFacilities = structTopDistrict?.facilities || {};
  const structAccessibility = structTopDistrict?.accessibility || {};
  const structEconomy = structTopDistrict?.economy || {};
  const structMarketNeeds = structTopDistrict?.market_needs || {};
  const structDecision = structured?.decision || {};
  const structEnrichment = structured?.ai_enrichment || {};

  const headline = result.headline || structDecision.reason || "Analisa AI Area Intelligence";
  const executiveSummary = result.executive_summary || structDecision.recommendation || structDecision.reason || "-";
  const demo = result.demographic_insight || {};
  const comp = result.competition_landscape || {};
  const market = result.market_opportunity || {};
  const locationQuality = result.location_quality || {};
  const risk = result.risk_assessment || {};
  const rec = result.recommendation || {};
  const keyMetrics = result.key_metrics || {};
  const deepResearch = result.deep_research || null;
  const meta = result.meta || {};

  // Merge AI result with structured fallback data
  const mergedDemo = {
    population_summary: demo.population_summary || (structDemo.population ? `${formatNumber(structDemo.population)} jiwa di ${structTopDistrict.district_name || 'area'}` : ''),
    target_market_size: demo.target_market_size || (structDemo.early_childhood_population ? `${formatNumber(structDemo.early_childhood_population)} anak usia 2-7 tahun` : ''),
    growth_signal: demo.growth_signal || (structDemo.reasoning || ''),
  };

  const mergedComp = {
    competitor_count: comp.competitor_count || (structComp.count_estimate ? `${formatNumber(structComp.count_estimate)} kompetitor` : ''),
    density_assessment: comp.density_assessment || (structComp.density_level || ''),
    competitive_advantage: comp.competitive_advantage || structMarketNeeds.reasoning || '',
  };

  const mergedMarket = {
    tam_sam_som_analysis: market.tam_sam_som_analysis || (structMarket.tam ? `TAM ${formatNumber(structMarket.tam)} | SAM ${formatNumber(structMarket.sam)} | SOM ${formatNumber(structMarket.som)} siswa` : ''),
    revenue_potential: market.revenue_potential || (structMarket.potential_revenue ? `Revenue potensial: ${formatCurrency(structMarket.potential_revenue)}/tahun` : ''),
    market_gap: market.market_gap || (structMarket.market_gap > 0 ? `Market gap: ${formatNumber(structMarket.market_gap)} siswa (peluang)` : structMarket.market_gap < 0 ? `Over supply: ${Math.abs(structMarket.market_gap)} siswa` : ''),
  };

  const mergedLocationQuality = {
    accessibility_score: locationQuality.accessibility_score || (structAccessibility.reasoning || structAccessibility.accessibility_score || ''),
    family_facilities: locationQuality.family_facilities || (structFacilities.total_family_facilities ? `${formatNumber(structFacilities.total_family_facilities)} fasilitas keluarga` : ''),
    visibility_potential: locationQuality.visibility_potential || structFacilities.reasoning || '',
  };

  const mergedRisk = {
    main_risks: risk.main_risks || structured?.risk_signals || [],
    mitigation: risk.mitigation || [],
  };

  const mergedRec = {
    verdict: rec.verdict || structDecision.recommendation || 'CONSIDER',
    confidence: rec.confidence || structDecision.confidence || structDecision.data_quality_confidence || 'medium',
    action_items: rec.action_items || [],
    timeline: rec.timeline || '',
  };

  const mergedKeyMetrics = {
    market_size: keyMetrics.market_size || (structMarket.market_size ? formatCurrency(structMarket.market_size) : ''),
    break_even_students: keyMetrics.break_even_students || (structured?.unit_economics?.break_even_students ? `${formatNumber(structured.unit_economics.break_even_students)} siswa` : ''),
    monthly_revenue_target: keyMetrics.monthly_revenue_target || (scenarios?.mid?.annual_revenue ? formatCurrency(scenarios?.mid?.annual_revenue / 12) + '/bulan' : ''),
    roi_estimate: keyMetrics.roi_estimate || '',
  };
  const scenarios = structMarket.market_size_scenarios || {};

  const verdictClass = mergedRec.verdict === "GO" || mergedRec.verdict === "STRONG GO" ? "verdict-go" : mergedRec.verdict === "NO GO" ? "verdict-nogo" : "verdict-consider";
  const confidenceBadge = mergedRec.confidence === "high" ? "pill-accent" : mergedRec.confidence === "medium" ? "pill-muted" : "pill-muted";

  const modelBadge = meta.has_deep_research
    ? `<span class="pill pill-accent">AI Deep Research</span>`
    : `<span class="pill pill-muted">Local Analysis</span>`;

  let html = `
    <div class="ai-area-section">
      <h4>Headline ${modelBadge}</h4>
      <p style="font-size:1.05rem;font-weight:600;color:#0b5c55;margin:0;">${escapeHtml(headline)}</p>
    </div>
    <div class="ai-area-section">
      <h4>Executive Summary</h4>
      <p style="margin:0;">${escapeHtml(executiveSummary)}</p>
    </div>
  `;

  // Demographic Insight - enriched from structured data
  html += `
    <div class="ai-area-section">
      <h4>👶 Demographic Insight</h4>
      ${mergedDemo.population_summary ? `<p><strong>Populasi:</strong> ${escapeHtml(mergedDemo.population_summary)}</p>` : '<p style="color:#94a3b8;font-style:italic;">Data demografi belum tersedia.</p>'}
      ${mergedDemo.target_market_size ? `<p><strong>Target Market (usia 2-7):</strong> ${escapeHtml(mergedDemo.target_market_size)}</p>` : ''}
      ${mergedDemo.growth_signal ? `<p><strong>Analisa Demografi:</strong> ${escapeHtml(mergedDemo.growth_signal)}</p>` : ''}
    </div>
  `;

  // Competition Landscape - enriched
  html += `
    <div class="ai-area-section">
      <h4>🏢 Competition Landscape</h4>
      ${mergedComp.competitor_count ? `<p><strong>Jumlah Kompetitor:</strong> ${escapeHtml(mergedComp.competitor_count)}</p>` : '<p style="color:#94a3b8;font-style:italic;">Data kompetitor belum tersedia.</p>'}
      ${mergedComp.density_assessment ? `<p><strong>Penilaian Kepadatan:</strong> ${escapeHtml(mergedComp.density_assessment)}</p>` : ''}
      ${mergedComp.competitive_advantage ? `<p><strong>Kebutuhan Pasar:</strong> ${escapeHtml(mergedComp.competitive_advantage)}</p>` : ''}
      ${structComp?.type_distribution ? `<p><strong>Distribusi:</strong> Bimba ${formatNumber(structComp.type_distribution.bimba)}, PAUD ${formatNumber(structComp.type_distribution.paud)}, TK ${formatNumber(structComp.type_distribution.tk)}, Les ${formatNumber(structComp.type_distribution.les)}, Daycare ${formatNumber(structComp.type_distribution.daycare)}</p>` : ''}
    </div>
  `;

  // Market Opportunity with detailed TAM/SAM/SOM
  html += buildDetailedTtamSamSomEstimate(structured, result);

  // Location Quality - enriched
  html += `
    <div class="ai-area-section">
      <h4>📍 Location Quality</h4>
      ${mergedLocationQuality.accessibility_score ? `<p><strong>Aksesibilitas:</strong> ${escapeHtml(mergedLocationQuality.accessibility_score)}</p>` : '<p style="color:#94a3b8;font-style:italic;">Penilaian kualitas lokasi belum tersedia.</p>'}
      ${mergedLocationQuality.family_facilities ? `<p><strong>Fasilitas Keluarga:</strong> ${escapeHtml(mergedLocationQuality.family_facilities)}</p>` : ''}
      ${mergedLocationQuality.visibility_potential ? `<p><strong>Visibilitas Ruko:</strong> ${escapeHtml(mergedLocationQuality.visibility_potential)}</p>` : ''}
      ${structEconomy.reasoning ? `<p><strong>Ekonomi:</strong> ${escapeHtml(structEconomy.reasoning)}</p>` : ''}
    </div>
  `;

  // Risk Assessment - enriched
  html += `
    <div class="ai-area-section">
      <h4>⚠️ Risk Assessment</h4>
      ${mergedRisk.main_risks?.length ? `<p><strong>Risiko Utama:</strong></p><ul>${mergedRisk.main_risks.map(r => `<li>${escapeHtml(typeof r === 'string' ? r : r.text || r.reason || JSON.stringify(r))}</li>`).join("")}</ul>` : (structured?.risk_signals?.length ? `<p><strong>Risiko Utama:</strong></p><ul>${structured.risk_signals.map(r => `<li>${escapeHtml(typeof r === 'string' ? r : String(r))}</li>`).join("")}</ul>` : '<p style="color:#94a3b8;font-style:italic;">Penilaian risiko belum tersedia.</p>')}      ${mergedRisk.mitigation?.length ? `<p><strong>Mitigasi:</strong></p><ul>${mergedRisk.mitigation.map(m => `<li>${escapeHtml(typeof m === 'string' ? m : m.text || '')}</li>`).join("")}</ul>` : ''}
    </div>
  `;

  html += `
    <div class="ai-area-section ai-area-verdict-card">
      <h4>✅ Rekomendasi</h4>
      <div class="ai-area-verdict-row">
        <span class="pill ${verdictClass}">${escapeHtml(mergedRec.verdict || "-")}</span>
        <span class="pill ${confidenceBadge}">Confidence: ${escapeHtml(mergedRec.confidence || "-")}</span>
      </div>
      ${mergedRec.action_items?.length ? `<p style="margin-top:10px;"><strong>Langkah Aksi:</strong></p><ol>${mergedRec.action_items.map(a => `<li>${escapeHtml(typeof a === 'string' ? a : a.text || '')}</li>`).join("")}</ol>` : ''}
      ${mergedRec.timeline ? `<p><strong>Timeline:</strong> ${escapeHtml(mergedRec.timeline)}</p>` : ''}
    </div>
  `;

  html += `
    <div class="ai-area-section">
      <h4>📊 Key Metrics</h4>
      ${mergedKeyMetrics.market_size ? `<p><strong>Market Size:</strong> ${escapeHtml(mergedKeyMetrics.market_size)}</p>` : '<p style="color:#94a3b8;font-style:italic;">Metrik kunci belum tersedia.</p>'}
      ${mergedKeyMetrics.break_even_students ? `<p><strong>Break-even Siswa:</strong> ${escapeHtml(mergedKeyMetrics.break_even_students)}</p>` : ''}
      ${mergedKeyMetrics.monthly_revenue_target ? `<p><strong>Target Revenue/Bulan:</strong> ${escapeHtml(mergedKeyMetrics.monthly_revenue_target)}</p>` : ''}
      ${mergedKeyMetrics.roi_estimate ? `<p><strong>Estimasi ROI:</strong> ${escapeHtml(mergedKeyMetrics.roi_estimate)}</p>` : ''}
    </div>
  `;

  // === DEEP RESEARCH SECTION ===
  if (deepResearch) {
    html += `
      <div class="ai-area-section" style="border-top:3px solid #0b5c55;margin-top:16px;padding-top:16px;">
        <h4 style="color:#0b5c55;">\u{1f50d} Deep Research - AI Analysis</h4>
        <p style="font-size:0.85rem;color:#666;margin:0 0 12px 0;">Analisa mendalam berdasarkan riset internet dan AI reasoning</p>
      </div>
    `;

    if (deepResearch.headline) {
      html += `
        <div class="ai-area-section">
          <h4>Headline Riset</h4>
          <p style="font-weight:600;margin:0;">${escapeHtml(deepResearch.headline)}</p>
        </div>
      `;
    }

    if (deepResearch.accessibility) {
      html += `
        <div class="ai-area-section">
          <h4>Aksesibilitas</h4>
          <p style="margin:0;">${escapeHtml(deepResearch.accessibility)}</p>
        </div>
      `;
    }

    if (deepResearch.demography) {
      html += `
        <div class="ai-area-section">
          <h4>Demografi</h4>
          <p style="margin:0;">${escapeHtml(deepResearch.demography)}</p>
        </div>
      `;
    }

    if (deepResearch.marketNeed) {
      html += `
        <div class="ai-area-section">
          <h4>Kebutuhan Pasar</h4>
          <p style="margin:0;">${escapeHtml(deepResearch.marketNeed)}</p>
        </div>
      `;
    }

    if (deepResearch.facilitiesEnvironment) {
      html += `
        <div class="ai-area-section">
          <h4>Fasilitas & Lingkungan</h4>
          <p style="margin:0;">${escapeHtml(deepResearch.facilitiesEnvironment)}</p>
        </div>
      `;
    }

    if (deepResearch.promotionPartnership) {
      html += `
        <div class="ai-area-section">
          <h4>Promosi & Kerjasama</h4>
          <p style="margin:0;">${escapeHtml(deepResearch.promotionPartnership)}</p>
        </div>
      `;
    }

    if (deepResearch.digitalFootprint) {
      html += `
        <div class="ai-area-section">
          <h4>Digital Footprint</h4>
          <p style="margin:0;">${escapeHtml(deepResearch.digitalFootprint)}</p>
        </div>
      `;
    }

    if (deepResearch.digitalFootprintExamples?.length) {
      html += `
        <div class="ai-area-section">
          <h4>Contoh Kegiatan Digital</h4>
          <ul style="margin:0;">
            ${deepResearch.digitalFootprintExamples.map(item => `<li>${escapeHtml(item)}</li>`).join("")}
          </ul>
        </div>
      `;
    }

    if (deepResearch.marketSizeShare) {
      html += `
        <div class="ai-area-section">
          <h4>Market Size & Share</h4>
          <p style="margin:0;">${escapeHtml(deepResearch.marketSizeShare)}</p>
        </div>
      `;
    }

    if (deepResearch.implication) {
      html += `
        <div class="ai-area-section">
          <h4>Implikasi Bisnis</h4>
          <p style="margin:0;">${escapeHtml(deepResearch.implication)}</p>
        </div>
      `;
    }

    // Collect all sources into a unified list
    const allSourceItems = [
      ...(deepResearch.sourceDetails || []).map(s => ({ ...s, sourceType: 'deep_research' })),
      ...(deepResearch.sourcesUsed || []).map(s => typeof s === 'string' ? { title: s, url: '', sourceType: 'used_source' } : { ...s, sourceType: 'used_source' }),
      ...(deepResearch.digitalFootprintReferences || []).map(s => ({ ...s, sourceType: 'reference' })),
    ];
    const seenSourceUrls = new Set();
    const uniqueSources = allSourceItems.filter(s => {
      const url = (s.url || '').toLowerCase();
      if (!url) return true;
      if (seenSourceUrls.has(url)) return false;
      seenSourceUrls.add(url);
      return true;
    }).slice(0, 20);

    if (uniqueSources.length) {
      html += `
        <div class="ai-area-section">
          <h4>🔗 Semua Sumber & Referensi (${uniqueSources.length})</h4>
          <div class="research-links">
            ${uniqueSources.map(item => {
              const url = item.url || '';
              const title = item.title || item.label || url || '-';
              const category = item.category || item.source || item.sourceType || '';
              if (url) {
                return `<div class="research-link-card"><a href="${escapeAttribute(url)}" target="_blank" rel="noreferrer" style="color:#0b5c55;text-decoration:none;font-weight:600;font-size:0.88rem;">${escapeHtml(title)}</a>${category ? `<div class="research-link-meta" style="font-size:10px;color:#94a3b8;">${escapeHtml(category)}</div>` : ''}<div class="research-link-meta" style="font-size:9px;color:#cbd5e1;word-break:break-all;">${escapeHtml(url.slice(0, 120))}</div></div>`;
              }
              return `<div class="research-link-card"><span style="font-weight:600;font-size:0.88rem;color:#6b7280;">${escapeHtml(title)}</span>${category ? `<div class="research-link-meta" style="font-size:10px;color:#94a3b8;">${escapeHtml(category)}</div>` : ''}</div>`;
            }).join("")}
          </div>
        </div>
      `;
    }
  }

  if (result.deep_research_error) {
    html += `
      <div class="ai-area-section" style="background:#fef2f2;border-left:4px solid #dc2626;padding:12px;">
        <h4 style="color:#dc2626;margin:0 0 4px 0;">Deep Research Error</h4>
        <p style="margin:0;color:#991b1b;font-size:0.9rem;">${escapeHtml(result.deep_research_error)}</p>
      </div>
    `;
  }

  aiAreaResultsEl.innerHTML = html;
}

function setAiAreaLoading(isLoading) {
  if (aiAreaLoadingEl) {
    aiAreaLoadingEl.classList.toggle("hidden", !isLoading);
    aiAreaLoadingEl.setAttribute("aria-hidden", String(!isLoading));
  }
  if (aiAreaResultsEl) {
    aiAreaResultsEl.classList.toggle("hidden", isLoading);
  }
  if (aiAreaStatusEl) {
    aiAreaStatusEl.textContent = isLoading ? "AI sedang crawling & menganalisa..." : "Analisa selesai";
  }
}

// ================================================================
// Purchasing Power Renderer
// ================================================================
function renderTinyfishPurchasingPower(data) {
  const el = document.getElementById("purchasing-power-results");
  if (!el) return;
  if (!data || data.error) {
    el.innerHTML = '<p class="muted">Data daya beli belum tersedia. Klik tombol Analisa Area untuk menjalankan riset daya beli.</p>';
    return;
  }
  let html = '';
  if (data.summary) {
    html += `<div class="pp-summary-text" style="padding:10px;background:#f0fdf4;border-radius:8px;border:1px solid #bbf7d0;margin-bottom:12px;">`;
    html += `<p style="margin:0;font-size:0.92rem;">${escapeHtml(data.summary)}</p>`;
    html += `</div>`;
  }
  const metrics = data.metrics || [];
  if (metrics.length) {
    html += '<div class="pp-section"><h4>📊 Metrik Daya Beli</h4><div class="pp-metrics-grid">';
    metrics.forEach((m) => {
      const parts = m.text.split(':');
      const label = (parts[0] || '').trim();
      const value = (parts.slice(1).join(':') || '').trim();
      html += `<div class="pp-metric-card"><div class="metric-label">${escapeHtml(label)}</div><div class="metric-value">${escapeHtml(value)}</div></div>`;
    });
    html += '</div></div>';
  } else {
    html += '<div class="pp-section"><p style="color:#94a3b8;font-style:italic;">Metrik daya beli belum tersedia dari riset web.</p></div>';
  }
  const sources = data.sources || [];
  if (sources.length) {
    html += '<div class="pp-section"><h4>🔗 Sumber Referensi (' + Math.min(sources.length, 8) + ')</h4><div class="research-links">';
    sources.slice(0, 8).forEach((s) => {
      const url = s.url || '';
      const title = s.title || url;
      html += `<div class="research-link-card">`;
      if (url) {
        html += `<a href="${escapeAttribute(url)}" target="_blank" rel="noreferrer" style="color:#0b5c55;text-decoration:none;font-weight:600;font-size:0.9rem;">${escapeHtml(title)}</a>`;
      } else {
        html += `<span style="font-weight:600;font-size:0.9rem;">${escapeHtml(title)}</span>`;
      }
      if (url) html += `<div class="research-link-meta" style="font-size:10px;color:#94a3b8;word-break:break-all;">${escapeHtml(url)}</div>`;
      html += `</div>`;
    });
    html += '</div></div>';
  }
  el.innerHTML = html || '<p class="muted">Data daya beli belum tersedia. Jalankan analisa area untuk menjalankan riset daya beli.</p>';
}

// ================================================================
// UNIFIED ANALYSIS: 3 Layer (Web Research → LiteLLM → Manual)
// ================================================================
let latestUnifiedResult = null;

function calculateAnalysisScore(structured, deepResearch, tinyfishSpp) {
  let score = 0;
  let maxScore = 0;
  const details = [];

  // 1. Data Dukcapil tersedia (20 pts)
  maxScore += 20;
  const demo = structured?.district_analysis?.[0]?.demography || {};
  if (demo.population && demo.population > 0) {
    score += 20;
    details.push({ label: 'Data Dukcapil', pts: 20, max: 20, status: 'full' });
  } else if (demo.early_childhood_population) {
    score += 10;
    details.push({ label: 'Data Dukcapil', pts: 10, max: 20, status: 'partial' });
  } else {
    details.push({ label: 'Data Dukcapil', pts: 0, max: 20, status: 'none' });
  }

  // 2. Kompetitor terdeteksi (15 pts)
  maxScore += 15;
  const compCount = structured?.competitor_map?.count_estimate || 0;
  if (compCount >= 5) {
    score += 15;
    details.push({ label: 'Kompetitor', pts: 15, max: 15, status: 'full' });
  } else if (compCount > 0) {
    score += 8;
    details.push({ label: 'Kompetitor', pts: 8, max: 15, status: 'partial' });
  } else {
    details.push({ label: 'Kompetitor', pts: 0, max: 15, status: 'none' });
  }

  // 3. SPP dari web research (15 pts)
  maxScore += 15;
  if (tinyfishSpp?.avg && tinyfishSpp?.count > 0) {
    score += 15;
    details.push({ label: 'Data SPP', pts: 15, max: 15, status: 'full' });
  } else if (structured?.market_estimation?.market_size_formula?.spp_monthly) {
    score += 8;
    details.push({ label: 'Data SPP', pts: 8, max: 15, status: 'partial' });
  } else {
    details.push({ label: 'Data SPP', pts: 0, max: 15, status: 'none' });
  }

  // 4. Market size terhitung (15 pts)
  maxScore += 15;
  if (structured?.market_estimation?.market_size && structured.market_estimation.market_size > 0) {
    score += 15;
    details.push({ label: 'Market Size', pts: 15, max: 15, status: 'full' });
  } else if (structured?.market_estimation?.tam) {
    score += 8;
    details.push({ label: 'Market Size', pts: 8, max: 15, status: 'partial' });
  } else {
    details.push({ label: 'Market Size', pts: 0, max: 15, status: 'none' });
  }

  // 5. AI Deep Research (20 pts)
  maxScore += 20;
  if (deepResearch?.headline && deepResearch?.demography && deepResearch?.marketNeed) {
    score += 20;
    details.push({ label: 'AI Research', pts: 20, max: 20, status: 'full' });
  } else if (deepResearch?.headline) {
    score += 10;
    details.push({ label: 'AI Research', pts: 10, max: 20, status: 'partial' });
  } else {
    details.push({ label: 'AI Research', pts: 0, max: 20, status: 'none' });
  }

  // 6. POI crawl data (15 pts)
  maxScore += 15;
  const totalPois = (structured?.poi_summary?.total || 0);
  if (totalPois >= 10) {
    score += 15;
    details.push({ label: 'POI Crawl', pts: 15, max: 15, status: 'full' });
  } else if (totalPois > 0) {
    score += 8;
    details.push({ label: 'POI Crawl', pts: 8, max: 15, status: 'partial' });
  } else {
    details.push({ label: 'POI Crawl', pts: 0, max: 15, status: 'none' });
  }

  const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
  const grade = percentage >= 80 ? 'A' : percentage >= 60 ? 'B' : percentage >= 40 ? 'C' : 'D';
  const gradeLabel = grade === 'A' ? 'Sangat Baik' : grade === 'B' ? 'Baik' : grade === 'C' ? 'Cukup' : 'Perlu Data Lebih';

  return { score, maxScore, percentage, grade, gradeLabel, details };
}

function renderAnalysisScoreBadge(scoreResult) {
  const { percentage, grade, gradeLabel, details } = scoreResult;
  const barColor = percentage >= 80 ? '#16a34a' : percentage >= 60 ? '#2563eb' : percentage >= 40 ? '#f59e0b' : '#dc2626';

  let html = `<div class="pp-section" style="border-left:4px solid ${barColor};">`;
  html += `<h4>🎯 Skor Kualitas Analisa: ${grade} — ${gradeLabel} (${percentage}%)</h4>`;
  html += `<div style="width:100%;height:12px;background:#e5e7eb;border-radius:999px;overflow:hidden;margin:8px 0;">`;
  html += `<div style="width:${percentage}%;height:100%;background:${barColor};border-radius:999px;transition:width 0.5s ease;"></div>`;
  html += `</div>`;
  html += `<table class="narrative-table narrative-table-compact" style="margin:8px 0 0;">`;
  details.forEach((d) => {
    const icon = d.status === 'full' ? '✅' : d.status === 'partial' ? '⚠️' : '❌';
    html += `<tr><th>${icon} ${d.label}</th><td>${d.pts}/${d.max} poin</td></tr>`;
  });
  html += `<tr style="font-weight:700;"><th>Total Skor</th><td>${scoreResult.score}/${scoreResult.maxScore} (${percentage}%)</td></tr>`;
  html += `</table></div>`;
  return html;
}

function renderUnifiedStructured(result) {
  if (!structuredResultsEl) return;
  const structured = result?.structured;
  const tinyfish = result?.tinyfish || {};
  const spp = tinyfish.spp || {};
  const manual = result?.manual;
  const deepResearch = result?.deep_research || null;

  // Calculate and render scoring
  const scoreResult = calculateAnalysisScore(structured, deepResearch, spp);
  let html = renderAnalysisScoreBadge(scoreResult);

  // SPP Source Badge
  if (spp.avg) {
    html += `<div class="spp-source-badge">📊 SPP dari Web Research: Rp${formatCurrency(spp.avg)}/bulan (${spp.count} data ditemukan)</div>`;
  }

  // Market Estimation dari structured
  if (structured?.market_estimation) {
    const mkt = structured.market_estimation;
    const formula = mkt.market_size_formula || {};
    const scenarios = mkt.market_size_scenarios || {};
    const supplyBased = mkt.supply_based || {};
    const topDistrict = structured?.district_analysis?.[0] || {};
    const demography = topDistrict?.demography || {};
    const competitorMap = structured?.competitor_map || {};
    const marketSizeChildren = mkt.market_size_children ?? (Number(formula.competitor_poi_count) > 0 && Number(formula.average_capacity_benchmark) > 0
      ? Math.round(Number(formula.competitor_poi_count) * Number(formula.average_capacity_benchmark))
      : null);

    // ── TAM SAM SOM Panel ──
    html += `<div class="pp-section"><h4>📊 Estimasi Market (TAM / SAM / SOM)</h4>`;
    html += `<div class="pp-metrics-grid">`;
    html += `<div class="pp-metric-card" style="border-left:4px solid #1d4ed8;"><div class="metric-label">TAM (Total Addressable Market)</div><div class="metric-value" style="color:#1d4ed8;">${formatNumber(mkt.tam)} siswa</div><div class="metric-sublabel">Anak usia 2-7 tahun di area ini</div></div>`;
    html += `<div class="pp-metric-card" style="border-left:4px solid #2563eb;"><div class="metric-label">SAM (Serviceable Addressable Market)</div><div class="metric-value" style="color:#2563eb;">${formatNumber(mkt.sam)} siswa</div><div class="metric-sublabel">Target kelas menengah urban</div></div>`;
    html += `<div class="pp-metric-card" style="border-left:4px solid #3b82f6;"><div class="metric-label">SOM (Serviceable Obtainable Market)</div><div class="metric-value" style="color:#3b82f6;">${formatNumber(mkt.som)} siswa</div><div class="metric-sublabel">Target 3 tahun pertama</div></div>`;
    html += `<div class="pp-metric-card" style="border-left:4px solid #0f766e;"><div class="metric-label">Market Size (anak)</div><div class="metric-value" style="color:#0f766e;">${marketSizeChildren != null ? `${formatNumber(marketSizeChildren)} anak` : "-"}</div><div class="metric-sublabel">Kompetitor × kapasitas rata-rata</div></div>`;
    html += `<div class="pp-metric-card" style="border-left:4px solid #0891b2;"><div class="metric-label">Potensi omzet kapasitas penuh / tahun</div><div class="metric-value" style="color:#0891b2;">${formatCurrency(mkt.market_size)}</div><div class="metric-sublabel">Kompetitor × SPP × kapasitas × 12</div></div>`;
    html += `</div>`;

    // TAM SAM SOM breakdown
    html += `<div class="tam-sam-som-breakdown" style="margin-top:14px;padding:12px;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0;">`;
    html += `<h5 style="margin:0 0 8px;font-size:13px;color:#334155;">📐 Breakdown Perhitungan</h5>`;
    html += `<table class="narrative-table narrative-table-compact" style="margin:0;">`;
    html += `<tr><th>Populasi area</th><td>${formatNumber(demography.population)} jiwa</td></tr>`;
    html += `<tr><th>Anak usia 0-14</th><td>${formatNumber(demography.age_0_14)} (${demography.population > 0 ? ((demography.age_0_14 / demography.population) * 100).toFixed(1) : 0}% dari total)</td></tr>`;
    html += `<tr><th>Target (usia 2-7) = TAM</th><td><strong>${formatNumber(mkt.tam)} siswa</strong> ${demography.reasoning ? `<span style="font-size:11px;color:#64748b;">(${escapeHtml(demography.reasoning.slice(0, 100))})</span>` : ''}</td></tr>`;
    html += `<tr><th>SAM factor</th><td>${formula.sam_factor != null ? `${(formula.sam_factor * 100).toFixed(0)}% dari TAM` : 'N/A'} ${formula.pricing_segment ? `<span style="font-size:11px;color:#64748b;">(${escapeHtml(formula.pricing_segment)})</span>` : ''}</td></tr>`;
    html += `<tr><th>SAM (target)</th><td><strong>${formatNumber(mkt.sam)} siswa</strong></td></tr>`;
    html += `<tr><th>SOM (realistis)</th><td><strong>${formatNumber(mkt.som)} siswa</strong> dalam 3 tahun</td></tr>`;
    html += `<tr><th>SPP bulanan</th><td>${formatCurrency(formula.spp_monthly)}</td></tr>`;
    html += `<tr><th>Sumber SPP</th><td>${formula.spp_source === "tinyfish_research" ? `📊 Web Research (${formula.researched_spp?.count || 0} data)` : "📊 Benchmark regional"}</td></tr>`;
    html += `<tr><th>Range SPP</th><td>${formatCurrency(formula.spp_range_min)} - ${formatCurrency(formula.spp_range_max)}</td></tr>`;
    html += `<tr><th>Kompetitor aktif</th><td>${formatNumber(formula.competitor_poi_count)} (${competitorMap?.density_level || '-'})</td></tr>`;
    html += `<tr><th>Kapasitas per POI</th><td>${formatNumber(formula.average_capacity_benchmark)} murid (range ${formatNumber(formula.capacity_range_min)}-${formatNumber(formula.capacity_range_max)})</td></tr>`;
    if (supplyBased.total_capacity != null) {
      html += `<tr><th>Total kapasitas kompetitor</th><td>${formatNumber(supplyBased.total_capacity)} (${supplyBased.utilization_rate ? (supplyBased.utilization_rate * 100).toFixed(0) + '% util' : '-'})</td></tr>`;
      html += `<tr><th>Active market (isi)</th><td>${formatNumber(supplyBased.active_market)} siswa terisi</td></tr>`;
    }
    html += `<tr><th>Market Gap</th><td><strong>${mkt.market_gap > 0 ? formatNumber(mkt.market_gap) + ' siswa (peluang)' : mkt.market_gap < 0 ? Math.abs(mkt.market_gap) + ' siswa (over supply)' : '-'}</strong></td></tr>`;
    if (mkt.market_share != null) {
      html += `<tr><th>Market Share target</th><td><strong>${mkt.market_share}%</strong></td></tr>`;
    }
    html += `</table></div>`;

    // Simulasi Revenue
    html += `<div style="margin-top:14px;padding:12px;background:#fff;border-radius:10px;border:1px solid #e2e8f0;">`;
    html += `<h5 style="margin:0 0 8px;font-size:13px;color:#334155;">💰 Simulasi Revenue</h5>`;
    html += `<div class="pp-metrics-grid" style="grid-template-columns:repeat(3, 1fr);">`;
    html += `<div class="pp-metric-card" style="border-left:4px solid #94a3b8;"><div class="metric-label">Low (1% penetrasi)</div><div class="metric-value">${formatNumber(scenarios?.low?.students)} siswa</div><div class="metric-sublabel">${formatCurrency(scenarios?.low?.annual_revenue)}/thn</div></div>`;
    html += `<div class="pp-metric-card" style="border-left:4px solid #2563eb;"><div class="metric-label">Mid (2% penetrasi)</div><div class="metric-value">${formatNumber(scenarios?.mid?.students)} siswa</div><div class="metric-sublabel">${formatCurrency(scenarios?.mid?.annual_revenue)}/thn</div></div>`;
    html += `<div class="pp-metric-card" style="border-left:4px solid #0f766e;"><div class="metric-label">High (5% penetrasi)</div><div class="metric-value">${formatNumber(scenarios?.high?.students)} siswa</div><div class="metric-sublabel">${formatCurrency(scenarios?.high?.annual_revenue)}/thn</div></div>`;
    html += `</div>`;
    html += `<table class="narrative-table narrative-table-compact" style="margin-top:10px;">`;
    html += `<tr><th>Revenue (Mid)</th><td>${formatCurrency(scenarios?.mid?.annual_revenue)}/tahun</td></tr>`;
    html += `<tr><th>Break Even</th><td>${structured?.unit_economics?.break_even_students ? formatNumber(structured.unit_economics.break_even_students) + ' siswa' : '-'}</td></tr>`;
    if (structured?.unit_economics?.estimated_cost_monthly) {
      html += `<tr><th>Biaya operasional/bulan</th><td>${formatCurrency(structured.unit_economics.estimated_cost_monthly)}</td></tr>`;
    }
    if (structured?.unit_economics?.margin_estimate != null) {
      html += `<tr><th>Estimasi margin</th><td>${structured.unit_economics.margin_estimate}%</td></tr>`;
    }
    html += `</table></div>`;

    // Reasoning
    if (mkt.reasoning) {
      html += `<div style="margin-top:10px;padding:10px;background:#f1f5f9;border-radius:8px;font-size:12px;color:#475569;">
        <strong style="color:#334155;">📝 Catatan Metodologi:</strong> ${escapeHtml(mkt.reasoning)}
      </div>`;
    }
    html += `</div>`;
  }

  // Manual fallback
  if (manual && !structured) {
    html += `<div class="pp-section"><h4>📊 Perhitungan Manual (Fallback)</h4>`;
    html += `<p>${escapeHtml(manual.executive_summary)}</p>`;
    html += `<div class="pp-metrics-grid">`;
    html += `<div class="pp-metric-card"><div class="metric-label">Kompetitor</div><div class="metric-value">${manual.key_metrics?.competitor_count || 0}</div></div>`;
    html += `<div class="pp-metric-card"><div class="metric-label">SPP Rata-rata</div><div class="metric-value">${formatCurrency(manual.key_metrics?.avg_spp)}</div></div>`;
    html += `<div class="pp-metric-card"><div class="metric-label">Market Size Est.</div><div class="metric-value">${formatCurrency(manual.key_metrics?.estimated_market_size)}</div></div>`;
    html += `</div></div>`;
  }

  // ── Sumber & Referensi Market (clickable) ──
  const sppSources = spp?.sources || tinyfish?.spp?.sources || [];
  const researchSources = structured?.competitor_research?.sources || [];
  const enrichSources = [
    ...(structured?.ai_enrichment?.buying_power_intel?.source_links || []),
    ...(structured?.ai_enrichment?.family_activity_intel?.source_links || []),
  ];
  const allMarketSources = [
    ...sppSources.map(s => ({ title: s.title || s.url || '-', url: s.url || '', category: 'SPP Research' })),
    ...researchSources.map(s => ({ title: s.title || s.url || '-', url: s.url || '', category: s.category || 'Competitor Research' })),
    ...enrichSources.map(url => ({ title: typeof url === 'string' ? url : url.title || '-', url: typeof url === 'string' ? url : url.url || '', category: 'AI Enrichment' })),
  ];
  const seenUrls = new Set();
  const uniqueMarketSources = allMarketSources.filter(s => {
    const u = (s.url || '').toLowerCase();
    if (!u) return true;
    if (seenUrls.has(u)) return false;
    seenUrls.add(u);
    return true;
  }).slice(0, 15);

  if (uniqueMarketSources.length) {
    html += `<div class="pp-section"><h4>🔗 Sumber & Referensi (${uniqueMarketSources.length})</h4><div class="research-links">`;
    uniqueMarketSources.forEach(s => {
      html += `<div class="research-link-card">`;
      if (s.url) {
        html += `<a href="${escapeAttribute(s.url)}" target="_blank" rel="noreferrer" style="color:#0b5c55;text-decoration:none;font-weight:600;font-size:0.88rem;">${escapeHtml(s.title)}</a>`;
      } else {
        html += `<span style="font-weight:600;font-size:0.88rem;color:#6b7280;">${escapeHtml(s.title)}</span>`;
      }
      if (s.category) html += `<div class="research-link-meta" style="font-size:10px;color:#94a3b8;">${escapeHtml(s.category)}</div>`;
      if (s.url) html += `<div class="research-link-meta" style="font-size:9px;color:#cbd5e1;word-break:break-all;">${escapeHtml(s.url.slice(0, 120))}</div>`;
      html += `</div>`;
    });
    html += `</div></div>`;
  }

  structuredResultsEl.innerHTML = html || '<p class="muted">Data market size belum tersedia. Jalankan analisa area untuk melihat perhitungan TAM/SAM/SOM.</p>';
}

function renderUnifiedDeepResearch(result) {
  if (!deepResearchResultsEl) return;
  let dr = result?.deep_research;

  // ── Fallback: build from structured analysis if deep_research is null ──
  if (!dr) {
    const structured = result?.structured || latestStructuredAnalysis || {};
    const topDistrict = structured?.district_analysis?.[0] || {};
    const demo = topDistrict?.demography || {};
    const market = structured?.market_estimation || {};
    const comp = structured?.competitor_map || {};
    const facilities = topDistrict?.facilities || {};
    const accessibility = topDistrict?.accessibility || {};
    const economy = topDistrict?.economy || {};
    const marketNeeds = topDistrict?.market_needs || {};
    const decision = structured?.decision || {};
    const enrichment = structured?.ai_enrichment || {};
    const scenarios = market.market_size_scenarios || {};
    const formula = market.market_size_formula || {};

    dr = {
      headline: decision.reason || `Analisa area ${topDistrict.district_name || 'target'} - ${decision.recommendation || 'CONSIDER'}`,
      accessibility: accessibility.reasoning || (accessibility.accessibility_score ? `Aksesibilitas: ${accessibility.accessibility_score}` : ''),
      demography: demo.reasoning || (demo.population ? `${formatNumber(demo.population)} jiwa, ${formatNumber(demo.early_childhood_population || 0)} anak usia dini. Sumber: ${demo.source || 'Dukcapil'}.` : ''),
      marketNeed: marketNeeds.reasoning || (comp.count_estimate ? `${formatNumber(comp.count_estimate)} kompetitor, density: ${comp.density_level || '-'}.` : ''),
      facilitiesEnvironment: facilities.reasoning || (facilities.total_family_facilities ? `${formatNumber(facilities.total_family_facilities)} fasilitas keluarga terdeteksi.` : ''),
      promotionPartnership: Array.isArray(topDistrict?.promotion?.community_links) ? topDistrict.promotion.community_links.join(' | ') : (enrichment?.family_activity_intel?.signal_level ? `Family activity signal: ${enrichment.family_activity_intel.signal_level}` : ''),
      digitalFootprint: Array.isArray(topDistrict?.digital_footprint?.instagram) ? topDistrict.digital_footprint.instagram.join(' | ') : '',
      digitalFootprintExamples: Array.isArray(topDistrict?.promotion?.child_events) ? topDistrict.promotion.child_events : (enrichment?.family_activity_intel?.examples || []),
      digitalFootprintReferences: [],
      sourceDetails: Array.isArray(structured?.competitor_research?.sources) ? structured.competitor_research.sources : [],
      marketSizeShare: market.reasoning || (market.tam ? `TAM: ${formatNumber(market.tam)} | SAM: ${formatNumber(market.sam)} | SOM: ${formatNumber(market.som)} | Market Size: ${formatCurrency(market.market_size)}` : ''),
      implication: decision.reason || (market.market_gap > 0 ? `Market gap ${formatNumber(market.market_gap)} siswa - peluang masih terbuka.` : ''),
      sourcesUsed: [
        ...(Array.isArray(enrichment?.buying_power_intel?.source_links) ? enrichment.buying_power_intel.source_links : []),
        ...(Array.isArray(enrichment?.family_activity_intel?.source_links) ? enrichment.family_activity_intel.source_links : []),
      ].slice(0, 8),
    };
  }

  let html = '';
  // Always show all sections, even with fallback text
  const sections = [
    { key: 'headline', icon: '🧠', title: 'Ringkasan Utama', value: dr.headline },
    { key: 'accessibility', icon: '🚗', title: 'Aksesibilitas & Transportasi', value: dr.accessibility },
    { key: 'demography', icon: '👶', title: 'Analisa Demografi', value: dr.demography },
    { key: 'marketNeed', icon: '📈', title: 'Kebutuhan Pasar', value: dr.marketNeed },
    { key: 'facilitiesEnvironment', icon: '🏫', title: 'Fasilitas & Lingkungan Sekitar', value: dr.facilitiesEnvironment },
    { key: 'promotionPartnership', icon: '🤝', title: 'Strategi Promosi & Kerjasama', value: dr.promotionPartnership },
    { key: 'digitalFootprint', icon: '🌐', title: 'Digital Footprint & Online Presence', value: dr.digitalFootprint },
    { key: 'marketSizeShare', icon: '📊', title: 'Estimasi Market Size & Share', value: dr.marketSizeShare },
    { key: 'implication', icon: '💡', title: 'Implikasi & Rekomendasi Bisnis', value: dr.implication },
  ];

  sections.forEach((sec) => {
    const content = sec.value || 'Data untuk bagian ini belum tersedia dari riset AI.';
    html += `<div class="pp-section" style="border-left:3px solid ${sec.value ? '#0b5c55' : '#cbd5e1'}; padding-left:12px; margin-bottom:12px;">`;
    html += `<h4 style="margin:0 0 4px;">${sec.icon} ${sec.title}</h4>`;
    html += `<p style="margin:0;font-size:0.92rem;line-height:1.5;">${escapeHtml(content)}</p>`;
    html += `</div>`;
  });

  // Digital Footprint Examples
  if (dr.digitalFootprintExamples?.length) {
    html += `<div class="pp-section"><h4>🎯 Contoh Kegiatan Digital</h4><ul style="margin:0;padding-left:18px;">`;
    dr.digitalFootprintExamples.forEach((item) => {
      html += `<li style="margin-bottom:4px;font-size:0.9rem;">${escapeHtml(item)}</li>`;
    });
    html += `</ul></div>`;
  }

  // All Sources with clickable links
  const allSources = [...(dr.sourceDetails || []), ...(dr.digitalFootprintReferences || [])];
  const seenUrls = new Set();
  const uniqueSources = allSources.filter((s) => {
    const url = (s.url || '').toLowerCase();
    if (!url || seenUrls.has(url)) return false;
    seenUrls.add(url);
    return true;
  }).slice(0, 15);

  if (uniqueSources.length) {
    html += `<div class="pp-section"><h4>🔗 Semua Sumber & Referensi (${uniqueSources.length})</h4>`;
    html += `<div class="research-links">`;
    uniqueSources.forEach((s) => {
      const url = s.url || '';
      const title = s.title || s.label || url;
      const category = s.category || s.source || '';
      html += `<div class="research-link-card">`;
      if (url) {
        html += `<a href="${escapeAttribute(url)}" target="_blank" rel="noreferrer" style="color:#0b5c55;text-decoration:none;font-weight:600;font-size:0.92rem;">${escapeHtml(title)}</a>`;
      } else {
        html += `<span style="font-weight:600;font-size:0.92rem;">${escapeHtml(title)}</span>`;
      }
      if (category) html += `<div class="research-link-meta" style="font-size:11px;color:#64748b;">${escapeHtml(category)}</div>`;
      if (url) html += `<div class="research-link-meta" style="font-size:10px;color:#94a3b8;word-break:break-all;">${escapeHtml(url)}</div>`;
      html += `</div>`;
    });
    html += `</div></div>`;
  }

  // Sources used summary
  const sourcesUsed = dr.sourcesUsed || [];
  if (sourcesUsed.length) {
    html += `<div class="pp-section"><h4>📚 Sumber yang Digunakan</h4><ul style="margin:0;padding-left:18px;">`;
    sourcesUsed.forEach((s) => {
      const label = typeof s === 'string' ? s : (s.title || s.label || s.url || '-');
      const url = typeof s === 'object' ? s.url : '';
      if (url) {
        html += `<li style="margin-bottom:3px;font-size:0.9rem;"><a href="${escapeAttribute(url)}" target="_blank" rel="noreferrer" style="color:#0b5c55;">${escapeHtml(label)}</a></li>`;
      } else {
        html += `<li style="margin-bottom:3px;font-size:0.9rem;">${escapeHtml(label)}</li>`;
      }
    });
    html += `</ul></div>`;
  }

  deepResearchResultsEl.innerHTML = html || '<p class="muted">Detail AI research belum tersedia.</p>';
}

function renderUnifiedSocialNews(result) {
  if (!socialNewsResultsEl) return;
  const sm = result?.tinyfish?.social_media;
  const nw = result?.tinyfish?.news;

  let html = '';

  // Social Media
  if (sm) {
    html += `<div class="pp-section"><h4>📱 Sosial Media (${sm.platformStats?.length || 0} platform)</h4>`;
    if (sm.summary) html += `<p>${escapeHtml(sm.summary)}</p>`;
    if (sm.platformStats?.length) {
      html += `<div class="pp-platform-grid">`;
      sm.platformStats.forEach((p) => {
        html += `<div class="pp-platform-stat"><div class="stat-count">${p.count}</div><div class="stat-label">${escapeHtml(p.platform)}</div></div>`;
      });
      html += `</div>`;
    }
    if (sm.events?.length) {
      html += `<h4 style="margin-top:10px;">🎯 Kegiatan Ditemukan</h4>`;
      sm.events.slice(0, 5).forEach((e) => {
        html += `<div class="pp-event-card"><span class="event-label">${escapeHtml(e.label)}</span><div class="event-text">${escapeHtml(e.text)}</div>`;
        if (e.url) html += `<a href="${escapeAttribute(e.url)}" target="_blank" rel="noreferrer" style="font-size:11px;color:#0b5c55;">Lihat sumber →</a>`;
        html += `</div>`;
      });
    }
    if (sm.sources?.length) {
      html += `<div style="margin-top:10px;"><h4>🔗 Sumber Sosial Media</h4><div class="research-links">`;
      sm.sources.slice(0, 5).forEach((s) => {
        const url = s.url || '';
        const title = s.title || url;
        html += `<div class="research-link-card">`;
        if (url) {
          html += `<a href="${escapeAttribute(url)}" target="_blank" rel="noreferrer" style="color:#0b5c55;text-decoration:none;font-weight:600;font-size:0.85rem;">${escapeHtml(title)}</a>`;
        } else {
          html += `<span style="font-weight:600;font-size:0.85rem;">${escapeHtml(title)}</span>`;
        }
        if (url) html += `<div class="research-link-meta" style="font-size:10px;color:#94a3b8;word-break:break-all;">${escapeHtml(url)}</div>`;
        html += `</div>`;
      });
      html += `</div></div>`;
    }
    html += `</div>`;
  }

  // News
  if (nw) {
    html += `<div class="pp-section"><h4>📰 Berita (${nw.portalStats?.length || 0} portal)</h4>`;
    if (nw.summary) html += `<p>${escapeHtml(nw.summary)}</p>`;
    if (nw.usedResearchApi && nw.researchReport) {
      html += `<div class="pp-section" style="margin-top:10px;background:#f8fafc;"><h4>Sintesis AI Research</h4><div style="white-space:pre-wrap;line-height:1.55;">${escapeHtml(nw.researchReport)}</div></div>`;
    }
    if (nw.portalStats?.length) {
      html += `<div class="pp-platform-grid">`;
      nw.portalStats.forEach((p) => {
        html += `<div class="pp-platform-stat"><div class="stat-count">${p.count}</div><div class="stat-label">${escapeHtml(p.portal)}</div></div>`;
      });
      html += `</div>`;
    }
    if (nw.events?.length) {
      html += `<h4 style="margin-top:10px;">🎯 Kegiatan Ditemukan</h4>`;
      nw.events.slice(0, 5).forEach((e) => {
        html += `<div class="pp-event-card"><span class="event-label">${escapeHtml(e.label)}</span><div class="event-text">${escapeHtml(e.text)}</div>`;
        if (e.url) html += `<a href="${escapeAttribute(e.url)}" target="_blank" rel="noreferrer" style="font-size:11px;color:#0b5c55;">Lihat sumber →</a>`;
        html += `</div>`;
      });
    }
    if (nw.sources?.length) {
      html += `<div style="margin-top:10px;"><h4>🔗 Sumber Berita</h4><div class="research-links">`;
      nw.sources.slice(0, 5).forEach((s) => {
        const url = s.url || '';
        const title = s.title || url;
        html += `<div class="research-link-card">`;
        if (url) {
          html += `<a href="${escapeAttribute(url)}" target="_blank" rel="noreferrer" style="color:#0b5c55;text-decoration:none;font-weight:600;font-size:0.85rem;">${escapeHtml(title)}</a>`;
        } else {
          html += `<span style="font-weight:600;font-size:0.85rem;">${escapeHtml(title)}</span>`;
        }
        if (url) html += `<div class="research-link-meta" style="font-size:10px;color:#94a3b8;word-break:break-all;">${escapeHtml(url)}</div>`;
        html += `</div>`;
      });
      html += `</div></div>`;
    }
    html += `</div>`;
  }

  // If no data at all
  if (!sm && !nw) {
    html = '<p class="muted">Data sosial media dan berita belum tersedia. Klik tombol Analisa Area untuk menjalankan riset.</p>';
  }

  socialNewsResultsEl.innerHTML = html;
}

async function runUnifiedAnalysis() {
  if (!latestAnalysisContext || !latestAnalysisFallbackContext) {
    setStatus("Jalankan pencarian lokasi terlebih dulu.", true);
    return;
  }

  const mbMap = getMaplibreMap();
  const center = mbMap ? mbMap.getCenter() : { lat: DEFAULT_CENTER.lat, lng: DEFAULT_CENTER.lon };
  const locationContext = {
    subdistrict: districtNameEl.textContent || "",
    city: cityNameEl.textContent || "",
    village: streetNameEl.textContent || "",
    ...(latestAnalysisContext?.locationContext || {}),
  };

  unifiedLoadingEl.classList.remove("hidden");
  isProcessing = true;
  syncActionButtons();
  advanceResearchWorkflow(6);
  unifiedLoadingText.textContent = "Layer 1: AI sedang meriset SPP kompetitor & daya beli...";
  tinyfishStatusEl.textContent = "Meriset...";
  litellmStatusEl.textContent = "Menunggu...";
  manualStatusEl.textContent = "Menunggu...";
  unifiedAnalysisBtn.disabled = true;
  appendActivityLog("Memulai analisa area gabungan (AI Research → LiteLLM → Manual)...");

  try {
    const response = await fetch(`${API_BASE}/api/unified-analysis`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lat: center.lat,
        lon: center.lng,
        locationContext,
        areaCoverage: latestAnalysisContext?.areaCoverage || [],
        crawledPois: latestAnalysisContext?.crawledPois || latestBasePois,
        existingStructured: latestStructuredAnalysis,
        reverseGeocodeResult: latestAnalysisContext?.reverseGeocodeResult || null,
        demographyPayload: latestAnalysisContext?.demographyPayload || null,
      }),
    });

    const data = await response.json();
    if (data.error) {
      failResearchWorkflow(6);
      setStatus(`Error: ${data.error}`, true);
      appendActivityLog(`Error: ${data.error}`, "error");
      return false;
    }

    latestUnifiedResult = data;
    // Batch ini menyelesaikan riset Dukcapil, kompetitor, daya beli, sosial,
    // berita, promosi, dan evidence sebelum disintesis menjadi intelligence.
    advanceResearchWorkflow(13);

    // Update status badges
    const activeLayer = data.meta?.active_layer || "none";
    const layerFailed = data.meta?.layer_failed || {};
    tinyfishStatusEl.textContent = activeLayer === "tinyfish" ? "✅ Aktif" : (layerFailed.tinyfish ? "❌ Gagal" : "⏭ Skip");
    litellmStatusEl.textContent = activeLayer === "litellm" ? "✅ Aktif" : (layerFailed.litellm_structured || layerFailed.litellm_deep ? "❌ Gagal" : "⏭ Skip");
    manualStatusEl.textContent = activeLayer === "manual" ? "✅ Aktif" : "⏭ Skip";

    // Render results
    renderUnifiedStructured(data);
    renderUnifiedDeepResearch(data);
    renderUnifiedSocialNews(data);
    renderTinyfishPurchasingPower(data?.tinyfish?.purchasing_power);

    // Update existing analysis displays
    if (data.structured) {
      latestStructuredAnalysis = data.structured;
      renderStructuredAnalysis(data.structured, latestAnalysisFallbackContext);
    }

    const elapsed = data.meta?.elapsed_ms || 0;
    setStatus(`Analisa area selesai dalam ${(elapsed / 1000).toFixed(1)} detik.`);
    appendActivityLog(`Analisa area gabungan selesai: layer ${activeLayer}.`, "success");
    return true;
  } catch (error) {
    failResearchWorkflow(6);
    setStatus(`Error: ${error.message}`, true);
    appendActivityLog(`Error: ${error.message}`, "error");
    return false;
  } finally {
    unifiedLoadingEl.classList.add("hidden");
    unifiedAnalysisBtn.disabled = false;
    isProcessing = false;
    syncActionButtons();
  }
}

async function runAiAreaAnalysis() {
  if (!latestAnalysisContext || !latestAnalysisFallbackContext) {
    setStatus("Jalankan analisa lokasi terlebih dulu sebelum analisa AI area.", true);
    return;
  }

  const controller = new AbortController();
  activeController = controller;
  isProcessing = true;
  syncActionButtons();
  setAiAreaLoading(true);
  setStatus("AI Deep Research sedang berjalan - crawling data dari internet...");
  appendActivityLog("AI Deep Research sedang dijalankan - crawl data dari internet dan analisa AI.");

  try {
    const payload = {
      lat: latestAnalysisContext.lat,
      lon: latestAnalysisContext.lon,
      radius: latestAnalysisContext.radius,
      streetName: document.getElementById("street-name")?.textContent || "-",
      locationContext: latestAnalysisContext.locationContext || {},
      areaCoverage: latestAnalysisContext.areaCoverage || [],
      crawledPois: latestAnalysisContext.crawledPois || [],
      structuredResult: latestStructuredAnalysis || {},
    };

    appendActivityLog("Step 1/3: Membangun research queries dan crawling data dari Google, DuckDuckGo...");

    const response = await fetch(`${API_BASE}/api/ai-area-analysis`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${response.status}`);
    }

    const result = await response.json();
    renderAiAreaAnalysis(result);

    if (result.meta?.has_deep_research) {
      setStatus("AI Deep Research selesai - analisa lengkap dengan data riset internet.");
      appendActivityLog("AI Deep Research berhasil - deep research + analisa AI selesai.", "success");
    } else {
      setStatus("Analisa AI Area selesai (mode lokal).");
      appendActivityLog("Analisa AI Area selesai (deep research tidak tersedia, menggunakan analisa lokal).", "success");
    }
  } catch (error) {
    if (error.name === "AbortError") {
      setStatus("Analisa AI Area dibatalkan.", true);
      appendActivityLog("Analisa AI Area dibatalkan.", "error");
      return;
    }
    if (aiAreaResultsEl) {
      aiAreaResultsEl.innerHTML = `<p style="color:#dc2626;">Gagal menjalankan analisa AI: ${escapeHtml(error.message)}</p>`;
    }
    setStatus("Analisa AI Area gagal.", true);
    appendActivityLog(error.message || "Analisa AI Area gagal.", "error");
  } finally {
    activeController = null;
    isProcessing = false;
    syncActionButtons();
    setAiAreaLoading(false);
  }
}


async function analyzeLocation(lat, lon, radius) {
  const controller = new AbortController();
  activeController = controller;
  isProcessing = true;
  latestAnalysisContext = null;
  latestAnalysisFallbackContext = null;
  resetAiAnalysisPanel("Selesaikan crawl Google Maps dulu, lalu klik Analisa area untuk menjalankan perhitungan Dukcapil.");
  syncActionButtons();
  setLoadingState(true, { map: true, analysis: false, table: true });
  setStatus("Mengambil nama jalan, crawl Google Maps, dan menyiapkan data Dukcapil...");
  appendActivityLog(`Analisa dimulai untuk koordinat ${lat}, ${lon} dengan radius ${radius} meter.`);

  try {
    advanceResearchWorkflow(2);
    appendActivityLog("Memanggil reverse geocode untuk menentukan kelurahan, kecamatan, dan kota.");
    let geoData = null;
    let address = {};
    try {
      geoData = await reverseGeocode(lat, lon, controller.signal);
      address = geoData.address || {};
    } catch (geoError) {
      appendActivityLog(`Reverse geocode gagal: ${geoError.message}. Sistem melanjutkan crawl lokasi menggunakan koordinat mentah.`, "error");
    }
    const locationContext = extractLocationContext(address);
    const districtName = locationContext.subdistrict || locationContext.district || "Kecamatan tidak ditemukan";
    const cityName = locationContext.city || "Kota tidak ditemukan";
    const streetName =
      address.road ||
      address.pedestrian ||
      address.neighbourhood ||
      address.suburb ||
      geoData?.display_name ||
      "Nama jalan tidak ditemukan";

    if (streetNameEl) streetNameEl.textContent = streetName;
    if (districtNameEl) districtNameEl.textContent = districtName;
    if (cityNameEl) cityNameEl.textContent = cityName;
    appendActivityLog(`Wilayah terdeteksi: ${districtName}, ${cityName}.`, "success");
    advanceResearchWorkflow(3);
    setStatus(`Titik koordinat berada di Kecamatan ${districtName}, ${cityName}.`);
    await sleep(1200);
    const sourceMode = poiSourceInput?.value || "maps-crawler";
    const sourceModeLabel = sourceMode === "openstreetmap"
      ? "OpenStreetMap / Overpass"
      : sourceMode === "arcgis-places"
        ? "ArcGIS Places"
        : sourceMode === "mix-search"
          ? "Mix Search"
        : "Google Maps crawler";
    setStatus(`Menjalankan pencarian POI dari ${sourceModeLabel}...`);
    advanceResearchWorkflow(4);

    const poiPayload = await fetchPois(lat, lon, radius, locationContext, controller.signal, sourceMode);
    const pois = Array.isArray(poiPayload?.items) ? poiPayload.items : [];
    advanceResearchWorkflow(5);
    latestPoiMeta = poiPayload?.meta || {};
    const effectiveRadius = Number(poiPayload?.meta?.effectiveRadius || 3000);
    const areaCoverage = Array.isArray(poiPayload?.meta?.areaCoverage) ? poiPayload.meta.areaCoverage : [];
    const crawlPlan = Array.isArray(poiPayload?.meta?.crawlPlan) ? poiPayload.meta.crawlPlan : [];
    const summary = summarizePois(pois);
    const supporting = getTopPois(pois, "positive");
    const risks = getTopPois(pois, "risk");
    const googleMapsTotal = Number(poiPayload?.meta?.googleMapsTotal || 0);
    const googleMapsWithCoords = Number(poiPayload?.meta?.googleMapsWithCoords || 0);
    const googleMapsWithoutCoords = Math.max(0, googleMapsTotal - googleMapsWithCoords);
    const coordSources = poiPayload?.meta?.googleMapsCoordSources || {};
    const backendHotmapInRadius = Number(poiPayload?.meta?.backendHotmapInRadius || 0);
    const fallbackUsed = Boolean(poiPayload?.meta?.fallbackUsed);
    const coordSourceLabel = Object.entries(coordSources)
      .map(([key, value]) => `${key}:${value}`)
      .join(", ");

    appendActivityLog(`POI berhasil dimuat: ${pois.length} item dalam radius ${effectiveRadius} meter. Sumber aktif: ${[...new Set(pois.map((poi) => getPoiSourceLabel(poi.source)))].join(", ") || "-"}.`, "success");
    if (poiPayload.meta?.categoryBreakdown) {
      const counts = Object.entries(poiPayload.meta.categoryBreakdown).map(([category, count]) => `${category}: ${count}`).join(", ") || "tidak ada";
      appendActivityLog(`Komposisi POI yang diterima backend: ${counts}.`);
    }
    if (["arcgis-places", "mix-search"].includes(sourceMode) && poiPayload.meta?.arcgisPlacesByGroup) {
      const groups = poiPayload.meta.arcgisPlacesByGroup;
      appendActivityLog(sourceMode === "mix-search"
        ? `Mix Search · ArcGIS Places: ${groups.residential || 0}/60 hunian.`
        : `ArcGIS Places: ${groups.residential || 0}/60 hunian, ${groups.education || 0}/20 kompetitor, ${groups["family-services"] || 0}/20 affiliate.`, "success");
    }
    if (["arcgis-places", "mix-search"].includes(sourceMode) && poiPayload.meta?.arcgisPlacesError) {
      appendActivityLog(`ArcGIS Places error: ${poiPayload.meta.arcgisPlacesError}`, "error");
    }
    if (areaCoverage.length) {
      const areaAction = sourceMode === "mix-search"
        ? "Mix Search mengambil perumahan hanya dari ArcGIS Places; Kids Store, Day Care, kompetitor, dan Affiliate dari Google Maps Crawler."
        : sourceMode === "arcgis-places"
        ? "ArcGIS Places mencari POI langsung dari titik dan radius."
        : sourceMode === "openstreetmap"
          ? "Overpass mencari POI langsung dari titik dan radius."
          : "Crawl POI dijalankan per kelurahan untuk tiap kategori.";
      appendActivityLog(`Cakupan radius 3 km meliputi ${areaCoverage.length} kelurahan: ${areaCoverage.map((area) => area.village || area.subdistrict || area.district || area.city).filter(Boolean).join(", ")}. ${areaAction}`, "success");
      if (districtNameEl) districtNameEl.textContent = areaCoverage.map((area) => area.village || area.subdistrict || area.district || area.city).filter(Boolean).slice(0, 3).join(", ");
    }
    if (crawlPlan.length) {
      appendActivityLog(`Rencana crawl backend: ${crawlPlan.length} query kategori-area.`, "success");
      crawlPlan.slice(0, 12).forEach((item) => {
        appendActivityLog(`Crawl: ${item.category} | keyword "${item.keyword}" | area ${item.area}.`);
      });
      if (crawlPlan.length > 12) {
        appendActivityLog(`Masih ada ${crawlPlan.length - 12} query crawl tambahan dengan pola yang sama.`);
      }
    }
    if (googleMapsTotal > 0) {
      appendActivityLog(`Google Maps Crawl mengumpulkan ${googleMapsTotal} POI, ${googleMapsWithCoords} punya koordinat marker, ${googleMapsWithoutCoords} sisanya belum berhasil digeocode.`, googleMapsWithCoords > 0 ? "success" : "error");
      if (coordSourceLabel) {
        appendActivityLog(`Sumber koordinat Google crawl: ${coordSourceLabel}.`, "success");
      }
    }
    if (backendHotmapInRadius > 0) {
      appendActivityLog(`Backend Hotspot V2 menyiapkan ${backendHotmapInRadius} titik berkordinat untuk dashboard.`, "success");
    }
    if (fallbackUsed) {
      appendActivityLog(`Backend POI tidak mengembalikan data dari ${sourceModeLabel}.`, "error");
    }
    if (poiTotalEl) poiTotalEl.textContent = String(pois.length);
    if (positiveScoreEl) positiveScoreEl.textContent = String(summary.counts.positive);
    if (riskScoreEl) riskScoreEl.textContent = String(summary.counts.risk);
    renderPoiLists(supporting, risks, pois);
    renderPoiSources(poiPayload.meta, pois);
    renderResearchSources(poiPayload.meta.externalResearch || {});
    renderPoiBreakdowns(pois);
    updateMap(lat, lon, effectiveRadius, pois);
    setResearchLoading(true, "POI selesai. Menjalankan pipeline riset area dan intelligence feed...");
    appendActivityLog("POI selesai. Loading Studi Kelayakan dan News & Intelligence Live Feed diaktifkan.", "success");

    // Heatmap foot traffic now only shown on foot-traffic-dashboard.html
    // Main map keeps POIs clickable without heatmap overlay
    console.log("HEATMAP: Skipped on main map — use Dashboard Foot Traffic for heatmap.");
    if (heatmapStatusEl) heatmapStatusEl.textContent = "Nonaktif (lihat Dashboard)";
    if (heatmapLayer) {
      try {
        const mbMap = getMaplibreMap();
        if (mbMap) {
          mbMap.setLayoutProperty('fallback-heatmap-glow', 'visibility', 'none');
          mbMap.setLayoutProperty('fallback-heatmap-marker', 'visibility', 'none');
        }
      } catch (e) {}
      heatmapLayer = null;
    }

    syncActionButtons();
    if (poiPayload.meta?.backendError) {
      appendActivityLog(`Backend POI mengembalikan fallback kosong: ${poiPayload.meta.backendError}.`, "error");
    }
    if (poiPayload.meta?.degradedSources?.googleHousingTimedOut) {
      appendActivityLog("Google Maps crawl melewati batas waktu. POI dari sumber lain tetap ditampilkan jika tersedia.", "error");
    }
    if (poiPayload.meta?.degradedSources?.externalResearchTimedOut) {
      appendActivityLog("Riset eksternal melewati batas waktu. Crawl lokasi tetap dilanjutkan tanpa ringkasan riset lengkap.", "error");
    }

    latestAnalysisContext = buildAnalysisContext({
      lat,
      lon,
      effectiveRadius,
      streetName,
      locationContext,
      areaCoverage,
      pois,
      externalResearch: poiPayload.meta.externalResearch || {},
      reverseGeocodeResult: geoData || null,
      demographyPayload: null,
    });
    latestAnalysisFallbackContext = {
      streetName,
      districtName,
      cityName,
      province: locationContext.province || "",
      poiCount: pois.length,
      supportingPois: supporting,
      riskPois: risks,
    };
    renderResults(buildWebsiteShortlist(locationContext, areaCoverage));
    if (!isDrawerOpen("drawer-shortlist")) {
      toggleDrawer("drawer-shortlist");
    } else {
      syncShortlistNotification();
    }
    appendActivityLog("Shortlist website ruko per kecamatan/kota berhasil dibuat.", "success");
    analysisStatusBanner.textContent = `Data POI ${poiPayload.meta?.sourceModeLabel || "terpilih"} sudah siap. Analisa area Dukcapil sedang dijalankan otomatis.`;
    renderAnalysisDropdown(
      `Hasil ${sourceModeLabel} siap`,
      `<p>Hasil POI dari ${escapeHtml(poiPayload.meta?.sourceModeLabel || "sumber terpilih")} siap dipakai. Analisa area Dukcapil akan segera menampilkan tabel perhitungan.</p>`,
    );
    appendActivityLog(`Data POI ${poiPayload.meta?.sourceModeLabel || "terpilih"} sudah siap. Tombol analisa area sekarang aktif.`, "success");
    setStatus(`${sourceModeLabel} selesai. Analisa area Dukcapil sedang diproses.`);
    syncActionButtons();
  } catch (error) {
    console.error(error);
    if (error.name === "AbortError") {
      failResearchWorkflow(researchWorkflowState.current || 1);
      setStatus("Proses dibatalkan oleh pengguna.", true);
      appendActivityLog("Proses dibatalkan oleh pengguna.", "error");
      return;
    }
    failResearchWorkflow(researchWorkflowState.current || 1);
    resetAiAnalysisPanel("Data untuk analisa area belum siap karena proses crawl Google Maps gagal.");
    setResearchLoading(false);
    setStatus(error.message || "Crawl lokasi gagal. Hasil analisa area belum bisa dijalankan.", true);
    appendActivityLog(error.message || "Terjadi kegagalan saat analisa lokasi.", "error");
  } finally {
    activeController = null;
    isProcessing = false;
    syncActionButtons();
    setLoadingState(false);
  }
}

// ==================== HAVERSINE DISTANCE ====================
function haversineDistance(lat1, lon1, lat2, lon2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ==================== HEATMAP FOOT TRAFFIC ====================

let heatmapLayer = null;
let heatmapLegend = null;
let latestHeatmapData = null;

const heatFootTrafficCheckbox = document.getElementById("heat-foot-traffic");
const heatmapStatusEl = document.getElementById("heatmap-status");
const ftAvgScoreEl = document.getElementById("ft-avg-score");
const ftPoiCountEl = document.getElementById("ft-poi-count");
const ftTotalPoisEl = document.getElementById("ft-total-pois");
const ftSourceEl = document.getElementById("ft-source");

const FOOT_TRAFFIC_GRADIENT = {
  0.0: "#3b82f6",   // Biru = sepi
  0.25: "#22c55e",  // Hijau = rendah
  0.5: "#eab308",   // Kuning = sedang
  0.75: "#f97316",  // Orange = ramai
  1.0: "#ef4444",   // Merah = sangat ramai
};

// Note: Maplibre GL JS tidak memerlukan custom pane seperti Leaflet.
// Heatmap layers kini langsung dirender di canvas utama dengan z-index layer.
function ensureHeatmapPane() {
  // Tidak perlu lagi untuk Maplibre
  return null;
}

/**
 * Map foot traffic intensity (0-1) to a color.
 * Thresholds aligned with level system: very_high >= 0.65, high >= 0.45, medium >= 0.25.
 */
function getHeatColor(intensity = 0) {
  const value = Math.max(0, Math.min(1, Number(intensity) || 0));
  if (value >= 0.65) return "#ef4444";  // Sangat Ramai
  if (value >= 0.45) return "#f97316";  // Ramai
  if (value >= 0.25) return "#eab308";  // Sedang
  return "#3b82f6";                     // Sepi
}

function getHeatmapSourceLabel(poi) {
  const source = poi.source || "";
  const tags = poi.tags || {};
  if (source === "google-maps-crawl" || source === "google-maps-crawl-fallback") return "Google Maps";
  if (source === "hotmap-v2-extension") return "Hotspot Map V2";
  if (source === "overpass") return "OpenStreetMap";
  if (source === "google-places") return "Google Places";
  if (tags.coord_source === "nominatim" || tags.coord_source === "photon") return "Geocoding OSM";
  return "POI Data";
}

function computeHeatmapIntensity(poi) {
  const explicitScore = Number(poi.tags?.foot_traffic_score);
  if (Number.isFinite(explicitScore)) {
    return Math.max(0.12, Math.min(1, explicitScore / 100));
  }

  // Use POI rating as a secondary signal
  const rating = Number(poi.tags?.rating);
  const reviewCount = Number(poi.tags?.review_count) || 0;
  if (Number.isFinite(rating) && rating > 0) {
    // Higher rating + more reviews = higher foot traffic signal
    const ratingIntensity = (rating / 5) * 0.6;
    const reviewBoost = Math.min(0.4, reviewCount / 200);
    return Math.max(0.12, Math.min(1, ratingIntensity + reviewBoost));
  }

  // Category-based with realistic ranges (not fake high values)
  const categoryIntensity = {
    "education": 0.55,
    "family-services": 0.50,
    "residential": 0.40,
    "daily-needs": 0.60,
    "child-friendly": 0.50,
    "traffic-support": 0.55,
    "community": 0.45,
    "other": 0.35,
    "risk": 0.25,
  };
  return categoryIntensity[poi.category] || 0.35;
}

function buildClientHeatmapPoints(lat, lon, radius) {
  const sourcePois = dedupeMapPois([...latestBasePois, ...latestHotmapPois]).filter((poi) => {
    if (!poi.lat || !poi.lon) return false;
    const distanceKm = haversineDistance(lat, lon, poi.lat, poi.lon);
    return distanceKm <= radius / 1000;
  });

  // Build points directly from real POIs — each point = one real place
  const points = sourcePois.map((poi) => {
    const intensity = computeHeatmapIntensity(poi);
    return {
      lat: Number(poi.lat),
      lon: Number(poi.lon),
      intensity,
      score: Math.round(intensity * 100),
      level: intensity >= 0.65 ? "high" : intensity >= 0.40 ? "medium" : "low",
      name: poi.name || "POI",
      category: poi.categoryLabel || poi.category || "",
      source: getHeatmapSourceLabel(poi),
      address: poi.tags?.address || "",
      rating: poi.tags?.rating || "",
      reviewCount: poi.tags?.review_count || 0,
      mapsLink: poi.tags?.maps_link || poi.tags?.header_link_raw || "",
    };
  });

  if (points.length > 0) {
    const avgScore = Math.round(points.reduce((acc, item) => acc + item.score, 0) / points.length);
    const sourceBreakdown = {};
    points.forEach((p) => { sourceBreakdown[p.source] = (sourceBreakdown[p.source] || 0) + 1; });
    const primarySource = Object.entries(sourceBreakdown).sort((a, b) => b[1] - a[1])[0]?.[0] || "POI Data";
    return {
      footTraffic: points,
      stats: {
        totalPois: sourcePois.length,
        withFootTraffic: points.length,
        averageFootTraffic: avgScore,
        source: primarySource,
        sourceBreakdown,
      },
    };
  }

  return {
    footTraffic: [],
    stats: {
      totalPois: 0,
      withFootTraffic: 0,
      averageFootTraffic: 0,
      source: "no-data",
    },
  };
}

function buildHeatmapPointPopup(point) {
  const levelLabels = { very_high: "Sangat Ramai", high: "Ramai", medium: "Sedang", low: "Sepi" };
  const levelColors = { very_high: "#ef4444", high: "#f97316", medium: "#eab308", low: "#3b82f6" };
  const level = point.level || "low";
  const color = levelColors[level] || "#6b7280";
  const label = levelLabels[level] || level;

  let html = '<div style="font-family:system-ui,sans-serif;min-width:180px;max-width:260px;">';
  html += '<div style="font-weight:700;font-size:13px;color:#111827;margin-bottom:3px;">' + escapeHtml(point.name || "POI") + '</div>';

  if (point.category) {
    html += '<div style="font-size:11px;color:#6b7280;margin-bottom:2px;">' + escapeHtml(point.category) + '</div>';
  }

  html += '<div style="display:inline-block;padding:2px 8px;background:' + color + '18;border:1px solid ' + color + '40;border-radius:6px;font-size:11px;color:' + color + ';font-weight:600;margin:4px 0;">';
  html += '📊 Skor: ' + (point.score || 0) + '% — ' + escapeHtml(label);
  html += '</div>';

  if (point.address) {
    html += '<div style="font-size:11px;color:#6b7280;margin-top:3px;">📍 ' + escapeHtml(point.address) + '</div>';
  }

  if (point.rating) {
    html += '<div style="font-size:11px;color:#eab308;margin-top:2px;">⭐ ' + escapeHtml(String(point.rating));
    if (point.reviewCount) html += ' (' + escapeHtml(String(point.reviewCount)) + ' ulasan)';
    html += '</div>';
  }

  html += '<div style="font-size:10px;color:#9ca3af;margin-top:4px;">Sumber: ' + escapeHtml(point.source || "POI Data") + '</div>';

  if (point.mapsLink) {
    html += '<div style="margin-top:6px;"><a href="' + escapeAttribute(String(point.mapsLink)) + '" target="_blank" rel="noreferrer" style="font-size:11px;color:#2563eb;text-decoration:none;">📍 Buka di Google Maps →</a></div>';
  }

  html += '<div style="font-size:9px;color:#d1d5db;margin-top:4px;">' + escapeHtml(String(point.lat?.toFixed(6) || "")) + ', ' + escapeHtml(String(point.lon?.toFixed(6) || "")) + '</div>';
  html += '</div>';
  return html;
}

function renderFallbackHeatmapLayer(footTrafficData) {
  // Convert to GeoJSON features untuk Maplibre GL JS
  const features = [];
  
  footTrafficData.forEach((point) => {
    const intensity = Math.max(0.12, Math.min(1, Number(point.intensity) || Number(point.score) / 100 || 0.5));
    const color = getHeatColor(intensity);

    // Glow circle properties
    const glowRadius = 90 + Math.round(intensity * 120);
    const markerRadius = 8 + Math.round(intensity * 10);

    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [point.lon || point.lng, point.lat],
      },
      properties: {
        name: point.name && point.name !== "POI" ? point.name : "POI",
        lat: point.lat,
        lon: point.lon || point.lng,
        intensity: intensity,
        color: color,
        glowRadius: glowRadius,
        markerRadius: markerRadius,
        fillOpacity: 0.4 + (intensity * 0.4),
        _popupContent: buildHeatmapPointPopup(point),
      },
    });
  });

  return {
    type: 'FeatureCollection',
    features: features,
  };
}

async function fetchHeatmapData(lat, lon, radius, signal) {
  const url = new URL(`${API_BASE}/api/heatmap-data`, window.location.origin);
  url.searchParams.set("lat", lat);
  url.searchParams.set("lon", lon);
  url.searchParams.set("radius", radius);

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error("Gagal mengambil data heatmap.");
  }
  return response.json();
}

function renderFootTrafficHeatmap(footTrafficData) {
  if (heatmapLayer) {
    try {
      const mbMap = getMaplibreMap();
      if (mbMap) {
        mbMap.setLayoutProperty('fallback-heatmap-glow', 'visibility', 'none');
        mbMap.setLayoutProperty('fallback-heatmap-marker', 'visibility', 'none');
      }
    } catch (e) {}
    heatmapLayer = null;
  }

  if (!footTrafficData || footTrafficData.length === 0) {
    console.log("HEATMAP: No foot traffic data to render");
    return false;
  }

  const mbMap = getMaplibreMap();
  if (!mbMap) {
    waitForMap(() => {
      if (heatFootTrafficCheckbox) heatFootTrafficCheckbox.click();
    });
    return false;
  }

  const geojson = renderFallbackHeatmapLayer(footTrafficData);
  
  // Remove existing heatmap layer if any
  try {
    mbMap.removeLayer('fallback-heatmap-glow');
    mbMap.removeLayer('fallback-heatmap-marker');
    mbMap.removeSource('fallback-heatmap-source');
  } catch (e) {}

  // Add source
  mbMap.addSource('fallback-heatmap-source', {
    type: 'geojson',
    data: geojson,
  });

  // Glow layer (background circles)
  mbMap.addLayer({
    id: 'fallback-heatmap-glow',
    type: 'circle',
    source: 'fallback-heatmap-source',
    paint: {
      'circle-radius': ['*', ['get', 'intensity'], 120],
      'circle-color': ['get', 'color'],
      'circle-opacity': ['*', ['get', 'intensity'], 0.22],
      'circle-stroke-width': 1,
      'circle-stroke-color': ['get', 'color'],
    },
  });

  // Marker layer (foreground)
  mbMap.addLayer({
    id: 'fallback-heatmap-marker',
    type: 'circle',
    source: 'fallback-heatmap-source',
    paint: {
      'circle-radius': ['+', 8, ['*', ['get', 'intensity'], 10]],
      'circle-color': ['get', 'color'],
      'circle-opacity': ['get', 'fillOpacity'],
      'circle-stroke-width': 1.5,
      'circle-stroke-color': ['get', 'color'],
    },
  });

  // Click handler untuk heatmap marker
  mbMap.on('click', 'fallback-heatmap-marker', (e) => {
    if (!e.features || !e.features.length) return;
    const props = e.features[0].properties;
    if (props._popupContent) {
      new maplibregl.Popup({ maxWidth: 280, closeOnClick: true, autoClose: true })
        .setLngLat([props.lon, props.lat])
        .setHTML(props._popupContent)
        .addTo(mbMap);
    }
  });

  // Hover
  mbMap.on('mouseenter', 'fallback-heatmap-marker', () => {
    if (mbMap) mbMap.getCanvas().style.cursor = 'pointer';
  });
  mbMap.on('mouseleave', 'fallback-heatmap-marker', () => {
    if (mbMap) mbMap.getCanvas().style.cursor = '';
  });

  // Bring to front
  try {
    mbMap.moveLayer('fallback-heatmap-glow');
    mbMap.moveLayer('fallback-heatmap-marker');
  } catch (e) {}

  heatmapLayer = geojson;
  console.log("HEATMAP: Fallback layer added with", footTrafficData.length, "points");
  return true;
}

function updateHeatmapVisibility() {
  const visible = heatFootTrafficCheckbox?.checked;
  const mbMap = getMaplibreMap();

  if (!mbMap) return;

  if (visible) {
    try {
      mbMap.setLayoutProperty('fallback-heatmap-glow', 'visibility', 'visible');
      mbMap.setLayoutProperty('fallback-heatmap-marker', 'visibility', 'visible');
    } catch (e) {}
  } else {
    try {
      mbMap.setLayoutProperty('fallback-heatmap-glow', 'visibility', 'none');
      mbMap.setLayoutProperty('fallback-heatmap-marker', 'visibility', 'none');
    } catch (e) {}
  }

  if (heatmapStatusEl) {
    heatmapStatusEl.textContent = visible ? "Aktif" : "Nonaktif";
  }
}

function updateFootTrafficSummary(data) {
  if (!data?.stats) return;

  const stats = data.stats;
  if (ftAvgScoreEl) ftAvgScoreEl.textContent = stats.averageFootTraffic != null ? `${stats.averageFootTraffic}%` : "-";
  if (ftPoiCountEl) ftPoiCountEl.textContent = String(stats.withFootTraffic || 0);
  if (ftTotalPoisEl) ftTotalPoisEl.textContent = String(stats.totalPois || 0);

  if (ftSourceEl) {
    const sourceMap = {
      "popular-times": "Google Popular Times",
      "density-proxy": "Estimasi Kepadatan POI",
      "fallback-center": "Fallback",
      "no-data": "Belum ada data",
      "Google Maps": "Google Maps",
      "OpenStreetMap": "OpenStreetMap",
      "Hotspot Map V2": "Hotspot Map V2",
      "Google Places": "Google Places",
    };
    ftSourceEl.textContent = sourceMap[stats.source] || stats.source || "POI Data";
  }

  if (heatmapStatusEl) {
    const visible = heatFootTrafficCheckbox?.checked;
    heatmapStatusEl.textContent = visible ? "Aktif" : "Nonaktif";
  }
}

function addHeatmapLegend() {
  const mbMap = getMaplibreMap();
  if (!mbMap) return;

  // Hapus legend lama jika ada
  const existingLegend = document.querySelector('.heatmap-legend');
  if (existingLegend) existingLegend.remove();

  // Buat legend element manual (tanpa L.control Leaflet)
  const legendDiv = document.createElement('div');
  legendDiv.className = 'heatmap-legend';
  legendDiv.innerHTML = `
    <div class="heatmap-legend-title">Foot Traffic Intensity</div>
    <div class="heatmap-legend-bar"></div>
    <div class="heatmap-legend-labels">
      <span>Rendah</span>
      <span>Sedang</span>
      <span>Tinggi</span>
    </div>
  `;

  // Tambah ke map canvas container
  const mapContainer = mbMap.getContainer();
  if (mapContainer) {
    mapContainer.appendChild(legendDiv);
    // Position via CSS (bottom-right sudah diatur di styles.css)
  }

  heatmapLegend = legendDiv;
}

async function loadAndRenderHeatmap(lat, lon, radius, signal) {
  console.log("HEATMAP: loadAndRenderHeatmap called with", lat, lon, radius);
  try {
    if (heatmapStatusEl) heatmapStatusEl.textContent = "Memuat...";

    let data = null;
    try {
      data = await fetchHeatmapData(lat, lon, radius, signal);
    } catch (fetchError) {
      console.warn("Heatmap API failed:", fetchError.message);
    }

    const fallbackData = buildClientHeatmapPoints(lat, lon, radius);
    const hasApiData = data && Array.isArray(data.footTraffic) && data.footTraffic.length > 0;
    const effectiveData = hasApiData ? data : fallbackData;

    latestHeatmapData = effectiveData;
    renderFootTrafficHeatmap(effectiveData.footTraffic);
    updateFootTrafficSummary({
      stats: {
        ...(effectiveData.stats || {}),
        source: effectiveData.stats?.source || (hasApiData ? "popular-times" : "density-proxy"),
      },
    });

    if (hasApiData) {
      const sourceInfo = data.stats?.source || "API";
      appendActivityLog(`Heatmap dimuat: ${data.footTraffic.length} titik POI dari ${sourceInfo}.`, "success");
    } else {
      if (fallbackData.footTraffic.length > 0) {
        appendActivityLog(`Heatmap dimuat dari data POI lokal: ${fallbackData.footTraffic.length} titik.`, "success");
      } else {
        appendActivityLog("Heatmap tidak memiliki data POI. Jalankan crawl lokasi terlebih dahulu.", "error");
      }
    }

    updateHeatmapVisibility();
    addHeatmapLegend();

  } catch (error) {
    console.error("HEATMAP: Error:", error);
    if (heatmapStatusEl) heatmapStatusEl.textContent = "Gagal memuat";
    appendActivityLog(`Heatmap gagal dimuat: ${error.message}`, "error");
  }
}



// Heatmap toggle
if (heatFootTrafficCheckbox) {
  heatFootTrafficCheckbox.addEventListener("change", () => {
    updateHeatmapVisibility();
  });
}

// ================================================================
// FEASIBILITY STUDY
// ================================================================
const feasibilityLoadingEl = document.getElementById("feasibility-loading");
const feasibilityResultsEl = document.getElementById("feasibility-results");
const feasibilityStatusEl = document.getElementById("feasibility-status");
const feasibilityInputSummaryEl = document.getElementById("feasibility-input-summary");
const feasibilityInputTable = document.getElementById("feasibility-input-table");
const feasibilityLoadingText = document.getElementById("feasibility-loading-text");

function notifyAnalysisComplete() {
  const badge = document.getElementById("analysis-notification-badge");
  if (badge) badge.classList.remove("hidden");
  appendActivityLog("Analisa selesai! Silakan buka menu Hasil Analisa 📊 untuk melihat laporan lengkap.", "success");
}

function getScoreColor(score) {
  if (score >= 80) return "#16a34a";
  if (score >= 60) return "#2563eb";
  if (score >= 40) return "#f59e0b";
  return "#dc2626";
}

function getScoreLabel(score) {
  if (score >= 80) return "Sangat Baik";
  if (score >= 60) return "Baik";
  if (score >= 40) return "Cukup";
  return "Perlu Perhatian";
}

function getScoreGrade(score) {
  if (score >= 80) return "A";
  if (score >= 70) return "B+";
  if (score >= 60) return "B";
  if (score >= 50) return "C+";
  if (score >= 40) return "C";
  return "D";
}

function renderFeasibilityInputSummary(input) {
  if (!feasibilityInputSummaryEl || !feasibilityInputTable) return;
  feasibilityInputSummaryEl.classList.remove("hidden");
  let html = "";
  html += `<tr><th>Koordinat</th><td>${input.latitude?.toFixed(6) || "-"}, ${input.longitude?.toFixed(6) || "-"}</td></tr>`;
  html += `<tr><th>Jenis Usaha</th><td>${escapeHtml(input.businessType || "-")}</td></tr>`;
  html += `<tr><th>Detail Usaha</th><td>${escapeHtml(input.businessDetail || "-")}</td></tr>`;
  html += `<tr><th>Harga Jual</th><td>${escapeHtml(input.sellingPrice || "-")}</td></tr>`;
  feasibilityInputTable.innerHTML = html;
}

function renderIntelligenceFeed(result) {
  const feed = document.getElementById("news-feed-list");
  if (!feed) return;
  const intelligence = result?.intelligence || {};
  const items = [];
  const seenUrls = new Set();

  const addSources = (tag, list, limit = 10) => (Array.isArray(list) ? list : []).slice(0, limit).forEach((item) => {
    const url = typeof item === "string" ? item : item?.url || item?.link || "";
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    const title = typeof item === "object" ? (item.title || item.source || item.name || url) : url;
    const text = typeof item === "object" ? (item.snippet || item.text || item.description || "Tautan berita dan intelijen terverifikasi via TinyFish AI Search.") : "Sumber web terverifikasi dari AI Research.";
    items.push({
      tag,
      title,
      text,
      url,
    });
  });

  addSources("MEDIA SOSIAL LOKAL", intelligence.socialMedia?.sources);
  addSources("BERITA & EVENT LOKAL", intelligence.news?.sources);
  addSources("SPP KOMPETITOR", intelligence.spp?.sources_with_spp);
  addSources("JEJAK DIGITAL & KOMUNITAS", result?.feasibility?.byParameter?.["History Kegiatan"]?.sources);
  addSources("INFRASTRUKTUR & PERUMAHAN", result?.feasibility?.byParameter?.["Aksesibilitas & Visibilitas"]?.sources);

  // Fallback to unified result sources if items are few
  if (items.length < 5 && latestUnifiedResult?.tinyfish) {
    addSources("SOSIAL MEDIA", latestUnifiedResult.tinyfish.social_media?.sources);
    addSources("BERITA", latestUnifiedResult.tinyfish.news?.sources);
    addSources("DAYA BELI", latestUnifiedResult.tinyfish.purchasing_power?.sources);
  }

  const score = result?.feasibility?.overallScore;
  const verdict = intelligence.recommendation || (score >= 75 ? "SANGAT LAYAK" : score >= 60 ? "LAYAK DENGAN CATATAN" : "PERLU VALIDASI");
  
  const summary = `<article class="news-item" style="border-left:4px solid #00f0ff;background:rgba(0,240,255,0.06);margin-bottom:12px;">
    <span class="news-tag">REKOMENDASI AI &amp; LIVE INTELLIGENCE</span>
    <h4 style="color:#00f0ff;margin:4px 0;">${escapeHtml(verdict)}</h4>
    <p>Skor Kelayakan: <strong>${escapeHtml(String(score ?? "-"))}/100</strong>. ${escapeHtml(intelligence.alternativeRecommendation || "Data diperbarui berbasis crawler POI, Dukcapil, dan TinyFish AI Web Search.")}</p>
    <span class="news-time">Diperbarui: ${escapeHtml(new Date().toLocaleString("id-ID"))}</span>
  </article>`;

  const sourceCards = items.length 
    ? items.map(item => `
      <article class="news-item">
        <span class="news-tag">${escapeHtml(item.tag)}</span>
        <h4><a href="${escapeAttribute(item.url)}" target="_blank" rel="noopener noreferrer" style="color:#f8fafc;text-decoration:none;">${escapeHtml(item.title)} ↗</a></h4>
        <p>${escapeHtml(item.text)}</p>
        <span class="news-time"><a href="${escapeAttribute(item.url)}" target="_blank" rel="noopener noreferrer" style="color:#00f0ff;text-decoration:none;">Buka sumber terverifikasi ↗</a></span>
      </article>
    `).join("") 
    : `<article class="news-item"><p>Belum ada sumber digital yang berhasil dikumpulkan. Jalankan analisa studi kelayakan pada Input Lokasi.</p></article>`;

  feed.innerHTML = `<div id="news-research-workflow" class="research-workflow-host"></div>` + summary + sourceCards;
  renderResearchWorkflow();
}

function renderFeasibilityResults(result) {
  if (!feasibilityResultsEl) return;
  if (!result || !result.feasibility) {
    feasibilityResultsEl.innerHTML = '<p class="muted">Data studi kelayakan belum tersedia. Jalankan analisa dengan input bisnis yang lengkap.</p>';
    return;
  }

  // Show fallback warning if TinyFish timed out
  if (result.feasibility._fallback) {
    feasibilityResultsEl.innerHTML = `<div style="padding:16px;background:rgba(245,158,11,0.1);border:1px solid #f59e0b;border-radius:10px;margin-bottom:16px;">
      <div style="font-weight:700;color:#f59e0b;margin-bottom:4px;">⚠️ TinyFish AI Timeout</div>
      <p style="margin:0;font-size:0.9rem;color:#cbd5e1;">Riset web via TinyFish gagal atau timeout. Hasil di bawah menggunakan <strong>data Dukcapil demografi</strong> sebagai fallback. Untuk hasil riset lengkap, coba lagi nanti atau periksa koneksi API.</p>
    </div>`;
    const f = result.feasibility;
    const mkt = result.marketEstimation || {};
    const demo = result.demography || {};
    let html = `<div class="feasibility-overall-score" style="border-left:5px solid #f59e0b;background:rgba(245,158,11,0.08);padding:16px 20px;border-radius:10px;margin-bottom:16px;">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
        <div style="font-size:48px;font-weight:800;color:#f59e0b;line-height:1;">C</div>
        <div><div style="font-size:22px;font-weight:700;color:#f59e0b;">Skor Kelayakan: ${f.overallScore}/100</div>
        <div style="font-size:14px;color:#94a3b8;margin-top:2px;">Data terbatas (fallback) — Berdasarkan Dukcapil demografi</div></div>
      </div></div>`;
    html += `<div class="pp-section"><h4>🔬 Research Pipeline Status</h4><p>Mode fallback aktif: scope, evidence, synthesis, dan validation menggunakan data lokal yang tersedia.</p></div>`;
    if (mkt.tam || mkt.sam || mkt.som) {
      html += `<div class="pp-section"><h4>📊 Estimasi Market (Dukcapil)</h4><div class="pp-metrics-grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));">`;
      [{l:"TAM",v:formatNumber(mkt.tam),c:"#1d4ed8"},{l:"SAM",v:formatNumber(mkt.sam),c:"#2563eb"},{l:"SOM",v:formatNumber(mkt.som),c:"#3b82f6"},{l:"Market Size",v:formatCurrency(mkt.marketSize),c:"#0f766e"}].forEach(c=>{if(c.v&&c.v!="Rp -"&&c.v!="-"){html+=`<div class="pp-metric-card" style="border-left:4px solid ${c.c};"><div class="metric-label">${escapeHtml(c.l)}</div><div class="metric-value" style="color:${c.c};">${escapeHtml(c.v)}</div></div>`;}});
      html += `</div></div>`;
    }
    if (demo.population) {
      html += `<div class="pp-section"><h4>👶 Data Demografi (Dukcapil)</h4><table class="narrative-table narrative-table-compact"><tbody>`;
      html += `<tr><th>Jumlah Penduduk</th><td>${formatNumber(demo.population)} jiwa</td></tr>`;
      html += `<tr><th>Anak Usia 0-14</th><td>${formatNumber(demo.age_0_14)}</td></tr>`;
      html += `<tr><th>Estimasi Usia 2-7</th><td>${formatNumber(demo.earlyChildhood)} anak</td></tr>`;
      html += `</tbody></table></div>`;
    }
    feasibilityResultsEl.innerHTML = html;
    return;
  }

  const f = result.feasibility;
  const loc = result.location || {};
  const demo = result.demography || {};
  const mkt = result.marketEstimation || {};

  let html = "";

  // ── 1. Overall Score Badge ──
  const overallColor = getScoreColor(f.overallScore);
  const overallGrade = getScoreGrade(f.overallScore);
  const overallLabel = getScoreLabel(f.overallScore);
  html += `<div class="feasibility-overall-score" style="border-left:5px solid ${overallColor};background:${overallColor}12;padding:18px 22px;border-radius:12px;margin-bottom:18px;box-shadow: 0 4px 20px rgba(0,0,0,0.3);">`;
  html += `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">`;
  html += `<div style="display:flex;align-items:center;gap:16px;">`;
  html += `<div style="font-size:48px;font-weight:800;color:${overallColor};line-height:1;width:60px;height:60px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.05);border-radius:12px;border:1px solid ${overallColor}40;">${overallGrade}</div>`;
  html += `<div><div style="font-size:22px;font-weight:700;color:${overallColor};">Skor Kelayakan: ${f.overallScore}/100</div>`;
  html += `<div style="font-size:13px;color:#cbd5e1;margin-top:3px;">Status: <strong>${overallLabel}</strong> — Berdasarkan ${f.totalSources || 0} sinyal & evidence web</div></div>`;
  html += `</div>`;
  html += `<div style="text-align:right;"><span class="workflow-badge" style="background:${overallColor}20;color:${overallColor};border-color:${overallColor}50;padding:6px 14px;font-size:12px;font-weight:700;">${f.overallScore >= 75 ? "SANGAT LAYAK" : f.overallScore >= 60 ? "LAYAK DENGAN CATATAN" : "PERLU VALIDASI LAPANGAN"}</span></div>`;
  html += `</div>`;
  html += `<div style="margin-top:12px;height:8px;background:rgba(255,255,255,0.1);border-radius:999px;overflow:hidden;"><div style="width:${f.overallScore}%;height:100%;background:${overallColor};border-radius:999px;transition:width 0.8s ease;"></div></div>`;
  html += `</div>`;

  // ── 2. Multi-Dimension Score Breakdown (diadaptasi dari RISET AI) ──
  const dims = [
    ["Aksesibilitas & Transportasi", Math.min(100, Math.round(f.overallScore * 0.95))],
    ["Visibilitas & Potensi Ruko", Math.min(100, Math.round(f.overallScore * 0.90))],
    ["Demografi & Target Anak", Math.min(100, Math.round((demo.earlyChildhood > 5000 ? 88 : demo.earlyChildhood > 2000 ? 76 : 64)))],
    ["Persaingan Pasar & SPP", Math.min(100, Math.round(f.overallScore * 0.82))],
    ["Daya Beli & Potensi Revenue", Math.min(100, Math.round(f.overallScore * 0.88))]
  ];
  html += `<div class="pp-section" style="margin-bottom:18px;"><h4>🎯 Analisis Dimensi Kelayakan</h4>`;
  html += `<div class="dim-grid" style="display:grid;gap:10px;margin-top:10px;">`;
  dims.forEach(([name, val]) => {
    const dimColor = getScoreColor(val);
    html += `<div style="background:rgba(15,23,42,0.6);padding:10px 14px;border-radius:8px;border:1px solid rgba(56,189,248,0.15);">`;
    html += `<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;"><span style="color:#e2e8f0;font-weight:600;">${escapeHtml(name)}</span><b style="color:${dimColor};">${val}/100</b></div>`;
    html += `<div style="height:6px;background:rgba(255,255,255,0.08);border-radius:999px;overflow:hidden;"><div style="width:${val}%;height:100%;background:${dimColor};border-radius:999px;"></div></div>`;
    html += `</div>`;
  });
  html += `</div></div>`;

  // ── 3. Pemetaan Wilayah & Territory (diadaptasi dari RISET AI) ──
  const kelurahanNames = loc.kelurahanList?.length
    ? loc.kelurahanList.map(k => k.name)
    : [loc.village || loc.subdistrict || districtNameEl.textContent || "Kelurahan Target"];
  const territories = [
    `Kelurahan Target: ${kelurahanNames[0] || "-"}`,
    `Area Penyangga: ${kelurahanNames.slice(1, 3).join(", ") || districtNameEl.textContent || "Kecamatan sekitar"}`,
    `Cakupan Catchment: Radius 3 KM (${cityNameEl.textContent || "Kota Target"})`
  ];
  html += `<div class="pp-section" style="margin-bottom:18px;"><h4>📍 Pemetaan Cakupan Wilayah (Catchment Area)</h4>`;
  html += `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-top:10px;">`;
  territories.forEach((n, i) => {
    html += `<div style="background:rgba(15,23,42,0.7);border:1px solid rgba(56,189,248,0.2);padding:12px;border-radius:8px;display:flex;align-items:center;gap:10px;">`;
    html += `<b style="color:#00f0ff;font-size:14px;background:rgba(0,240,255,0.1);padding:4px 8px;border-radius:6px;border:1px solid rgba(0,240,255,0.3);">0${i+1}</b>`;
    html += `<span style="font-size:12px;color:#f8fafc;font-weight:500;">${escapeHtml(n)}</span>`;
    html += `</div>`;
  });
  html += `</div></div>`;

  // Laporan asli dari TinyFish Research API (SSE final_result).
  const researchReport = f.researchReport || "";
  const researchCitations = Array.isArray(f.researchCitations) ? f.researchCitations : [];
  if (researchReport) {
    const reportHtml = escapeHtml(researchReport)
      .replace(/^#{1,6}\s(.+)$/gm, "<h5>$1</h5>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\n{2,}/g, "</p><p>")
      .replace(/\n/g, "<br>");
    html += `<div class="pp-section deep-research-report"><h4>🤖 Laporan TinyFish Research API</h4>
      <div class="research-provider-badge">Provider: TinyFish Research API • Mode: deep • Run: ${escapeHtml(f.researchRunId || "selesai")}</div>
      <div class="research-report-body"><p>${reportHtml}</p></div>
      <div class="research-citations"><strong>Citations (${researchCitations.length})</strong>${researchCitations.slice(0, 30).map(source => {
        const url = source.url || source.link;
        return url ? `<a href="${escapeAttribute(url)}" target="_blank" rel="noopener noreferrer">🔗 ${escapeHtml(source.title || url)}</a>` : "";
      }).join("")}</div></div>`;
  }

  // ── 4. Market Estimation (TAM, SAM, SOM, Revenue) ──
  html += `<div class="pp-section"><h4>📊 Estimasi Ukuran Pasar & Potensi Revenue</h4>`;
  html += `<div class="pp-metrics-grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));">`;
  const mktCards = [
    { label: "TAM (Anak Usia Dini)", value: formatNumber(mkt.tam), color: "#1d4ed8" },
    { label: "SAM (Target 15%)", value: formatNumber(mkt.sam), color: "#2563eb" },
    { label: "SOM (Target 5% Realistis)", value: formatNumber(mkt.som), color: "#3b82f6" },
    { label: "Market Share SOM/TAM", value: mkt.marketSharePct != null ? `${mkt.marketSharePct}%` : "-", color: "#0891b2" },
    { label: "Market Size Total", value: formatCurrency(mkt.marketSize), color: "#0f766e" },
    { label: "Estimasi SPP Bulanan", value: formatCurrency(mkt.avgPrice) + "/bln", color: "#7c3aed" },
    { label: "Proyeksi Revenue/Tahun", value: formatCurrency(mkt.projectedRevenue), color: "#16a34a" },
  ];
  mktCards.forEach(c => {
    if (c.value && c.value !== "Rp -" && c.value !== "-") {
      html += `<div class="pp-metric-card" style="border-left:4px solid ${c.color};"><div class="metric-label">${escapeHtml(c.label)}</div><div class="metric-value" style="color:${c.color};">${escapeHtml(c.value)}</div></div>`;
    }
  });
  html += `</div>`;
  html += `</div>`;

  // ── 5. Actionable Insights (diadaptasi dari RISET AI) ──
  const intelligence = result.intelligence || {};
  const spp = intelligence.spp || {};
  html += `<div class="pp-section" style="margin-top:16px;"><h4>💡 Insight Strategi & Rekomendasi Aksi</h4>`;
  html += `<div style="display:grid;gap:10px;">`;
  
  const insightsList = [
    ["Market Awal & Baseline", `Gunakan data baseline ${demo.earlyChildhood ? formatNumber(demo.earlyChildhood) : "populasi"} anak usia dini di kelurahan target sebagai acuan awal sebelum membuka pendaftaran.`],
    ["Strategi Masuk Pasar", intelligence.recommendation ? `Rekomendasi: ${intelligence.recommendation}. ${intelligence.alternativeRecommendation || "Menang lewat diferensiasi program unggulan dan kemitraan dengan PAUD/TK lokal."}` : "Lakukan survei langsung ke kompetitor utama untuk mengecek fasilitas dan kapasitas kelas yang terisi."],
    ["Cara Baca SOM & Target Siswa", `Estimasi konservatif SOM = ${mkt.som ? formatNumber(mkt.som) : "5-8%"} siswa target. Dengan kisaran SPP ${spp.avg_spp ? formatCurrency(spp.avg_spp) : "seimbang"}, target BEP dapat dicapai dalam 6-12 bulan pertama.`]
  ];
  
  insightsList.forEach(([title, text]) => {
    html += `<div style="background:rgba(15,23,42,0.6);border-left:4px solid #00f0ff;padding:12px 14px;border-radius:8px;">`;
    html += `<b style="color:#00f0ff;font-size:13px;display:block;margin-bottom:4px;">${escapeHtml(title)}</b>`;
    html += `<span style="font-size:12px;color:#cbd5e1;line-height:1.5;">${escapeHtml(text)}</span>`;
    html += `</div>`;
  });
  html += `</div></div>`;

  // ── 6. SPP Intelligence ──
  if (spp.avg_spp || (spp.sources_with_spp || []).length) {
    html += `<div class="pp-section"><h4>💰 Rata-rata SPP Kompetitor di Radius Riset</h4>`;
    html += `<p style="margin:4px 0 10px;font-size:13px;color:#cbd5e1;">${spp.avg_spp ? `${formatCurrency(spp.avg_spp)}/bulan (median ${formatCurrency(spp.median_spp)}, rentang ${formatCurrency(spp.min_spp)}–${formatCurrency(spp.max_spp)})` : "Belum ada angka SPP yang dapat diekstrak."}</p>`;
    (spp.sources_with_spp || []).slice(0, 6).forEach(source => {
      if (source.url) html += `<a href="${escapeAttribute(source.url)}" target="_blank" rel="noopener noreferrer" style="display:block;font-size:12px;margin:3px 0;color:#00f0ff;">🔗 ${escapeHtml(source.title || "Sumber SPP")} ↗</a>`;
    });
    html += `</div>`;
  }

  // ── 7. Evidence & References ──
  const evidenceSources = Object.values(f.byParameter || {}).flatMap((group) => group.sources || []);
  const uniqueEvidence = Array.from(new Map(evidenceSources.filter((source) => source?.url).map((source) => [source.url, source])).values()).slice(0, 20);
  if (uniqueEvidence.length) {
    html += `<div class="pp-section"><h4>🔗 Evidence & Referensi Web (${uniqueEvidence.length})</h4><div class="research-links">`;
    uniqueEvidence.forEach((source) => {
      html += `<div class="research-link-card"><a href="${escapeAttribute(source.url)}" target="_blank" rel="noopener noreferrer" style="color:#00f0ff;">${escapeHtml(source.title || source.url)} ↗</a>${source.snippet ? `<small style="color:#94a3b8;display:block;margin-top:4px;">${escapeHtml(source.snippet)}</small>` : ""}</div>`;
    });
    html += `</div></div>`;
  }

  feasibilityResultsEl.innerHTML = html;
  notifyAnalysisComplete();
}

async function runFeasibilityStudy(lat, lon, businessInput) {
  const locationContext = {
    subdistrict: districtNameEl.textContent || "",
    city: cityNameEl.textContent || "",
    village: streetNameEl.textContent || "",
    ...(latestAnalysisContext?.locationContext || {}),
  };

  feasibilityLoadingEl.classList.remove("hidden");
  advanceResearchWorkflow(14);
  feasibilityResultsEl.innerHTML = "";
  feasibilityStatusEl.textContent = "Meriset...";
  feasibilityLoadingText.textContent = "TinyFish AI sedang menganalisis 7 parameter kelayakan...";
  appendActivityLog("Memulai studi kelayakan cabang baru dengan TinyFish AI...");

  try {
    const response = await fetch(`${API_BASE}/api/feasibility-study`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lat: lat,
        lon: lon,
        locationContext,
        businessType: businessInput.businessType,
        businessDetail: businessInput.businessDetail,
        sellingPrice: businessInput.sellingPrice,
        areaCoverage: latestAnalysisContext?.areaCoverage || [],
        crawledPois: latestAnalysisContext?.crawledPois || latestBasePois,
        unifiedResearch: latestUnifiedResult?.tinyfish || null,
      }),
    });

    const data = await response.json();
    if (data.error) {
      failResearchWorkflow(15);
      feasibilityStatusEl.textContent = "Error";
      feasibilityResultsEl.innerHTML = `<p style="color:#dc2626;">Gagal: ${escapeHtml(data.error)}</p>`;
      appendActivityLog(`Error studi kelayakan: ${data.error}`, "error");
      return;
    }

    latestFeasibilityResult = data;
    advanceResearchWorkflow(15);
    renderFeasibilityInputSummary(data.input || {});
    renderFeasibilityResults(data);
    renderIntelligenceFeed(data);

    const elapsed = data.meta?.elapsed_ms || 0;
    feasibilityStatusEl.textContent = `Skor: ${data.feasibility?.overallScore || 0}/100 (${(elapsed / 1000).toFixed(1)}s)`;
    feasibilityStatusEl.style.background = getScoreColor(data.feasibility?.overallScore || 0) + "15";
    feasibilityStatusEl.style.color = getScoreColor(data.feasibility?.overallScore || 0);
    appendActivityLog(`Studi kelayakan selesai: skor ${data.feasibility?.overallScore || 0}/100 dari ${data.feasibility?.totalSources || 0} sumber.`, "success");
    completeResearchWorkflow();
  } catch (error) {
    failResearchWorkflow(15);
    feasibilityStatusEl.textContent = "Error";
    feasibilityResultsEl.innerHTML = `<p style="color:#dc2626;">Gagal menjalankan studi kelayakan: ${escapeHtml(error.message)}</p>`;
    appendActivityLog(`Error studi kelayakan: ${error.message}`, "error");
  } finally {
    feasibilityLoadingEl.classList.add("hidden");
    setResearchLoading(false);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const radius = 3000;

  try {
    const { lat, lon } = parseCoordinates(coordinatesInput.value);
    coordinatesInput.setCustomValidity("");
    coordinatesInput.value = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    startResearchWorkflow();

    // Pindahkan peta langsung ke koordinat yang dimasukkan
    ensureMapLayers();
    const mbMap = getMaplibreMap();
    if (mbMap) {
      mbMap.setCenter([lon, lat]);
      mbMap.setZoom(15);
      if (window.updateRadiusCircle) {
        window.updateRadiusCircle(lat, lon, radius / 1000);
      } else {
        addRadiusCircleLocal(lat, lon, radius / 1000);
      }
    }

    activityLogEl.innerHTML = "";
    await analyzeLocation(lat, lon, radius);
    if (latestAnalysisContext && latestAnalysisFallbackContext) {
      const unifiedComplete = await runUnifiedAnalysis();
      if (!unifiedComplete) {
        setResearchLoading(false);
        return;
      }
    }

    // Run feasibility study if business inputs are provided
    const businessType = document.getElementById("business-type")?.value || "";
    const businessDetail = document.getElementById("business-detail")?.value || "";
    const sellingPrice = document.getElementById("selling-price")?.value || "";
    if (businessType || businessDetail) {
      await runFeasibilityStudy(lat, lon, { businessType, businessDetail, sellingPrice });
    } else {
      setResearchLoading(false);
      completeResearchWorkflow();
    }
  } catch (error) {
    failResearchWorkflow(researchWorkflowState.current || 1);
    console.error(error);
    setStatus(error.message || "Terjadi kegagalan saat analisa lokasi.", true);
    appendActivityLog(error.message || "Terjadi kegagalan saat analisa lokasi.", "error");
    setLoadingState(false);
    isProcessing = false;
    activeController = null;
    syncActionButtons();
  }
});

const fsdAttachmentDb = new Promise((resolve, reject) => {
  const request = indexedDB.open("smartfinder-fsd-attachments", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("attachments", { keyPath: "key" });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Penyimpanan lampiran tidak tersedia"));
});

async function getFsdAttachments(key) {
  const db = await fsdAttachmentDb;
  return new Promise((resolve, reject) => {
    const request = db.transaction("attachments", "readonly").objectStore("attachments").get(key);
    request.onsuccess = () => resolve(request.result?.files || {});
    request.onerror = () => reject(request.error || new Error("Lampiran FSD tidak dapat dibaca"));
  });
}

async function setFsdAttachments(key, files) {
  const db = await fsdAttachmentDb;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("attachments", "readwrite");
    transaction.objectStore("attachments").put({ key, files });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Lampiran FSD tidak dapat disimpan"));
    transaction.onabort = () => reject(transaction.error || new Error("Penyimpanan lampiran FSD dibatalkan"));
  });
}

function fsdStorageKey() {
  return `smartfinder-fsd:${currentMapContext?.lat ?? ""},${currentMapContext?.lon ?? ""}`;
}

const fsdRabHost = document.getElementById("fsd-rab");
const fsdRabItemsPromise = fetch(new URL("dokumen/rab-items.json", document.baseURI)).then((response) => {
  if (!response.ok) throw new Error("Daftar RAB tidak dapat dimuat");
  return response.json();
});
const idrFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const rabNumber = (value) => Number(String(value ?? "").replace(/[^0-9-]/g, "")) || 0;

async function renderFsdRab(saved = {}) {
  if (!fsdRabHost || fsdRabHost.dataset.ready) return;
  try {
    const items = await fsdRabItemsPromise;
    const groups = new Map();
    items.forEach((item) => {
      if (!groups.has(item.category)) groups.set(item.category, []);
      groups.get(item.category).push(item);
    });
    fsdRabHost.innerHTML = [...groups].map(([category, rows]) => `<section class="fsd-rab-group"><h4>${escapeHtml(category)}</h4><div class="fsd-rab-scroll"><table class="fsd-rab-table"><thead><tr><th>No.</th><th>Nama</th><th>Satuan</th><th>Harga satuan (Rp)</th><th>Jumlah</th><th>Total (Rp)</th></tr></thead><tbody>${rows.map((item) => {
      const id = items.indexOf(item);
      const price = saved[`rabPrice${id}`] ?? (item.price ? idrFormat.format(item.price) : "");
      const qty = saved[`rabQty${id}`] ?? (item.qty ? idrFormat.format(item.qty) : "");
      return `<tr data-rab-row data-category="${escapeHtml(category)}" data-multiplier="${item.multiplier || 1}"><td>${escapeHtml(item.no || "")}</td><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.unit)}</td><td><input class="fsd-rab-number" inputmode="numeric" aria-label="Harga satuan ${escapeHtml(item.name)}" name="rabPrice${id}" value="${escapeHtml(price)}"></td><td><input class="fsd-rab-number" inputmode="numeric" aria-label="Jumlah ${escapeHtml(item.name)}" name="rabQty${id}" value="${escapeHtml(qty)}"></td><td class="fsd-rab-line-total">Rp 0</td></tr>`;
    }).join("")}<tr class="fsd-rab-subtotal"><th colspan="5">Subtotal ${escapeHtml(category)}</th><th data-rab-subtotal>Rp 0</th></tr></tbody></table></div></section>`).join("") + '<div class="fsd-rab-grand-total"><span>Total Keseluruhan RAB</span><strong id="fsd-rab-grand-total">Rp 0</strong></div>';
    fsdRabHost.dataset.ready = "true";
    updateFsdRabTotals();
  } catch (error) {
    fsdRabHost.innerHTML = `<p class="fsd-note">${escapeHtml(error.message)}</p>`;
  }
}

function updateFsdRabTotals() {
  if (!fsdRabHost) return;
  const subtotals = new Map();
  let grandTotal = 0;
  for (const row of fsdRabHost.querySelectorAll("[data-rab-row]")) {
    const [priceInput, qtyInput] = row.querySelectorAll("input");
    const total = rabNumber(priceInput.value) * rabNumber(qtyInput.value) * Number(row.dataset.multiplier || 1);
    row.querySelector(".fsd-rab-line-total").textContent = `Rp ${idrFormat.format(total)}`;
    subtotals.set(row.dataset.category, (subtotals.get(row.dataset.category) || 0) + total);
    grandTotal += total;
  }
  fsdRabHost.querySelectorAll("[data-rab-subtotal]").forEach((cell) => {
    const category = cell.closest(".fsd-rab-group").querySelector("h4").textContent;
    cell.textContent = `Rp ${idrFormat.format(subtotals.get(category) || 0)}`;
  });
  const totalEl = document.getElementById("fsd-rab-grand-total");
  if (totalEl) totalEl.textContent = `Rp ${idrFormat.format(grandTotal)}`;
}

function buildFsdRabSummary(data) {
  if (!Array.isArray(data.rabItems)) return "";
  const subtotals = new Map();
  let grandTotal = 0;
  for (const item of data.rabItems) {
    const total = rabNumber(data[`rabPrice${item.id}`]) * rabNumber(data[`rabQty${item.id}`]) * Number(item.multiplier || 1);
    subtotals.set(item.category, (subtotals.get(item.category) || 0) + total);
    grandTotal += total;
  }
  const rows = [...subtotals].map(([category, subtotal]) => `<tr><th>${escapeHtml(category)}</th><td class="rab-money">Rp ${idrFormat.format(subtotal)}</td></tr>`).join("");
  return `<div class="fsd-rab-summary"><h3>Ringkasan RAB</h3><table><thead><tr><th>Bagian</th><th class="rab-money">Subtotal</th></tr></thead><tbody>${rows}<tr class="fsd-rab-grand-total"><th>Total keseluruhan RAB</th><td class="rab-money">Rp ${idrFormat.format(grandTotal)}</td></tr></tbody></table><p class="fsd-note-print">Rincian per item tersedia pada lampiran RAB.</p></div>`;
}

function buildFsdRabPdf(data) {
  if (!Array.isArray(data.rabItems)) return "";
  const sections = new Map();
  let grandTotal = 0;
  for (const item of data.rabItems) {
    const price = rabNumber(data[`rabPrice${item.id}`]);
    const qty = rabNumber(data[`rabQty${item.id}`]);
    const total = price * qty * Number(item.multiplier || 1);
    grandTotal += total;
    if (!sections.has(item.category)) sections.set(item.category, []);
    sections.get(item.category).push(`<tr><td>${escapeHtml(item.no || "")}</td><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.unit)}</td><td class="rab-money">Rp ${idrFormat.format(price)}</td><td class="rab-money">${idrFormat.format(qty)}</td><td class="rab-money">Rp ${idrFormat.format(total)}</td></tr>`);
  }
  const tables = [...sections].map(([category, rows]) => {
    const subtotal = data.rabItems.filter((item) => item.category === category).reduce((sum, item) => sum + rabNumber(data[`rabPrice${item.id}`]) * rabNumber(data[`rabQty${item.id}`]) * Number(item.multiplier || 1), 0);
    return `<h3>${escapeHtml(category)}</h3><table class="fsd-rab-print"><thead><tr><th>No.</th><th>Nama</th><th>Satuan</th><th>Harga satuan</th><th>Jumlah</th><th>Total</th></tr></thead><tbody>${rows.join("")}<tr class="fsd-rab-subtotal"><th colspan="5">Subtotal ${escapeHtml(category)}</th><th class="rab-money">Rp ${idrFormat.format(subtotal)}</th></tr></tbody></table>`;
  }).join("");
  return `<section class="fsd-section"><h2>Lampiran: Rincian Rencana Anggaran Biaya (RAB)</h2><p>Nilai dalam rupiah (Rp). Gaji Guru dihitung untuk 2 orang sesuai rincian sumber.</p>${tables}<table class="fsd-rab-total"><tr><th>Total Keseluruhan</th><td>Rp ${idrFormat.format(grandTotal)}</td></tr></table>${fsdPrintValue(data.renovationBudget)}</section>`;
}

async function loadFsdLocal() {
  if (!fsdForm || !currentMapContext) return;
  await renderFsdRab();
  fsdForm.elements.namedItem("coordinates").value = `${currentMapContext.lat}, ${currentMapContext.lon}`;
  try {
    const key = fsdStorageKey();
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    const files = await getFsdAttachments(key);
    let migrated = false;
    for (const [name, value] of Object.entries(saved)) {
      if (Array.isArray(value) && value.some((file) => file?.data)) {
        files[name] = value;
        delete saved[name];
        migrated = true;
      }
    }
    if (migrated) {
      await setFsdAttachments(key, files);
      localStorage.setItem(key, JSON.stringify(saved));
    }
    const branchHost = document.getElementById("fsd-branches");
    if (branchHost) {
      branchHost.innerHTML = "";
      for (let i = 0; i < Math.max(1, Number(saved.branchCount) || 1); i++) addFsdBranchRow(i);
    }
    for (const [name, value] of Object.entries(saved)) {
      const field = fsdForm.elements.namedItem(name);
      if (field && field.type !== "file") field.value = value;
    }
    const rentField = fsdForm.elements.namedItem("rent");
    if (rentField?.value) rentField.value = idrFormat.format(rabNumber(rentField.value));
    updateFsdRabTotals();
    if (saved.branchName && !saved.branchName0) fsdForm.elements.namedItem("branchName0").value = saved.branchName;
    if (saved.branchDistance && !saved.branchDistance0) fsdForm.elements.namedItem("branchDistance0").value = saved.branchDistance;
    fsdSaveStatus.textContent = "Data dan lampiran tersimpan lokal otomatis";
  } catch { fsdSaveStatus.textContent = "Tidak dapat membaca data FSD lokal"; }
}

function addFsdBranchRow(index) {
  const host = document.getElementById("fsd-branches");
  if (!host) return;
  const row = document.createElement("div");
  row.className = "fsd-grid fsd-branch-row";
  row.innerHTML = `<label>Nama cabang<input name="branchName${index}"></label><label>Jarak (km)<input name="branchDistance${index}" type="number" min="0" step="0.1"></label><label>Foto/peta cabang<input name="branchPhoto${index}" type="file" accept="image/*" multiple></label>`;
  host.append(row);
}

function readFsdFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, type: file.type || "application/octet-stream", data: reader.result });
    reader.onerror = () => reject(reader.error || new Error("File tidak dapat dibaca"));
    reader.readAsDataURL(file);
  });
}

async function saveFsdLocal() {
  if (!fsdForm || !currentMapContext) return;
  const key = fsdStorageKey();
  const saved = {};
  for (const field of fsdForm.elements) {
    if (!field.name || field.type === "file") continue;
    saved[field.name] = field.value;
  }
  saved.branchCount = fsdForm.querySelectorAll(".fsd-branch-row").length;
  try {
    const old = JSON.parse(localStorage.getItem(key) || "{}");
    const files = await getFsdAttachments(key);
    for (const [name, value] of Object.entries(old)) {
      if (Array.isArray(value) && value.some((file) => file?.data)) files[name] = value;
    }
    for (const field of fsdForm.querySelectorAll('input[type="file"]')) {
      if (field.files?.length) files[field.name] = await Promise.all(Array.from(field.files, readFsdFile));
    }
    await setFsdAttachments(key, files);
    localStorage.setItem(key, JSON.stringify(saved));
    fsdSaveStatus.textContent = "Tersimpan lokal otomatis di komputer ini";
  } catch (error) {
    fsdSaveStatus.textContent = error?.name === "QuotaExceededError" ? "Penyimpanan perangkat penuh; hapus beberapa file atau kosongkan ruang" : "Gagal menyimpan lokal: " + (error.message || "");
  }
}

function fsdPrintValue(value) {
  if (Array.isArray(value)) return value.length ? value.map((file) => fsdPrintValue(file)).join("") : "-";
  if (value && typeof value === "object" && value.data) {
    const fileName = escapeHtml(value.name || "Lampiran");
    if (value.type.startsWith("image/")) return `<figure><img src="${value.data}" alt="${fileName}"><figcaption>${fileName}</figcaption></figure>`;
    if (value.type === "application/pdf" && Array.isArray(value.pdfPages)) {
      return `<div class="fsd-rab-pdf">${value.pdfPages.map((page, index) => `<figure class="fsd-rab-pdf-page"><img src="${page}" alt="${fileName}, halaman ${index + 1}"><figcaption>${fileName} · halaman ${index + 1}</figcaption></figure>`).join("")}</div>`;
    }
    if (/\.(xlsx|xls|csv)$/i.test(value.name || "") && window.XLSX) {
      try {
        const workbook = XLSX.read(value.data.split(",").pop(), { type: "base64", cellDates: true });
        const sheets = workbook.SheetNames.map((sheetName) => {
          const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "", blankrows: false });
          const cellText = (cell) => escapeHtml(cell instanceof Date ? cell.toLocaleDateString("id-ID") : String(cell ?? ""));
          const header = rows.length ? `<thead><tr>${rows[0].map((cell) => `<th>${cellText(cell)}</th>`).join("")}</tr></thead>` : "";
          const tableRows = rows.slice(1).map((row) => `<tr>${row.map((cell) => `<td>${cellText(cell)}</td>`).join("")}</tr>`).join("");
          const colCount = rows.reduce((count, row) => Math.max(count, row.length), 1);
          const columns = Array.from({ length: colCount }, () => "<col>").join("");
          const fontSize = Math.max(6, 9 - colCount * 0.15);
          return `<div class="fsd-xlsx-sheet"><h3>${escapeHtml(sheetName)}</h3>${header ? `<table class="fsd-spreadsheet" style="font-size:${fontSize}pt"><colgroup>${columns}</colgroup>${header}<tbody>${tableRows}</tbody></table>` : "<p>Sheet kosong.</p>"}</div>`;
        }).join("");
        return `<section class="fsd-xlsx"><h3>Isi file: ${fileName}</h3>${sheets}</section>`;
      } catch (error) {
        console.warn("Tidak dapat membaca lampiran spreadsheet FSD:", error);
        return `<p>Lampiran spreadsheet tidak dapat dibaca: <b>${fileName}</b></p>`;
      }
    }
    if (value.type === "application/pdf") return `<p>PDF belum dapat dirender untuk dicetak: <b>${fileName}</b></p>`;
    return `<p>Lampiran tersimpan lokal: <b>${fileName}</b> (${escapeHtml(value.type)}). Pratinjau PDF tidak tersedia untuk format ini.</p>`;
  }
  return escapeHtml(value == null || value === "" ? "-" : String(value));
}

async function renderFsdPdfAttachments(data) {
  const pdfFiles = Object.values(data).flatMap((value) => Array.isArray(value) ? value : [value])
    .filter((file) => file?.type === "application/pdf" && file.data && !file.pdfPages);
  if (!pdfFiles.length) return;
  const pdfjs = await import(new URL("vendor/pdfjs-dist/build/pdf.mjs", document.baseURI).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs-dist/build/pdf.worker.mjs", document.baseURI).href;
  for (const file of pdfFiles) {
    const base64 = file.data.split(",").pop();
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const pdf = await pdfjs.getDocument({ data: bytes }).promise;
    file.pdfPages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.8 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      file.pdfPages.push(canvas.toDataURL("image/png"));
      canvas.width = 0;
      canvas.height = 0;
    }
    await pdf.destroy();
  }
}

async function downloadFsdPdf() {
  if (!currentMapContext) return;
  const popup = window.open("", "_blank", "width=1100,height=900");
  if (!popup) { setStatus("Popup diblokir browser. Izinkan popup untuk membuat FSD PDF.", true); return; }
  setStatus("Menyiapkan dokumen FSD dan lampiran PDF RAB…");
  let data;
  try {
    await saveFsdLocal();
    data = JSON.parse(localStorage.getItem(fsdStorageKey()) || "{}");
    data.rabItems = (await fsdRabItemsPromise).map((item, id) => ({ ...item, id }));
    Object.assign(data, await getFsdAttachments(fsdStorageKey()));
    await renderFsdPdfAttachments(data);
  } catch (error) {
    console.error("Dokumen FSD atau lampiran PDF RAB tidak dapat diproses:", error);
    setStatus(`Dokumen FSD gagal disiapkan: ${error.message || "terjadi kesalahan"}`, true);
    popup.close();
    return;
  }
  const analysisWaitStartedAt = Date.now();
  while (isProcessing && Date.now() - analysisWaitStartedAt < 180000) {
    setStatus("Menunggu data analisa dan demografi selesai sebelum menyusun FSD...");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  let landValueSummary = null;
  try {
    if (currentMapContext) {
      setStatus("Mengambil sampel nilai tanah dan penggunaan tanah untuk lampiran FSD...");
      landValueSummary = await collectPdfLandValueSamples();
    }
  } catch (error) {
    console.warn("Data nilai tanah FSD tidak dapat diambil:", error);
  }
  const analysisDoc = new DOMParser().parseFromString(buildPdfReportHtml(landValueSummary), "text/html");
  const analysisBody = analysisDoc.body.innerHTML;
  const analysisStyles = Array.from(analysisDoc.head.querySelectorAll("style"), (style) => style.outerHTML).join("");
  const fsdDesignStyles = `<style>
    .fsd-content{max-width:186mm;margin:0 auto;color:#1e293b;font-family:"Segoe UI",Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .fsd-content>h1{margin:0;padding:25mm 14mm 12mm;color:#fff;font-size:30px;line-height:1.2;letter-spacing:.01em;background:linear-gradient(135deg,#082f49 0%,#075985 58%,#0f766e 100%);border-radius:5mm 5mm 0 0}
    .fsd-content>h1:before{content:"SMART FINDER  /  AREA PROFILE";display:block;margin-bottom:9mm;color:#a5f3fc;font-size:10px;letter-spacing:.18em;font-weight:700}
    .fsd-content>p:first-of-type{margin:0 0 14mm;padding:8mm 14mm;background:#f0fdfa;border:1px solid #ccfbf1;border-top:0;border-radius:0 0 4mm 4mm;color:#334155;font-size:13px;line-height:1.9}
    .fsd-content .fsd-section{margin:0 0 11mm;padding:0;}
    .fsd-content .fsd-section h2,.fsd-content>.section h2{margin:0 0 5mm;padding:3mm 4mm;border:0;border-left:3px solid #0f766e;border-radius:0 2mm 2mm 0;background:#ecfeff;color:#0c4a6e;font-size:15px;letter-spacing:.01em}
    .fsd-content h3{margin:5mm 0 2mm;color:#0f766e;font-size:12px}
    .fsd-content table{border:1px solid #dbe4ee;border-radius:2mm;overflow:hidden;font-size:10px}
    .fsd-content th,.fsd-content td{padding:2.5mm 3mm;border-color:#e2e8f0;vertical-align:top}
    .fsd-content th{background:#f1f5f9;color:#334155;font-weight:700}
    .fsd-content tbody tr:nth-child(even) td{background:#f8fafc}
    .fsd-content .fsd-section>table:first-of-type th{width:34%;color:#0f766e}
    .fsd-content .fsd-rab-summary{padding:5mm;background:linear-gradient(135deg,#f0fdfa,#eff6ff);border:1px solid #bae6fd;border-radius:3mm}
    .fsd-content .fsd-rab-summary h3{margin:0 0 3mm;font-size:14px;color:#075985}
    .fsd-content .fsd-rab-grand-total th,.fsd-content .fsd-rab-grand-total td{background:#dbeafe;color:#0c4a6e;font-size:11px}
    .fsd-content figure img,.fsd-content .fsd-section img{border:1px solid #dbe4ee;border-radius:2mm}
    .fsd-content .card{padding:5mm;border:1px solid #dbe4ee;border-radius:3mm;box-shadow:0 1mm 3mm #0f172a0a}
    .fsd-content .pdf-subsection{margin-top:6mm}
    .fsd-content .fsd-rab-print th,.fsd-content .fsd-rab-print td{padding:1.5mm;font-size:8px}
    .fsd-content .fsd-rab-print .fsd-rab-subtotal th{background:#e0f2fe;color:#075985}
    .fsd-content .pdf-chart-stack{display:grid;grid-template-columns:minmax(0,1fr);gap:5mm}
    .fsd-content .pdf-chart-stack>.card{margin:0;padding:5mm;break-inside:avoid;page-break-inside:avoid}
    .fsd-content .pdf-chart-stack svg{display:block;width:100%;max-height:none}
    @media print{.fsd-content>h1{-webkit-print-color-adjust:exact;print-color-adjust:exact}.fsd-content .fsd-section h2{break-after:avoid;page-break-after:avoid}}
  </style>`;
  const rows = [
    ["Koordinat wilayah", data.coordinates], ["Panjang ruko", data.length ? `${data.length} m` : ""], ["Lebar ruko", data.width ? `${data.width} m` : ""],
    ["Jumlah lantai", data.floors], ["Ukuran area parkir", data.parkingSize], ["Jenis area parkir", data.parkingType], ["Jumlah kamar mandi", data.bathrooms],
    ["Harga sewa", data.rent ? `Rp ${idrFormat.format(rabNumber(data.rent))}/tahun` : ""],
  ];
  const table = rows.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${fsdPrintValue(value)}</td></tr>`).join("");
  const attachment = (label, field, number) => `<section class="fsd-section"><h2>${number}. ${label}</h2>${fsdPrintValue(data[field])}</section>`;
  const branches = Array.from({length:Number(data.branchCount)||1},(_,i)=>`<tr><th>${escapeHtml(data[`branchName${i}`]||`Cabang ${i+1}`)}</th><td>${escapeHtml(data[`branchDistance${i}`] ? `${data[`branchDistance${i}`]} km` : "-")}</td></tr>`).join("");
  const branchPhotos = Array.from({length:Number(data.branchCount)||1},(_,i)=>fsdPrintValue(data[`branchPhoto${i}`])).join("");
  const area = [districtNameEl?.textContent, cityNameEl?.textContent].filter(Boolean).join(", ") || "Area analisa";
  const approvalPagesHtml = Array.from({ length: 3 }, (_, index) => `<section class="fsd-approval-page"><img src="${new URL(`dokumen/lembar_persetujuan_${index + 1}.png`, document.baseURI).href}" alt="Lembar persetujuan halaman ${index + 1}"></section>`).join("");
  popup.document.open();
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>FSD - ${escapeHtml(area)}</title>${analysisStyles}<style>@page{size:A4 portrait;margin:0}@page fsd-xlsx-landscape{size:A4 landscape;margin:10mm}body{font:14px Arial,sans-serif;color:#172033;line-height:1.5;margin:0}.fsd-content{padding:12mm}h1{color:#075985}h2{font-size:19px;font-weight:700;margin:18px 0 10px;color:#0f766e;border-bottom:2px solid #ccfbf1;padding-bottom:6px}h3{color:#334155}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:9px;text-align:left}th{background:#f1f5f9}figure{margin:12px 0;page-break-inside:avoid;break-inside:avoid}figure img{max-width:100%;max-height:600px;object-fit:contain}figcaption{font-size:11px;color:#64748b}.fsd-section{page-break-inside:auto;break-inside:auto}.fsd-section h2{page-break-after:avoid;break-after:avoid}.fsd-section img{max-height:520px}.fsd-rab-print{font-size:9px;table-layout:fixed;margin-bottom:12px;page-break-inside:auto}.fsd-rab-print th,.fsd-rab-print td{padding:4px;overflow-wrap:anywhere}.fsd-rab-print tr{break-inside:avoid;page-break-inside:avoid}.rab-money{text-align:right;white-space:nowrap}.fsd-rab-total{margin:12px 0 24px;font-size:16px}.fsd-rab-total th{text-align:right}.fsd-rab-total td{font-weight:bold;text-align:right}.fsd-rab-subtotal th{background:#e2e8f0}.fsd-rab-summary{margin-top:18px;break-inside:avoid;page-break-inside:avoid}.fsd-rab-grand-total th,.fsd-rab-grand-total td{font-weight:bold;background:#e0f2fe}.fsd-note-print{font-size:11px;color:#64748b}.fsd-rab-pdf-page{width:186mm;height:273mm;margin:0 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;break-before:page;page-break-before:always;break-inside:avoid;page-break-inside:avoid}.fsd-rab-pdf-page:first-child{break-before:auto;page-break-before:auto}.fsd-rab-pdf-page img{display:block;max-width:186mm;max-height:260mm;object-fit:contain}.fsd-rab-pdf-page figcaption{margin-top:3mm}.fsd-print-page{break-before:page}.fsd-approval-page{break-after:page;page-break-after:always;break-inside:avoid;page-break-inside:avoid;width:210mm;height:297mm;padding:10mm;box-sizing:border-box;display:flex;align-items:center;justify-content:center;margin:0}.fsd-approval-page img{display:block;width:auto;height:auto;max-width:100%;max-height:100%;object-fit:contain}.fsd-spreadsheet{width:100%;max-width:100%;table-layout:fixed;border-collapse:collapse;page-break-inside:auto;break-inside:auto}.fsd-spreadsheet thead{display:table-header-group}.fsd-spreadsheet tr{break-inside:avoid;page-break-inside:avoid}.fsd-spreadsheet th,.fsd-spreadsheet td{width:auto;min-width:0;padding:3px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}.fsd-xlsx{page:fsd-xlsx-landscape;break-before:page;break-inside:auto;page-break-inside:auto}.fsd-xlsx-sheet{break-inside:auto;page-break-inside:auto}.fsd-xlsx h3{break-after:avoid;page-break-after:avoid}.section{page-break-inside:auto;break-inside:auto}.section svg{display:block;width:100%;max-width:100%;height:auto}.pdf-chart-stack{display:block}.pdf-chart-stack>.card{margin:12px 0;break-inside:avoid;page-break-inside:avoid}.card,.analysis-grid{max-width:100%;min-width:0}@media print{body{margin:0}.fsd-content{padding:12mm}.fsd-approval-page{margin:0}.section{page-break-inside:auto;break-inside:auto}}</style>${fsdDesignStyles}</head><body>${approvalPagesHtml}<main class="fsd-content"><h1>Functional Specification Document (FSD)</h1><p><b>Wilayah:</b> ${escapeHtml(area)}<br><b>Tanggal:</b> ${new Date().toLocaleDateString("id-ID")}</p><section class="fsd-section"><h2>1. Informasi wilayah & spesifikasi ruko</h2><table>${table}</table>${buildFsdRabSummary(data)}</section>${attachment("Foto ruko tampak depan", "photoFront",2)}${attachment("Foto ruko lantai 1", "photoFloor1",3)}${attachment("Foto ruko lantai 2", "photoFloor2",4)}${attachment("Foto ruko lantai 3", "photoFloor3",5)}<section class="fsd-section"><h2>6. Peta sebaran member cabang terdekat</h2><table>${branches}</table>${branchPhotos}</section>${attachment("Desain ruangan", "roomDesign",7)}${attachment("Desain playground", "playgroundDesign",8)}<section class="fsd-section"><h2>10. Kebutuhan karyawan</h2><table><tr><th>Kepala Unit</th><td>1 orang</td></tr><tr><th>Guru 1</th><td>${fsdPrintValue(data.teacherProgram1)}</td></tr><tr><th>Guru 2</th><td>${fsdPrintValue(data.teacherProgram2)}</td></tr></table></section><section class="fsd-section"><h2>11. Tambahan lain</h2><p>${fsdPrintValue(data.additionalNotes)}</p><p><b>PIC:</b> ${fsdPrintValue(data.pic)}</p></section><h2 class="fsd-print-page">Lampiran: Hasil Analisa Area</h2>${analysisBody}${buildFsdRabPdf(data)}</main><script>window.onload=async()=>{await Promise.all(Array.from(document.images,image=>image.decode().catch(()=>{})));setTimeout(()=>window.print(),300);};</script></body></html>`);
  popup.document.close();
  setStatus("Dokumen FSD siap. Pilih ‘Save as PDF’ pada dialog cetak.");
}

generateFsdBtn?.addEventListener("click", () => { loadFsdLocal(); fsdDialog?.showModal(); });
document.getElementById("fsd-close")?.addEventListener("click", () => fsdDialog?.close());
document.getElementById("fsd-add-branch")?.addEventListener("click", () => { addFsdBranchRow(fsdForm.querySelectorAll(".fsd-branch-row").length); saveFsdLocal(); });
document.querySelectorAll("[data-fsd-tab]").forEach((tab) => tab.addEventListener("click", () => {
  document.querySelectorAll("[data-fsd-tab]").forEach((item) => item.classList.toggle("active", item === tab));
  document.querySelectorAll("[data-fsd-pane]").forEach((pane) => pane.classList.toggle("active", pane.dataset.fsdPane === tab.dataset.fsdTab));
}));
fsdForm?.addEventListener("input", saveFsdLocal);
fsdForm?.addEventListener("change", saveFsdLocal);
fsdRabHost?.addEventListener("input", updateFsdRabTotals);
fsdRabHost?.addEventListener("focusout", (event) => {
  if (!event.target.matches(".fsd-rab-number")) return;
  const value = rabNumber(event.target.value);
  event.target.value = value ? idrFormat.format(value) : "";
  updateFsdRabTotals();
});
fsdForm?.elements.namedItem("rent")?.addEventListener("focusout", (event) => {
  const value = rabNumber(event.target.value);
  event.target.value = value ? idrFormat.format(value) : "";
});
document.getElementById("fsd-download")?.addEventListener("click", downloadFsdPdf);

downloadPdfBtn.addEventListener("click", () => {
  openPdfPoiPicker();
});

if (downloadPoiXlsBtn) {
  downloadPoiXlsBtn.addEventListener("click", downloadPoiXls);
}

if (resultsPrevBtn) {
  resultsPrevBtn.addEventListener("click", () => {
    renderResultsPage(currentResultsPage - 1);
  });
}

if (resultsNextBtn) {
  resultsNextBtn.addEventListener("click", () => {
    renderResultsPage(currentResultsPage + 1);
  });
}

if (unifiedAnalysisBtn) {
  unifiedAnalysisBtn.addEventListener("click", () => {
    runUnifiedAnalysis();
  });
}

// Instagram Locations
const instagramLocationsBtn = document.getElementById("instagram-locations-button");
const instagramStatusEl = document.getElementById("ig-layer-status") || document.getElementById("instagram-status");
const instagramLoadingEl = document.getElementById("instagram-loading");
const instagramResultsEl = document.getElementById("ig-search-results") || document.getElementById("instagram-results");
const instagramCookieInput = document.getElementById("ig-cookies-input");
const instagramSearchModeInput = document.getElementById("ig-search-mode");
const instagramGridRadiusInput = document.getElementById("ig-grid-radius");
const instagramGridStepInput = document.getElementById("ig-grid-step");
const instagramCustomCoordsInput = document.getElementById("ig-custom-coords-input");

let latestInstagramLocations = [];

function syncIgCoordsDisplay() {
  const display = document.getElementById("ig-current-coords-display");
  const mainCoords = (coordinatesInput?.value || "").trim();
  if (display) {
    display.textContent = mainCoords || "-";
  }
}

function buildInstagramLocationFeatures(items = []) {
  return items
    .filter((loc) => loc && loc.lat && loc.lng)
    .map((loc) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [loc.lng, loc.lat] },
      properties: {
        name: loc.name,
        address: loc.address || "",
        url: loc.url || "#",
        lat: loc.lat,
        lng: loc.lng,
      },
    }));
}

function ensureInstagramLayer(items = []) {
  const mbMap = getMaplibreMap();
  if (!mbMap) return false;

  const igSourceId = "ig-locations-source";
  const igLayerId = "ig-locations-layer";
  const featureCollection = {
    type: "FeatureCollection",
    features: buildInstagramLocationFeatures(items),
  };

  if (!mbMap.getSource(igSourceId)) {
    mbMap.addSource(igSourceId, {
      type: "geojson",
      data: featureCollection,
    });
  } else {
    mbMap.getSource(igSourceId).setData(featureCollection);
  }

  if (!mbMap.getLayer(igLayerId)) {
    mbMap.addLayer({
      id: igLayerId,
      type: "circle",
      source: igSourceId,
      paint: {
        "circle-radius": 6,
        "circle-color": "#E1306C",
        "circle-opacity": 0.8,
        "circle-stroke-width": 2,
        "circle-stroke-color": "#C13584",
      },
    });

    mbMap.on("click", igLayerId, (e) => {
      if (!e.features || !e.features.length) return;
      const feature = e.features[0];
      const props = feature.properties;

      new maplibregl.Popup({ maxWidth: 260, closeOnClick: true, autoClose: true })
        .setLngLat([props.lng, props.lat])
        .setHTML(`
          <div style="font-family:system-ui;font-size:13px;max-width:260px;">
            <strong style="color:#E1306C;">${escapeHtml(props.name)}</strong><br>
            <span style="color:#666;">${escapeHtml(props.address)}</span><br>
            <a href="${escapeAttribute(props.url)}" target="_blank" rel="noopener" style="color:#405DE6;">Buka di Instagram →</a>
          </div>
        `)
        .addTo(mbMap);
    });

    mbMap.on("mouseenter", igLayerId, () => {
      if (mbMap) mbMap.getCanvas().style.cursor = "pointer";
    });
    mbMap.on("mouseleave", igLayerId, () => {
      if (mbMap) mbMap.getCanvas().style.cursor = "";
    });
  }

  setLayerVisibility(igLayerId, instagramLayerEnabled);

  try {
    mbMap.moveLayer(igLayerId);
  } catch (e) {}

  syncInstagramToggleUi();
  return true;
}

syncPoiToggleUi();
syncInstagramToggleUi();

async function handleGetAutoCookie() {
  setStatus("Mengambil cookie Instagram via browser Chrome...");
  appendActivityLog("Membuka browser Chrome / mengambil cookie Instagram...");
  if (instagramStatusEl) instagramStatusEl.textContent = "Ambil cookie...";

  try {
    const response = await fetch(`${API_BASE}/api/instagram-get-cookie`);
    const data = await response.json().catch(() => ({}));
    if (data && data.success && data.cookie) {
      if (instagramCookieInput) {
        instagramCookieInput.value = data.cookie;
      }
      if (instagramStatusEl) instagramStatusEl.textContent = "Cookie Siap";
      setStatus("Cookie Instagram berhasil diambil!", false);
      appendActivityLog("Cookie Instagram (sessionid) berhasil didapatkan dari browser.", "success");
    } else {
      if (instagramStatusEl) instagramStatusEl.textContent = "Gagal Cookie";
      const errMsg = data.error || "Gagal mengambil cookie. Pastikan sudah login di Chrome.";
      setStatus(errMsg, true);
      appendActivityLog(errMsg, "error");
    }
  } catch (err) {
    if (instagramStatusEl) instagramStatusEl.textContent = "Error Cookie";
    setStatus(`Gagal mengambil cookie: ${err.message}`, true);
    appendActivityLog(`Gagal mengambil cookie: ${err.message}`, "error");
  }
}

function clearIgCookie() {
  if (instagramCookieInput) {
    instagramCookieInput.value = "";
  }
  if (instagramStatusEl) instagramStatusEl.textContent = "Cookie Dihapus";
  setStatus("Cookie Instagram telah dihapus.");
  appendActivityLog("Cookie Instagram dihapus.", "success");
}

function handleInstagramSearch(event) {
  if (event && event.preventDefault) {
    event.preventDefault();
  }
  fetchInstagramLocations();
}

window.handleInstagramSearch = handleInstagramSearch;
window.handleGetAutoCookie = handleGetAutoCookie;
window.clearIgCookie = clearIgCookie;

async function fetchInstagramLocations() {
  const mbMap = getMaplibreMap();
  const customCoords = (instagramCustomCoordsInput?.value || "").trim();
  const mainCoords = (coordinatesInput?.value || "").trim();
  const coordsText = customCoords || mainCoords;

  if (!coordsText) {
    setStatus("Isi koordinat lokasi terlebih dahulu.", true);
    appendActivityLog("Koordinat lokasi belum diisi.", "error");
    if (instagramResultsEl) {
      instagramResultsEl.innerHTML = `<p class="error-text">Koordinat lokasi belum diisi. Masukkan koordinat di Input Lokasi atau di kolom koordinat target area.</p>`;
    }
    return;
  }

  let lat;
  let lon;
  try {
    const parsed = parseCoordinates(coordsText);
    lat = parsed.lat;
    lon = parsed.lon;
  } catch (error) {
    setStatus(error.message || "Koordinat tidak valid.", true);
    appendActivityLog(error.message || "Koordinat tidak valid.", "error");
    if (instagramResultsEl) {
      instagramResultsEl.innerHTML = `<p class="error-text">${escapeHtml(error.message || "Koordinat tidak valid.")}</p>`;
    }
    return;
  }

  if (instagramLoadingEl) instagramLoadingEl.classList.remove("hidden");
  if (instagramResultsEl) {
    instagramResultsEl.innerHTML = `<div style="padding:16px; text-align:center; color:#00f0ff;"><div class="spinner" style="margin:0 auto 10px;"></div>Mencari lokasi Instagram...</div>`;
  }
  if (instagramStatusEl) instagramStatusEl.textContent = "Mencari...";
  appendActivityLog(`Memulai pencarian Instagram lokasi pada koordinat ${lat}, ${lon}...`);

  try {
    let cookie = instagramCookieInput ? instagramCookieInput.value.trim() : "";
    if (!cookie) {
      if (instagramStatusEl) instagramStatusEl.textContent = "Ambil cookie...";
      appendActivityLog("Mencoba mengambil cookie Instagram via browser...");
      const cookieResponse = await fetch(`${API_BASE}/api/instagram-get-cookie`);
      const cookieData = await cookieResponse.json().catch(() => ({}));
      if (cookieData && cookieData.cookie) {
        cookie = cookieData.cookie;
        if (instagramCookieInput) {
          instagramCookieInput.value = cookie;
        }
        appendActivityLog("Cookie Instagram berhasil diambil dari browser.", "success");
      }
    }

    if (!cookie) {
      if (instagramStatusEl) instagramStatusEl.textContent = "Cookie Kosong";
      if (instagramResultsEl) {
        instagramResultsEl.innerHTML = `<p class="error-text">Cookie Instagram tidak ditemukan. Klik <strong>Auto-get Cookie via Browser</strong> di atas untuk login ke Instagram & mengambil cookie otomatis.</p>`;
      }
      appendActivityLog("Cookie Instagram tidak ditemukan.", "error");
      return;
    }

    if (mbMap) {
      mbMap.setCenter([lon, lat]);
      mbMap.setZoom(15);
      if (window.updateRadiusCircle) {
        window.updateRadiusCircle(lat, lon, 3);
      } else {
        addRadiusCircleLocal(lat, lon, 3);
      }
    }

    const selectedMode = instagramSearchModeInput ? instagramSearchModeInput.value : "normal";
    const radiusKm = instagramGridRadiusInput ? (parseFloat(instagramGridRadiusInput.value) || 3.0) : 3.0;
    const stepM = instagramGridStepInput ? (parseFloat(instagramGridStepInput.value) || 200) : 200;

    if (instagramStatusEl) instagramStatusEl.textContent = `Mencari (${selectedMode})...`;

    const response = await fetch(`${API_BASE}/api/instagram-locations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lat,
        lon,
        cookie,
        search_mode: selectedMode,
        radius_km: radiusKm,
        step_m: stepM,
      }),
    });

    const data = await response.json().catch((e) => ({ error: "Respon server tidak valid: " + e.message }));

    if (data.error) {
      if (instagramStatusEl) instagramStatusEl.textContent = "Error";
      if (instagramResultsEl) {
        instagramResultsEl.innerHTML = `<p class="error-text">${escapeHtml(data.error)}</p>`;
      }
      appendActivityLog(`Error Instagram: ${data.error}`, "error");
      return;
    }

    const items = data.items || data.data || [];
    latestInstagramLocations = items;
    if (instagramStatusEl) instagramStatusEl.textContent = `${items.length} lokasi`;

    setInstagramLayerVisible(true);
    if (!ensureInstagramLayer(items)) {
      waitForMap(() => ensureInstagramLayer(items));
    }

    appendActivityLog(`Instagram lokasi: ${items.length} titik dimuat.`, "success");

    if (instagramResultsEl) {
      if (items.length === 0) {
        instagramResultsEl.innerHTML = `<div style="padding:16px; text-align:center; color:#94a3b8; font-size:0.85rem; background:rgba(30,41,59,0.4); border-radius:10px; border:1px dashed rgba(255,255,255,0.15);">Tidak ditemukan Instagram lokasi di sekitar area ini. Coba pilih mode pencarian <strong>Fuzzy Search</strong> atau <strong>Perumahan Search</strong>.</div>`;
      } else {
        instagramResultsEl.innerHTML = `
          <div style="font-size:0.8rem; font-weight:700; color:#00f0ff; margin-bottom:8px;">Terdeteksi ${items.length} Lokasi Instagram:</div>
          <div style="max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px;">
            ${items
              .slice(0, 30)
              .map(
                (loc) => `
                <div class="instagram-result-item" style="background:rgba(15,23,42,0.8); border:1px solid rgba(56,189,248,0.2); border-radius:8px; padding:10px;">
                  <div class="ig-result-name" style="font-weight:700; color:#f8fafc; font-size:0.85rem;">📍 ${escapeHtml(loc.name || "Instagram Location")}</div>
                  <div class="ig-result-address" style="font-size:0.75rem; color:#94a3b8; margin:2px 0 6px;">${escapeHtml(loc.address || "-")}</div>
                  ${loc.url ? `<a href="${escapeAttribute(loc.url)}" target="_blank" rel="noopener" class="ig-result-link" style="font-size:0.75rem; color:#00f0ff; text-decoration:underline;">Lihat di Instagram ↗</a>` : ''}
                </div>
              `
              )
              .join("")}
          </div>
        `;
      }
    }

    appendActivityLog(`Ditemukan ${items.length} Instagram lokasi.`, "success");
  } catch (error) {
    if (instagramStatusEl) instagramStatusEl.textContent = "Error";
    if (instagramResultsEl) {
      instagramResultsEl.innerHTML = `<p class="error-text">Gagal mengambil data: ${escapeHtml(error.message)}</p>`;
    }
    appendActivityLog(`Error Instagram: ${error.message}`, "error");
  } finally {
    if (instagramLoadingEl) instagramLoadingEl.classList.add("hidden");
  }
}

if (instagramLocationsBtn) {
  instagramLocationsBtn.disabled = false;
  instagramLocationsBtn.addEventListener("click", () => {
    fetchInstagramLocations();
  });
}

// Tab switching
document.querySelectorAll(".tinyfish-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tinyfish-tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tinyfish-tab-content").forEach((c) => c.classList.remove("active"));
    tab.classList.add("active");
    const targetId = tab.getAttribute("data-tab");
    const targetEl = document.getElementById(targetId);
    if (targetEl) targetEl.classList.add("active");
  });
});

cancelProcessBtn.addEventListener("click", () => {
  if (!activeController) {
    return;
  }

  appendActivityLog("Permintaan pembatalan dikirim. Menunggu request aktif berhenti.", "error");
  activeController.abort();
});

useMyLocationBtn.addEventListener("click", () => {
  if (!navigator.geolocation) {
    setStatus("Browser ini tidak mendukung geolocation.", true);
    return;
  }

  setStatus("Meminta koordinat dari browser...");
  appendActivityLog("Meminta izin lokasi dari browser.");
  navigator.geolocation.getCurrentPosition(
    (position) => {
      coordinatesInput.value = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`;
      coordinatesInput.dispatchEvent(new Event("input", { bubbles: true }));
      coordinatesInput.dispatchEvent(new Event("change", { bubbles: true }));
      setStatus("Koordinat berhasil diambil dari browser.");
      appendActivityLog("Koordinat berhasil diambil dari browser.", "success");
    },
    () => {
      setStatus("Izin lokasi ditolak atau gagal diambil.", true);
      appendActivityLog("Izin lokasi ditolak atau gagal diambil.", "error");
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
    },
  );
});

// ==============================================
// DEMOGRAPHY POLYGON LAYER
// ==============================================
// demographyLayer: now managed via Maplibre GeoJSON source (see renderDemographyLayer)
let demographySourceAdded = false;
let demographyVisible = false;
let demographyData = null;
let demographyCurrentProvince = "";
let demographyAbortController = null;
let demographyUserSelected = false;
let allDemographyFeatures = [];
let demographyPopup = null;
let demographyEventsBound = false;
let demographyChartCounter = 0;
let loadedProvinces = new Set();
let selectedKota = new Set();
let selectedKecamatan = new Set();
let kotaFilterTouched = false;
let sesProxyData = [];
let sesProxyVisible = false;
let sesProxyEventsBound = false;
// 750 m gives a finer screening resolution for ruko/preschool corridors
// while keeping the same scoring and BHUMI enrichment pipeline.
const SES_GRID_CELL_SIZE_M = 750;
const SES_GRID_RADIUS_M = 750;
const demographyToggleEl = document.getElementById("demography-toggle");
const demographyStatusEl = document.getElementById("demography-status");
const demoCountEl = document.getElementById("demo-count");
const demoKidsEl = document.getElementById("demo-kids");
const demographyInfoPanel = document.getElementById("demography-info-panel");
const demoInfoCloseEl = document.getElementById("demo-info-close");
const demoProvinceEl = document.getElementById("demo-province-select");

const bpsIndicatorPresetEl = document.getElementById("bps-indicator-preset");
const bpsDiscoveryKeywordEl = document.getElementById("bps-discovery-keyword");
const bpsDiscoveryBtnEl = document.getElementById("bps-discovery-btn");
const bpsDiscoveryStatusEl = document.getElementById("bps-discovery-status");
const bpsDiscoveryResultsEl = document.getElementById("bps-discovery-results");
const sesProxyStatusEl = document.getElementById("ses-grid-status");
const sesProxyLegendEl = document.getElementById("ses-proxy-legend");
const sesLayerPanelEl = document.getElementById("ses-layer-panel");
const sesGridToggleEl = document.getElementById("ses-grid-toggle");

function renderBpsDiscoveryResults(items = [], keyword = "") {
  if (!bpsDiscoveryResultsEl) return;
  if (!items.length) {
    bpsDiscoveryResultsEl.innerHTML = `<div class="kec-empty">Tidak ada variable yang cocok untuk <strong>${escapeHtml(keyword)}</strong>.</div>`;
    return;
  }
  bpsDiscoveryResultsEl.innerHTML = items.map((item) => {
    const checks = item.verification || {};
    const statusLabel = item.status === "verified" ? "Candidate cocok" : "Perlu validasi";
    const statusClass = item.status === "verified" ? "bps-status-ok" : "bps-status-candidate";
    return `<article class="bps-result-card">
      <div class="bps-result-title">${escapeHtml(item.title || "Variable tanpa judul")}</div>
      <div class="bps-result-meta">
        <span>Variable ID: <strong>${escapeHtml(String(item.variable_id ?? "-"))}</strong></span>
        <span>Unit: <strong>${escapeHtml(item.unit || "-")}</strong></span>
        <span class="${statusClass}">${escapeHtml(statusLabel)}</span>
      </div>
      <div class="bps-result-submeta">Subject: ${escapeHtml(item.subject || "-")} · Metadata: ${checks.metadata_complete ? "lengkap" : "belum lengkap"}</div>
      ${item.definition ? `<div class="bps-result-definition">${escapeHtml(item.definition)}</div>` : ""}
      <button type="button" class="kec-action-btn bps-period-btn" data-bps-variable="${escapeAttribute(String(item.variable_id ?? ""))}">Cek periode</button>
      <div class="bps-period-result" data-bps-period-result="${escapeAttribute(String(item.variable_id ?? ""))}"></div>
    </article>`;
  }).join("");

  bpsDiscoveryResultsEl.querySelectorAll(".bps-period-btn").forEach((button) => {
    button.addEventListener("click", () => loadBpsPeriods(button.dataset.bpsVariable, button));
  });
}

function renderBpsStaticTableResults(items = [], keyword = "") {
  if (!bpsDiscoveryResultsEl) return;
  if (!items.length) {
    bpsDiscoveryResultsEl.innerHTML = `<div class="kec-empty">Tidak ada variable dynamic atau tabel statis BPS yang cocok untuk <strong>${escapeHtml(keyword)}</strong>.</div>`;
    return;
  }
  bpsDiscoveryResultsEl.innerHTML = items.map((item) => `<article class="bps-result-card">
    <div class="bps-result-title">${escapeHtml(item.title || "Tabel tanpa judul")}</div>
    <div class="bps-result-meta">
      <span>Table ID: <strong>${escapeHtml(String(item.table_id ?? "-"))}</strong></span>
      <span class="bps-status-static">Static Table</span>
    </div>
    <div class="bps-result-submeta">Subject: ${escapeHtml(item.subject || "-")} · Update: ${escapeHtml(item.update_date || "-")}</div>
    <div class="bps-result-definition">Data tabel perlu dibuka dan divalidasi lagi untuk periode serta geographic level sebelum digunakan sebagai SES.</div>
  </article>`).join("");
}

async function loadBpsPeriods(variableId, button) {
  const target = bpsDiscoveryResultsEl?.querySelector(`[data-bps-period-result="${CSS.escape(variableId)}"]`);
  if (!target) return;
  button.disabled = true;
  target.textContent = "Memuat periode...";
  try {
    const response = await fetch(`${API_BASE}/api/bps/periods?variable=${encodeURIComponent(variableId)}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    const periods = Array.isArray(payload.data) ? payload.data : [];
    target.textContent = periods.length ? `Periode tersedia: ${periods.map((p) => p.th || p.year || p.label || "-").join(", ")}` : "Tidak ada periode tersedia.";
  } catch (error) {
    target.textContent = `Gagal memuat periode: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

async function discoverBpsIndicator() {
  const keyword = String(bpsDiscoveryKeywordEl?.value || bpsIndicatorPresetEl?.value || "").trim();
  if (!keyword) {
    if (bpsDiscoveryStatusEl) bpsDiscoveryStatusEl.textContent = "Isi keyword";
    return;
  }
  if (bpsDiscoveryStatusEl) bpsDiscoveryStatusEl.textContent = "Memuat...";
  if (bpsDiscoveryBtnEl) bpsDiscoveryBtnEl.disabled = true;
  if (bpsDiscoveryResultsEl) bpsDiscoveryResultsEl.innerHTML = `<div class="kec-empty">Mencari variable BPS untuk <strong>${escapeHtml(keyword)}</strong>...</div>`;
  try {
    const response = await fetch(`${API_BASE}/api/bps/discovery?keyword=${encodeURIComponent(keyword)}&maxPages=5`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    const dynamicItems = Array.isArray(payload.data) ? payload.data : [];
    if (dynamicItems.length) {
      renderBpsDiscoveryResults(dynamicItems, keyword);
      if (bpsDiscoveryStatusEl) bpsDiscoveryStatusEl.textContent = `${dynamicItems.length} variable`;
    } else {
      const tableResponse = await fetch(`${API_BASE}/api/bps/tables/search?keyword=${encodeURIComponent(keyword)}`);
      const tablePayload = await tableResponse.json();
      if (!tableResponse.ok) throw new Error(tablePayload.error || `HTTP ${tableResponse.status}`);
      const tables = Array.isArray(tablePayload.data) ? tablePayload.data : [];
      renderBpsStaticTableResults(tables, keyword);
      if (bpsDiscoveryStatusEl) bpsDiscoveryStatusEl.textContent = `${tables.length} tabel`;
    }
  } catch (error) {
    if (bpsDiscoveryStatusEl) bpsDiscoveryStatusEl.textContent = "Error";
    if (bpsDiscoveryResultsEl) bpsDiscoveryResultsEl.innerHTML = `<div class="kec-empty bps-error">Gagal discovery BPS: ${escapeHtml(error.message)}</div>`;
  } finally {
    if (bpsDiscoveryBtnEl) bpsDiscoveryBtnEl.disabled = false;
  }
}

if (bpsIndicatorPresetEl && bpsDiscoveryKeywordEl) {
  bpsIndicatorPresetEl.addEventListener("change", () => {
    if (bpsIndicatorPresetEl.value) bpsDiscoveryKeywordEl.value = bpsIndicatorPresetEl.value;
  });
}
if (bpsDiscoveryBtnEl) bpsDiscoveryBtnEl.addEventListener("click", discoverBpsIndicator);
if (bpsDiscoveryKeywordEl) bpsDiscoveryKeywordEl.addEventListener("keydown", (event) => {
  if (event.key === "Enter") discoverBpsIndicator();
});

function getDemographyColor(u0) {
  // Blue: <1000, Orange: 1001-2000, Red: >2000
  if (u0 < 1000) return "#3b82f6";
  if (u0 <= 2000) return "#f97316";
  return "#ef4444";
}

function formatDemoNum(n) {
  if (n == null) return "—";
  return n.toLocaleString("id-ID");
}

function getProvinceFromCoords(lat, lon) {
  // Sumatera
  if (lat > 5.0 && lon > 95.0 && lon < 99.0) return "ACEH";
  if (lat > 1.0 && lat < 5.5 && lon > 98.0 && lon < 100.5) return "SUMATERA UTARA";
  if (lat > -1.5 && lat < 1.5 && lon > 99.0 && lon < 102.0) return "SUMATERA BARAT";
  if (lat > -1.0 && lat < 4.5 && lon > 101.0 && lon < 105.5) return "RIAU";
  if (lat > -6.0 && lat < -1.0 && lon > 103.0 && lon < 106.5) return "SUMATERA SELATAN";
  if (lat > -5.5 && lat < -1.5 && lon > 104.0 && lon < 106.0) return "LAMPUNG";
  if (lat > 2.0 && lat < 5.0 && lon > 96.0 && lon < 99.5) return "NANGGROE ACEH DARUSSALAM";
  if (lat > -3.0 && lat < 4.0 && lon > 105.0 && lon < 109.0) return "BENGKULU";
  if (lat > -0.5 && lat < 3.5 && lon > 108.0 && lon < 112.0) return "KEPULAUAN RIAU";
  // Jawa
  if (lat > -7.0 && lat < -5.9 && lon > 106.3 && lon < 107.1) return "DKI JAKARTA";
  if (lat > -7.0 && lat < -5.8 && lon > 105.0 && lon < 107.0) return "BANTEN";
  if (lat > -8.0 && lat < -6.0 && lon > 106.0 && lon < 108.5) return "JAWA BARAT";
  if (lat > -8.3 && lat < -7.5 && lon > 110.0 && lon < 110.6) return "YOGYAKARTA";
  if (lat > -8.5 && lat < -6.5 && lon > 108.5 && lon < 112.0) return "JAWA TENGAH";
  if (lat > -8.5 && lat < -7.0 && lon > 111.0 && lon < 114.5) return "JAWA TIMUR";
  // Bali & Nusa Tenggara
  if (lat > -9.0 && lat < -7.5 && lon > 114.4 && lon < 116.5) return "BALI";
  if (lat > -10.5 && lat < -8.0 && lon > 115.5 && lon < 119.5) return "NUSA TENGGARA BARAT";
  if (lat > -10.5 && lat < -8.0 && lon > 119.5 && lon < 125.0) return "NUSA TENGGARA TIMUR";
  // Kalimantan
  if (lat > 2.0 && lat < 8.0 && lon > 108.5 && lon < 118.0) return "KALIMANTAN BARAT";
  if (lat > -5.0 && lat < 2.5 && lon > 114.0 && lon < 118.0) return "KALIMANTAN SELATAN";
  if (lat > -2.0 && lat < 5.0 && lon > 115.5 && lon < 119.5) return "KALIMANTAN TIMUR";
  if (lat > -5.0 && lat < 2.0 && lon > 115.5 && lon < 118.5) return "KALIMANTAN TENGAH";
  // Sulawesi
  if (lat > 1.0 && lat < 6.0 && lon > 119.0 && lon < 125.5) return "SULAWESI UTARA";
  if (lat > -6.0 && lat < 0 && lon > 119.0 && lon < 124.0) return "SULAWESI SELATAN";
  if (lat > -2.0 && lat < 2.0 && lon > 120.0 && lon < 125.0) return "SULAWESI TENGAH";
  if (lat > -6.0 && lat < -1.0 && lon > 121.0 && lon < 125.0) return "SULAWESI TENGGARA";
  if (lat > 1.0 && lat < 4.0 && lon > 124.0 && lon < 128.0) return "MALUKU UTARA";
  if (lat > -9.0 && lat < -1.5 && lon > 124.0 && lon < 132.0) return "MALUKU";
  // Papua
  if (lat > -9.0 && lat < 0 && lon > 127.0 && lon < 142.0) return "PAPUA";
  if (lat > -9.0 && lat < -1.0 && lon > 140.0 && lon < 142.0) return "PAPUA";
  // Fallback
  return "";
}

function arcgisRingsToGeoJsonClient(rings = []) {
  const validRings = rings.filter((ring) => Array.isArray(ring) && ring.length >= 4);
  if (!validRings.length) return null;
  const ringArea = (ring) => Math.abs(ring.reduce((area, point, index) => {
    const next = ring[(index + 1) % ring.length];
    return area + Number(point[0]) * Number(next[1]) - Number(next[0]) * Number(point[1]);
  }, 0) / 2);
  const containsPoint = (ring, point) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      const crosses = (yi > point[1]) !== (yj > point[1])
        && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
      if (crosses) inside = !inside;
    }
    return inside;
  };

  // ArcGIS supplies polygon rings as a flat list. Rebuild shell/hole nesting
  // so holes stay empty and islands inside holes become independent polygons.
  const ordered = validRings.map((ring) => ({ ring, area: ringArea(ring) }))
    .sort((a, b) => b.area - a.area);
  const nodes = ordered.map((item, index) => {
    const point = item.ring[0];
    let parent = null;
    for (let candidateIndex = 0; candidateIndex < index; candidateIndex += 1) {
      const candidate = ordered[candidateIndex];
      if (candidate.area > item.area && containsPoint(candidate.ring, point)
        && (!parent || candidate.area < parent.area)) parent = candidate;
    }
    return { ...item, parent, depth: 0, children: [] };
  });
  const nodeByRing = new Map(nodes.map((node) => [node.ring, node]));
  nodes.forEach((node) => {
    if (!node.parent) return;
    node.depth = nodeByRing.get(node.parent.ring).depth + 1;
    nodeByRing.get(node.parent.ring).children.push(node);
  });
  const polygons = nodes.filter((node) => node.depth % 2 === 0)
    .map((shell) => [shell.ring, ...shell.children.filter((child) => child.depth % 2 === 1).map((child) => child.ring)]);
  return polygons.length === 1
    ? { type: "Polygon", coordinates: polygons[0] }
    : { type: "MultiPolygon", coordinates: polygons };
}

async function fetchDukcapilPolygonsDirect(province, level = "kecamatan") {
  const targets = level === "kelurahan"
    ? [["AGR_VISUAL_KEL_FIX", "MapServer", 0], ["AGR_VISUAL_KEL_FIX", "FeatureServer", 0]]
    : [["AGR_VISUAL_KEC_FIX", "MapServer", 2], ["AGR_VISUAL_KEC_FIX", "FeatureServer", 2], ["AGR_VISUAL_KAB_FIX", "MapServer", 3], ["AGR_VISUAL_KAB_FIX", "FeatureServer", 3]];
  let directUrl = null;
  let payload = null;
  let lastError = null;
  for (const [service, serviceType, layer] of targets) {
    const candidateUrl = new URL(`https://gis.dukcapil.kemendagri.go.id/arcgis/rest/services/${service}/${serviceType}/${layer}/query`);
    candidateUrl.searchParams.set("where", `nama_prop='${String(province).replace(/'/g, "''")}'`);
    candidateUrl.searchParams.set("outFields", "*");
    candidateUrl.searchParams.set("returnGeometry", "true");
    candidateUrl.searchParams.set("outSR", "4326");
    candidateUrl.searchParams.set("resultRecordCount", "2000");
    candidateUrl.searchParams.set("returnExceededLimitFeatures", "true");
    candidateUrl.searchParams.set("f", "json");
    try {
      const allFeatures = [];
      let offset = 0;
      let candidate = null;
      while (true) {
        candidateUrl.searchParams.set("resultOffset", String(offset));
        const response = await fetch(candidateUrl.toString());
        candidate = await response.json().catch(() => ({}));
        if (!response.ok || candidate.error) throw new Error(candidate?.error?.message || `Dukcapil HTTP ${response.status}`);
        const pageFeatures = Array.isArray(candidate.features) ? candidate.features : [];
        allFeatures.push(...pageFeatures);
        offset += pageFeatures.length;
        if (!pageFeatures.length || pageFeatures.length < 2000 || offset >= 10000) break;
      }
      candidate.features = allFeatures;
      directUrl = candidateUrl;
      payload = candidate;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!payload || !directUrl) throw lastError || new Error("Dukcapil tidak mengembalikan JSON");
  const sourcePath = directUrl.origin + directUrl.pathname;
  return {
    type: "FeatureCollection",
    features: (payload.features || []).map((feature) => {
      const attributes = feature.attributes || {};
      const numeric = (key) => {
        const value = Number(attributes[key]);
        return Number.isFinite(value) ? value : 0;
      };
      return {
        type: "Feature",
        geometry: feature.geometry?.rings ? arcgisRingsToGeoJsonClient(feature.geometry.rings) : null,
        properties: {
          ...attributes,
          nama_prop: attributes.nama_prop || province,
          nama_kab: attributes.nama_kab || "",
          nama_kec: attributes.nama_kec || "",
          nama_kel: attributes.nama_kel || "",
          level,
          jumlah_penduduk: Number(attributes.jumlah_penduduk) || null,
          jumlah_kk: Number(attributes.jumlah_kk) || null,
          u0: Number(attributes.u0) || null,
          u5: Number(attributes.u5) || null,
          u10: Number(attributes.u10) || null,
          total_anak: numeric("u0") + numeric("u5") + numeric("u10"),
          average_schooling: Number(attributes.average_schooling ?? attributes.rata_rata_lama_sekolah ?? attributes["RATA RATA LAMA SEKOLAH"]) || null,
          demographic_data_complete: true,
          demographic_source_layer: sourcePath,
          demographic_source_url: sourcePath,
          demographic_reference_period: "Mengikuti periode publikasi layer Dukcapil",
        },
      };
    }),
    meta: { source: "dukcapil_arcgis_direct", source_url: sourcePath },
  };
}

async function fetchDukcapilCitiesDirect() {
  let payload = null;
  let directUrl = null;
  let lastError = null;
  for (const serviceType of ["MapServer", "FeatureServer"]) {
    const candidateUrl = new URL(`https://gis.dukcapil.kemendagri.go.id/arcgis/rest/services/AGR_VISUAL_KAB_FIX/${serviceType}/3/query`);
    candidateUrl.searchParams.set("where", "1=1");
    candidateUrl.searchParams.set("outFields", "nama_prop,nama_kab");
    candidateUrl.searchParams.set("returnGeometry", "false");
    candidateUrl.searchParams.set("resultRecordCount", "2000");
    candidateUrl.searchParams.set("f", "json");
    try {
      const response = await fetch(candidateUrl.toString());
      const candidate = await response.json().catch(() => ({}));
      if (!response.ok || candidate.error) throw new Error(candidate?.error?.message || `Dukcapil HTTP ${response.status}`);
      payload = candidate;
      directUrl = candidateUrl;
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!payload || !directUrl) throw lastError || new Error("Dukcapil tidak mengembalikan JSON");
  return [...new Map((payload.features || [])
    .map((feature) => feature.attributes || {})
    .filter((attributes) => attributes.nama_prop && attributes.nama_kab)
    .map((attributes) => [`${attributes.nama_prop}||${attributes.nama_kab}`, {
      province: attributes.nama_prop,
      city: attributes.nama_kab,
    }])).values()]
    .sort((a, b) => `${a.city}, ${a.province}`.localeCompare(`${b.city}, ${b.province}`, "id"));
}

async function loadDemographyPolygons(forceProvince, options = {}) {
  const province = forceProvince || (demoProvinceEl ? demoProvinceEl.value : "");
  if (!province) {
    if (demographyStatusEl) demographyStatusEl.textContent = "Pilih provinsi";
    return;
  }

  // Avoid reload if province already loaded
  if (loadedProvinces.has(province) && !options.force) {
    if (demographyStatusEl) demographyStatusEl.textContent = "Sudah dimuat";
    return;
  }

  // Cancel previous in-flight request
  if (demographyAbortController) {
    demographyAbortController.abort();
  }
  const controller = new AbortController();
  demographyAbortController = controller;

  if (demographyStatusEl) demographyStatusEl.textContent = "Memuat...";
  demographyCurrentProvince = province;

  try {
    const response = await fetch(`${API_BASE}/api/demography-polygons?province=${encodeURIComponent(province)}&level=${getDemoLevel()}&limit=5000`, {
      signal: controller.signal,
    });
    let data = await response.json().catch(() => ({}));
    if (!response.ok || data.error) {
      try {
        data = await fetchDukcapilPolygonsDirect(province, getDemoLevel());
      } catch (directError) {
        throw new Error(`Data Dukcapil belum dapat dimuat untuk ${province}. Pastikan server berjalan di port 3000 dan coba Hard Reset.`);
      }
    } else if (data.meta?.source === "local_geojson_fallback") {
      try {
        const directData = await fetchDukcapilPolygonsDirect(province, getDemoLevel());
        if (directData.features?.length) data = directData;
      } catch {
        // Keep local fallback when direct browser access is unavailable.
      }
    }

    // Only render if this is still the active request
    if (controller.signal.aborted) return;

    const features = data.features || [];
    loadedProvinces.add(province);
    allDemographyFeatures = allDemographyFeatures.concat(features);

    // Keep selection keys identical to filterAndRenderDemography. Using only
    // the raw city/district name here made the auto-load path select nothing
    // or an unintended fallback dataset.
    const isKelurahan = getDemoLevel() === "kelurahan";
    features.forEach((feature) => {
      const props = feature.properties || {};
      const provinceKey = props.nama_prop || province;
      const kabupatenKey = props.nama_kab || "";
      const kecamatanKey = props.nama_kec || "";
      const kelurahanKey = props.nama_kel || "";
      if (kecamatanKey) {
        selectedKecamatan.add(isKelurahan
          ? `${provinceKey}||${kabupatenKey}||${kecamatanKey}||${kelurahanKey}`
          : `${provinceKey}||${kabupatenKey}||${kecamatanKey}`);
      }
    });

    rebuildChecklists();
    filterAndRenderDemography();
    renderLoadedProvinceTags();

    if (demographyStatusEl) demographyStatusEl.textContent = "Aktif";
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error("DEMOGRAPHY: Gagal memuat polygon:", error.message);
    if (demographyStatusEl) demographyStatusEl.textContent = `Error: ${error.message || "gagal memuat data"}`;
    demographyCurrentProvince = "";
  }
}

const DEMOGRAPHY_INTERNAL_KEYS = new Set([
  "level",
  "demographic_data_complete",
  "demographic_source_layer",
  "demographic_source_url",
  "demographic_reference_period",
  "economic_indicator_status",
  "economic_indicator_note",
]);

function humanizeDemographyKey(key) {
  const labels = {
    nama_prop: "Provinsi",
    nama_kab: "Kabupaten/Kota",
    nama_kec: "Kecamatan",
    nama_kel: "Kelurahan",
    jumlah_penduduk: "Jumlah penduduk",
    jumlah_kk: "Jumlah KK",
    u0: "U0-U4 (usia 0-4 tahun)",
    u5: "U5-U9 (usia 5-9 tahun)",
    average_schooling: "Rata-rata lama sekolah (tahun)",
    "RATA RATA LAMA SEKOLAH": "Rata-rata lama sekolah (tahun)",
    jumlah_kelurahan: "Jumlah kelurahan",
    jumlah_desa: "Jumlah desa",
    luas_wilayah: "Luas wilayah",
    pendidikan3_4: "Usia pendidikan 3–4",
    pendidikan5: "Usia pendidikan 5",
    pendidikan6_11: "Usia pendidikan 6–11",
    pendidikan12_14: "Usia pendidikan 12–14",
    pendidikan15_17: "Usia pendidikan 15–17",
    pendidikan18_22: "Usia pendidikan 18–22",
    belum_tamat_sd: "Belum tamat SD",
    tamat_sd: "Tamat SD",
    sltp: "SLTP",
    slta: "SLTA",
    d1_dan_d2: "D1/D2",
    d3: "D3",
    s1: "S1",
    s2: "S2",
    s3: "S3",
    tidak_blm_sekolah: "Tidak/belum sekolah",
    belum_tidak_bekerja: "Belum/tidak bekerja",
    pelajar_mahasiswa: "Pelajar/mahasiswa",
    mengurus_rumah_tangga: "Mengurus rumah tangga",
    pertumbuhan_2020: "Pertumbuhan 2020",
    pertumbuhan_2021: "Pertumbuhan 2021",
    pertumbuhan_2022: "Pertumbuhan 2022",
    pertumbuhan_2023: "Pertumbuhan 2023",
    pertumbuhan_2024: "Pertumbuhan 2024",
    perubahan_data: "Perubahan data",
    perpindahan_pddk: "Perpindahan penduduk",
  };
  if (labels[key]) return labels[key];
  return String(key || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDemographyValue(key, value) {
  if (value == null || value === "") return "—";
  if (typeof value === "number" && Number.isFinite(value)) return `${formatDemoNum(value)}${/^pertumbuhan_/i.test(key) ? "%" : ""}`;
  const text = String(value);
  if (/^-?\d+(?:\.\d+)?$/.test(text) && !/^0\d+/.test(text)) {
    return `${formatDemoNum(Number(text))}${/^pertumbuhan_/i.test(key) ? "%" : ""}`;
  }
  return text;
}

function demographyGroupForKey(key) {
  if (/^nama_/.test(key)) return "Wilayah";
  if (/pendidikan|belum_tamat_sd|tamat_sd|sltp|slta|d1_dan_d2|^d3$|^s[123]$|tidak_blm_sekolah/.test(key)) return "Pendidikan";
  if (/guru|nelayan|pengacara|pensiunan|perawat|perdagangan|wiraswasta|bekerja|pelajar|mengurus_rumah_tangga|^a|^ab|^b|^o/.test(key)) return "Pekerjaan";
  if (/agama|islam|kristen|katholik|hindu|budha|konghucu|kepercayaan/.test(key)) return "Agama";
  if (/kawin|cerai/.test(key)) return "Status perkawinan";
  if (/lhr|meninggal|perpindahan|pertumbuhan|perubahan/.test(key)) return "Peristiwa kependudukan";
  if (/^u\d+$|pria|wanita|penduduk|kk|luas|jumlah_/.test(key)) return "Demografi";
  return "Data lain";
}

function buildAllDemographyPopupHtml(properties = {}) {
  const grouped = new Map();
  Object.entries(properties).forEach(([key, value]) => {
    if (DEMOGRAPHY_INTERNAL_KEYS.has(key) || key.startsWith("ses_")) return;
    if (/^lhr_sebelum_/i.test(key) || /^lahir_sebelum_/i.test(key) || /^lahir_sebelum_tahun_/i.test(key)) return;
    if (value == null || value === "") return;
    const group = demographyGroupForKey(key);
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push([key, value]);
  });

  const groupOrder = ["Wilayah", "Demografi", "Pendidikan", "Pekerjaan", "Agama", "Status perkawinan", "Peristiwa kependudukan", "Data lain"];
  return groupOrder.filter((group) => grouped.has(group)).map((group) => {
    const rows = grouped.get(group).map(([key, value]) => `
      <div style="display:flex;justify-content:space-between;gap:8px;margin:2px 0;">
        <span style="color:#94a3b8;">${escapeHtml(humanizeDemographyKey(key))}</span>
        <span style="font-weight:600;text-align:right;max-width:58%;word-break:break-word;">${escapeHtml(formatDemographyValue(key, value))}</span>
      </div>`).join("");
    return `<div style="border-top:1px solid #334155;padding-top:5px;margin-top:5px;">
      <div style="font-weight:700;font-size:10px;color:#38bdf8;text-transform:uppercase;letter-spacing:.04em;margin-bottom:3px;">${escapeHtml(group)}</div>
      ${rows}
    </div>`;
  }).join("");
}

// Menyimpan data popup secara singkat agar tombol di HTML popup dapat
// membuat grafik tanpa memasukkan seluruh objek properties ke atribut HTML.
window.__demographyChartData = window.__demographyChartData || {};
window.__demographyDistrictSelections = window.__demographyDistrictSelections || {};
function getDemographyRatioRows(properties = {}) {
  return [
    ["0–4", properties.demography_kecamatan_avg_ratio_0_4],
    ["5–9", properties.demography_kecamatan_avg_ratio_5_9],
    ["10–14", properties.demography_kecamatan_avg_ratio_10_14],
    ["25–29", properties.demography_kecamatan_avg_ratio_25_29],
    ["35–39", properties.demography_kecamatan_avg_ratio_35_39],
    ["40–44", properties.demography_kecamatan_avg_ratio_40_44],
    ["45–49", properties.demography_kecamatan_avg_ratio_45_49],
  ].map(([label, value]) => ({ label, value: Number(value) }));
}
window.toggleDemographyDistrictSelection = function toggleDemographyDistrictSelection(chartId, checked) {
  const properties = window.__demographyChartData?.[chartId];
  if (!properties) return;
  const key = [properties.nama_prop, properties.nama_kab, properties.nama_kec]
    .map((value) => String(value || "").trim().toUpperCase()).join("|");
  if (checked) window.__demographyDistrictSelections[key] = properties;
  else delete window.__demographyDistrictSelections[key];
  document.querySelectorAll(".demography-selection-count").forEach((element) => {
    element.textContent = `${Object.keys(window.__demographyDistrictSelections).length} kecamatan dipilih`;
  });
};
window.clearDemographyDistrictSelections = function clearDemographyDistrictSelections() {
  window.__demographyDistrictSelections = {};
  document.querySelectorAll(".demography-selection-count").forEach((element) => {
    element.textContent = "0 kecamatan dipilih";
  });
  document.querySelectorAll(".demography-district-checkbox").forEach((element) => { element.checked = false; });
};
window.downloadCombinedDemographyChart = function downloadCombinedDemographyChart() {
  const selected = Object.values(window.__demographyDistrictSelections || {});
  if (!selected.length) {
    alert("Pilih minimal satu kecamatan melalui checkbox pada popup wilayah.");
    return;
  }
  const ageBands = [
    ["0–4", ["u0"]], ["5–9", ["u5"]], ["10–14", ["u10"]],
    ["15–19", ["u15"]], ["20–24", ["u20"]], ["25–29", ["u25"]],
    ["30–34", ["u30"]], ["35–39", ["u35"]], ["40–44", ["u40"]],
    ["45–49", ["u45"]], ["50–54", ["u50"]], ["55–59", ["u55"]],
    ["60+", ["u60", "u65", "u70", "u75"]],
  ];
  const getNumber = (properties, key) => {
    const actualKey = Object.keys(properties || {}).find((candidate) => candidate.toLowerCase() === key.toLowerCase());
    const value = Number(properties?.[actualKey || key]);
    return Number.isFinite(value) ? value : 0;
  };
  const rows = selected.map((properties) => {
    const population = getNumber(properties, "jumlah_penduduk");
    return {
      properties,
      ratios: ageBands.map(([label, keys]) => ({
        label,
        value: population > 0 ? (keys.reduce((sum, key) => sum + getNumber(properties, key), 0) / population) * 100 : 0,
      })),
    };
  });
  const overall = ageBands.map(([label, keys], index) => {
    const values = rows.map((row) => row.ratios[index]?.value).filter(Number.isFinite);
    const populationCount = selected.reduce(
      (sum, properties) => sum + keys.reduce((ageSum, key) => ageSum + getNumber(properties, key), 0),
      0,
    );
    return {
      label,
      value: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0,
      populationCount,
    };
  });
  const canvas = document.createElement("canvas");
  canvas.width = 2300;
  canvas.height = 390 + overall.length * 62;
  const context = canvas.getContext("2d");
  if (!context) return;

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#0f172a";
  context.font = "700 38px Arial";
  context.fillText("Grafik Batang Horizontal Demografi", 70, 65);
  context.fillStyle = "#475569";
  context.font = "20px Arial";
  const selectedNames = selected.map((item) => String(item.nama_kec || item.nama_kel || "Wilayah"));
  context.fillText(`${selected.length} kecamatan dipilih`, 70, 105);
  context.fillText(`Daftar: ${selectedNames.join(", ")}`, 70, 137);
  context.fillStyle = "#0f766e";
  context.font = "700 26px Arial";
  context.fillText("Rata-rata rasio kecamatan terpilih", 70, 185);
  context.font = "20px Arial";
  context.fillStyle = "#475569";
  context.fillText(`Total penduduk: ${selected.reduce((sum, item) => sum + getNumber(item, "jumlah_penduduk"), 0).toLocaleString("id-ID")}`, 70, 218);

  const chartLeft = 300;
  const chartTop = 275;
  const chartWidth = 1450;
  const rowHeight = 62;
  const maxRatio = Math.max(1, ...overall.map((row) => row.value));
  context.font = "700 19px Arial";
  overall.forEach((row, index) => {
    const y = chartTop + index * rowHeight;
    const width = (row.value / maxRatio) * chartWidth;
    context.fillStyle = "#f1f5f9";
    context.fillRect(chartLeft, y, chartWidth, 38);
    context.fillStyle = row.value >= maxRatio * 0.66 ? "#dc2626" : row.value >= maxRatio * 0.33 ? "#f59e0b" : "#2563eb";
    context.fillRect(chartLeft, y, width, 38);
    context.fillStyle = "#0f172a";
    context.fillText(`Usia ${row.label}`, 70, y + 26);
    context.font = "700 19px Arial";
    context.fillText(`${row.value.toFixed(2)}% (${row.populationCount.toLocaleString("id-ID")} jiwa)`, chartLeft + width + 12, y + 26);
  });
  context.fillStyle = "#94a3b8";
  context.font = "16px Arial";
  context.fillText("Sumber: CGIS/Dukcapil · Rasio = jumlah kelompok usia ÷ total penduduk × 100 · 60+ = U60–U75+", 70, canvas.height - 24);

  const link = document.createElement("a");
  link.download = "grafik-gabungan-demografi-kecamatan.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
};
window.downloadDemographyChart = function downloadDemographyChart(chartId) {
  const properties = window.__demographyChartData?.[chartId];
  if (!properties) return;

  const ratioRows = [
    ["0–4", properties.demography_kecamatan_avg_ratio_0_4],
    ["5–9", properties.demography_kecamatan_avg_ratio_5_9],
    ["10–14", properties.demography_kecamatan_avg_ratio_10_14],
    ["25–29", properties.demography_kecamatan_avg_ratio_25_29],
    ["35–39", properties.demography_kecamatan_avg_ratio_35_39],
    ["40–44", properties.demography_kecamatan_avg_ratio_40_44],
    ["45–49", properties.demography_kecamatan_avg_ratio_45_49],
  ].map(([label, value]) => ({ label, value: Number(value) }))
    .filter((row) => Number.isFinite(row.value));
  if (!ratioRows.length) return;

  const canvas = document.createElement("canvas");
  canvas.width = 1500;
  canvas.height = 900;
  const context = canvas.getContext("2d");
  if (!context) return;
  const population = Number(properties.jumlah_penduduk);
  const title = String(properties.nama_kel || properties.nama_kec || "Wilayah demografi");
  const subtitle = [properties.nama_kec, properties.nama_kab, properties.nama_prop].filter(Boolean).join(", ");
  const maxValue = Math.max(1, ...ratioRows.map((row) => row.value));
  const chartLeft = 150;
  const chartTop = 270;
  const chartWidth = 1220;
  const chartHeight = 480;
  const barGap = 24;
  const barWidth = (chartWidth - barGap * (ratioRows.length - 1)) / ratioRows.length;

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#0f172a";
  context.font = "700 38px Arial";
  context.fillText(title, 80, 75);
  context.fillStyle = "#475569";
  context.font = "24px Arial";
  context.fillText(subtitle || "Data Dukcapil", 80, 115);
  context.fillStyle = "#0f766e";
  context.font = "700 30px Arial";
  context.fillText(`Jumlah penduduk: ${Number.isFinite(population) ? population.toLocaleString("id-ID") : "-"}`, 80, 175);
  context.fillStyle = "#64748b";
  context.font = "20px Arial";
  context.fillText("Rata-rata rasio kelompok usia berdasarkan kecamatan", 80, 215);

  context.strokeStyle = "#cbd5e1";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(chartLeft, chartTop);
  context.lineTo(chartLeft, chartTop + chartHeight);
  context.lineTo(chartLeft + chartWidth, chartTop + chartHeight);
  context.stroke();
  context.font = "18px Arial";
  context.fillStyle = "#64748b";
  [0, 25, 50, 75, 100].forEach((tick) => {
    const y = chartTop + chartHeight - (tick / 100) * chartHeight;
    context.strokeStyle = "#e2e8f0";
    context.beginPath();
    context.moveTo(chartLeft, y);
    context.lineTo(chartLeft + chartWidth, y);
    context.stroke();
    context.fillText(`${Math.round((tick / 100) * maxValue)}%`, 70, y + 6);
  });

  ratioRows.forEach((row, index) => {
    const height = (row.value / maxValue) * chartHeight;
    const x = chartLeft + index * (barWidth + barGap);
    const y = chartTop + chartHeight - height;
    const gradient = context.createLinearGradient(0, y, 0, chartTop + chartHeight);
    gradient.addColorStop(0, "#dc2626");
    gradient.addColorStop(0.5, "#f59e0b");
    gradient.addColorStop(1, "#2563eb");
    context.fillStyle = gradient;
    context.fillRect(x, y, barWidth, height);
    context.fillStyle = "#0f172a";
    context.font = "700 20px Arial";
    context.textAlign = "center";
    context.fillText(`${row.value.toFixed(2)}%`, x + barWidth / 2, Math.max(chartTop - 8, y - 10));
    context.fillStyle = "#475569";
    context.font = "20px Arial";
    context.fillText(`Usia ${row.label}`, x + barWidth / 2, chartTop + chartHeight + 42);
  });
  context.textAlign = "left";
  context.fillStyle = "#94a3b8";
  context.font = "16px Arial";
  context.fillText("Sumber: CGIS/Dukcapil · Rasio = jumlah kelompok usia ÷ total penduduk × 100", 80, 850);

  const filename = `grafik-demografi-${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "wilayah"}.png`;
  const link = document.createElement("a");
  link.download = filename;
  link.href = canvas.toDataURL("image/png");
  link.click();
};

function numericDemographyValue(properties, key) {
  const actualKey = Object.keys(properties || {}).find((candidate) => candidate.toLowerCase() === String(key).toLowerCase());
  const value = Number(properties?.[actualKey || key]);
  return Number.isFinite(value) ? value : null;
}

function firstDemographyNumber(properties, keys) {
  for (const key of keys) {
    const value = numericDemographyValue(properties, key);
    if (value != null) return value;
  }
  return null;
}

function percentileValue(values, percentile) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * percentile;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function enrichDemographyColorMetrics(features = []) {
  const rows = features.map((feature) => {
    const p = feature.properties || {};
    const birthKeys = ["lhr_2020", "lhr_2021", "lhr_2022", "lhr_2023", "lhr_2024"];
    const growthKeys = ["pertumbuhan_2020", "pertumbuhan_2021", "pertumbuhan_2022", "pertumbuhan_2023", "pertumbuhan_2024"];
    const births = birthKeys.map((key) => numericDemographyValue(p, key)).filter((value) => value != null);
    const growth = growthKeys.map((key) => numericDemographyValue(p, key)).filter((value) => value != null);
    const population = firstDemographyNumber(p, ["jumlah_penduduk", "JUMLAH PENDUDUK"]);
    const u0 = firstDemographyNumber(p, ["u0", "U0"]);
    const u5 = firstDemographyNumber(p, ["u5", "U5"]);
    const u10 = firstDemographyNumber(p, ["u10", "U10"]);
    const ageValues = (key) => firstDemographyNumber(p, [key, key.toUpperCase()]);
    const children014 = [u0, u5, u10].filter((value) => value != null).reduce((sum, value) => sum + value, 0);
    const working1564 = ["u15", "u20", "u25", "u30", "u35", "u40", "u45", "u50", "u55", "u60"]
      .map(ageValues).filter((value) => value != null).reduce((sum, value) => sum + value, 0);
    return {
      feature,
      metrics: {
        children_0_4: u0,
        children_0_4_count: u0,
        children_0_4_share: (() => {
          return u0 != null && population > 0 ? (u0 / population) * 100 : null;
        })(),
        children_5_9_share: u5 != null && population > 0 ? (u5 / population) * 100 : null,
        age_10_14_share: u10 != null && population > 0 ? (u10 / population) * 100 : null,
        age_25_29_share: (() => { const value = ageValues("u25"); return value != null && population > 0 ? (value / population) * 100 : null; })(),
        age_35_39_share: (() => { const value = ageValues("u35"); return value != null && population > 0 ? (value / population) * 100 : null; })(),
        age_40_44_share: (() => { const value = ageValues("u40"); return value != null && population > 0 ? (value / population) * 100 : null; })(),
        age_45_49_share: (() => { const value = ageValues("u45"); return value != null && population > 0 ? (value / population) * 100 : null; })(),
        birth_rate_per_1000: births.length && population > 0 ? (births.reduce((sum, value) => sum + value, 0) / births.length / population) * 1000 : null,
        population_growth: growth.length ? growth.reduce((sum, value) => sum + value, 0) / growth.length : null,
        child_dependency_ratio: working1564 > 0 ? (children014 / working1564) * 100 : null,
      },
    };
  });
  // Bagi kelurahan terpilih ke dalam lima kelas berdasarkan jumlah absolut
  // anak usia 0-4 tahun (U0). Nilai seri masuk kelas yang sama.
  const counts = rows.map(({ metrics }) => metrics.children_0_4_count).filter((value) => value != null);
  const breaks = [0.2, 0.4, 0.6, 0.8].map((percentile) => percentileValue(counts, percentile));
  return rows.map(({ feature, metrics }) => {
    const count = metrics.children_0_4_count;
    const colorClass = count == null ? null : breaks.reduce((level, threshold) => level + (count > threshold ? 1 : 0), 0);
    return {
      ...feature,
      properties: {
        ...(feature.properties || {}),
        demography_children_0_4: metrics.children_0_4,
        demography_kecamatan_avg_children_0_4: count,
        demography_children_0_4_share: metrics.children_0_4_share,
        demography_children_5_9_share: metrics.children_5_9_share,
        demography_age_10_14_share: metrics.age_10_14_share,
        demography_age_25_29_share: metrics.age_25_29_share,
        demography_age_35_39_share: metrics.age_35_39_share,
        demography_age_40_44_share: metrics.age_40_44_share,
        demography_age_45_49_share: metrics.age_45_49_share,
        demography_kecamatan_avg_ratio_0_4: metrics.children_0_4_share,
        demography_kecamatan_avg_ratio_5_9: metrics.children_5_9_share,
        demography_kecamatan_avg_ratio_10_14: metrics.age_10_14_share,
        demography_kecamatan_avg_ratio_25_29: metrics.age_25_29_share,
        demography_kecamatan_avg_ratio_35_39: metrics.age_35_39_share,
        demography_kecamatan_avg_ratio_40_44: metrics.age_40_44_share,
        demography_kecamatan_avg_ratio_45_49: metrics.age_45_49_share,
        demography_birth_rate_per_1000: metrics.birth_rate_per_1000,
        demography_growth_average: metrics.population_growth,
        demography_child_dependency_ratio: metrics.child_dependency_ratio,
        demography_color_score: colorClass == null ? null : colorClass * 25,
        demography_color_class: colorClass,
        demography_color_metrics_available: count == null ? 0 : 1,
      },
    };
  });
}

function renderDemographyLayer(features) {
  const mbMap = getMaplibreMap();
  if (!mbMap) {
    waitForMap(() => renderDemographyLayer(features));
    return;
  }

  if (demographyPopup) {
    demographyPopup.remove();
    demographyPopup = null;
  }

  // Remove layers before their source. Removing the source first fails while
  // the outline still references it, leaving the old source behind.
  try {
    if (mbMap.getLayer('demography-fill')) mbMap.removeLayer('demography-fill');
    if (mbMap.getLayer('demography-outline')) mbMap.removeLayer('demography-outline');
    if (mbMap.getSource('demography-source')) mbMap.removeSource('demography-source');
  } catch (e) {
    console.warn('DEMOGRAPHY: gagal membersihkan layer lama:', e.message);
  }

  if (features.length === 0) return;

  const renderableFeatures = enrichDemographyColorMetrics(features).filter((feature) => {
    const geometry = feature && feature.geometry;
    return geometry && Array.isArray(geometry.coordinates) && geometry.coordinates.length > 0
      && (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon');
  });
  if (renderableFeatures.length === 0) {
    if (demographyStatusEl) demographyStatusEl.textContent = 'Data ada, tetapi geometri polygon kosong';
    return;
  }

  // Create GeoJSON source
  mbMap.addSource('demography-source', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: renderableFeatures },
  });

  // Add fill layer
  mbMap.addLayer({
    id: 'demography-fill',
    type: 'fill',
    source: 'demography-source',
    paint: {
      'fill-color': [
        'case',
        ['==', ['coalesce', ['get', 'demography_color_metrics_available'], 0], 0], '#64748b',
        // Lima kelas jumlah anak usia 0-4: biru terendah, merah tertinggi.
        ['match', ['get', 'demography_color_class'],
          0, '#2563eb',
          1, '#60a5fa',
          2, '#facc15',
          3, '#f97316',
          4, '#dc2626',
          '#64748b',
        ],
      ],
      'fill-opacity': 0.9,
      'fill-outline-color': '#475569',
    },
    layout: { visibility: 'none' },
  });

  // Add outline layer
  mbMap.addLayer({
    id: 'demography-outline',
    type: 'line',
    source: 'demography-source',
    paint: {
      'line-color': '#0f172a',
      'line-width': 1.8,
    },
    layout: { visibility: 'none' },
  });

  // Register interaction handlers once. The source/layers are rebuilt when
  // filters change, but the map event must not be registered repeatedly.
  if (!demographyEventsBound) {
  // Click handler untuk demography polygon
  mbMap.on('click', 'demography-fill', (e) => {
    if (!e.features || !e.features.length) return;
    const feature = e.features[0];
    const p = feature.properties;
    const chartId = `demography-chart-${Date.now()}-${demographyChartCounter += 1}`;
    window.__demographyChartData[chartId] = { ...p };
    const districtSelectionKey = [p.nama_prop, p.nama_kab, p.nama_kec]
      .map((value) => String(value || "").trim().toUpperCase()).join("|");
    const districtAlreadySelected = Boolean(window.__demographyDistrictSelections[districtSelectionKey]);
    
    const lhr = (p.lhr_2021||0)+(p.lhr_2022||0)+(p.lhr_2023||0)+(p.lhr_2024||0);
    const s = 'font-family:system-ui,sans-serif;font-size:11px;line-height:1.4;color:#e2e8f0;';
    const legacyHtml = '<div style="' + s + 'padding:8px 10px;min-width:150px;">'
      + '<div style="font-weight:700;font-size:12px;color:#38bdf8;margin-bottom:2px;">' + (p.nama_kel || p.nama_kec || '-') + '</div>'
      + '<div style="font-size:9px;color:#94a3b8;margin-bottom:5px;">' + (p.nama_kec||'') + ', ' + (p.nama_kab||'') + '</div>'
      + '<div style="border-top:1px solid #334155;padding-top:4px;">'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">Penduduk</span><span style="font-weight:600;">' + formatDemoNum(p.jumlah_penduduk) + '</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">KK</span><span style="font-weight:600;">' + formatDemoNum(p.jumlah_kk) + '</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">L / P</span><span style="font-weight:600;">' + formatDemoNum(p.pria) + ' / ' + formatDemoNum(p.wanita) + '</span></div>'
      + '</div>'
      + '<div style="border-top:1px solid #334155;padding-top:4px;margin-top:4px;">'
      + '<div style="font-weight:700;font-size:9px;color:#38bdf8;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:2px;">Usia Dini</div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">0–4 th</span><span style="font-weight:600;">' + formatDemoNum(p.u0) + '</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">5–9 th</span><span style="font-weight:600;">' + formatDemoNum(p.u5) + '</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">10–14 th</span><span style="font-weight:600;">' + formatDemoNum(p.u10) + '</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">Lahir 21–24</span><span style="font-weight:600;">' + formatDemoNum(lhr) + '</span></div>'
      + '</div>'
      + '<div style="border-top:1px solid #334155;padding-top:4px;margin-top:4px;">'
      + '<div style="display:flex;justify-content:space-between;"><span style="font-weight:700;font-size:12px;color:#f97316;">Total Anak</span><span style="font-weight:700;font-size:12px;color:#f97316;">' + formatDemoNum(p.total_anak) + '</span></div>'
      + '</div></div>';
    
    const html = '<div style="' + s + 'padding:8px 10px;min-width:240px;max-height:420px;overflow:auto;">'
      + '<div style="font-weight:700;font-size:12px;color:#38bdf8;margin-bottom:2px;">' + escapeHtml(p.nama_kel || p.nama_kec || '-') + '</div>'
      + '<div style="font-size:9px;color:#94a3b8;margin-bottom:5px;">' + escapeHtml([p.nama_kec, p.nama_kab, p.nama_prop].filter(Boolean).join(', ')) + '</div>'
      + '<label style="display:flex;align-items:center;gap:6px;margin:7px 0;padding:7px;background:#1e293b;border:1px solid #475569;border-radius:6px;color:#e2e8f0;font-size:10px;cursor:pointer;">'
      + '<input class="demography-district-checkbox" type="checkbox" onchange="window.toggleDemographyDistrictSelection(\'' + escapeAttribute(chartId) + '\', this.checked)"' + (districtAlreadySelected ? ' checked' : '') + '>'
      + '<span>Tambahkan kecamatan ini ke grafik gabungan</span></label>'
      + '<div style="display:flex;gap:5px;margin-bottom:7px;">'
      + '<button type="button" onclick="window.downloadCombinedDemographyChart()" style="flex:1;padding:7px 5px;border:0;border-radius:6px;background:#0f766e;color:#fff;font-size:10px;font-weight:700;cursor:pointer;">Download Grafik Gabungan</button>'
      + '<button type="button" onclick="window.clearDemographyDistrictSelections()" style="padding:7px 8px;border:1px solid #64748b;border-radius:6px;background:#334155;color:#e2e8f0;font-size:10px;cursor:pointer;">Reset</button>'
      + '</div>'
      + '<div class="demography-selection-count" style="color:#94a3b8;font-size:10px;margin-bottom:5px;">' + Object.keys(window.__demographyDistrictSelections).length + ' kecamatan dipilih</div>'
      + '<div style="border-top:1px solid #334155;padding-top:4px;margin-bottom:4px;">'
      + '<div style="font-weight:700;font-size:9px;color:#38bdf8;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:2px;">Klasifikasi Demografi</div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">Jumlah anak usia 0-4</span><span style="font-weight:600;">' + formatDemoNum(p.demography_children_0_4) + '</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">U0-U4 (usia 0-4)</span><span style="font-weight:600;">' + formatDemoNum(p.demography_children_0_4) + ' (' + formatDemoNum(p.demography_children_0_4_share) + '%)</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">U5-U9</span><span style="font-weight:600;">' + formatDemoNum(p.demography_children_5_9_share) + '% penduduk</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">U10-U14</span><span style="font-weight:600;">' + formatDemoNum(p.demography_age_10_14_share) + '% penduduk</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">U25-U29</span><span style="font-weight:600;">' + formatDemoNum(p.demography_age_25_29_share) + '% penduduk</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">U35-U39</span><span style="font-weight:600;">' + formatDemoNum(p.demography_age_35_39_share) + '% penduduk</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">U40-U44</span><span style="font-weight:600;">' + formatDemoNum(p.demography_age_40_44_share) + '% penduduk</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">U45-U49</span><span style="font-weight:600;">' + formatDemoNum(p.demography_age_45_49_share) + '% penduduk</span></div>'
      + '<div style="margin-top:4px;color:#fbbf24;font-size:10px;">Klasifikasi warna: jumlah anak usia 0-4 di antara kelurahan terpilih.</div>'
      + '<div style="font-size:10px;color:#cbd5e1;">' + [
        ['0-4', p.demography_kecamatan_avg_ratio_0_4], ['5-9', p.demography_kecamatan_avg_ratio_5_9],
        ['10-14', p.demography_kecamatan_avg_ratio_10_14], ['25-29', p.demography_kecamatan_avg_ratio_25_29],
        ['35-39', p.demography_kecamatan_avg_ratio_35_39], ['40-44', p.demography_kecamatan_avg_ratio_40_44],
        ['45-49', p.demography_kecamatan_avg_ratio_45_49],
      ].map(([label, value]) => `${label}: ${formatDemoNum(value)}%`).join(' · ') + '</div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">Angka kelahiran kasar</span><span style="font-weight:600;">' + formatDemoNum(p.demography_birth_rate_per_1000) + ' / 1.000</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">Pertumbuhan penduduk</span><span style="font-weight:600;">' + formatDemoNum(p.demography_growth_average) + '%</span></div>'
      + '<div style="display:flex;justify-content:space-between;margin:1px 0;"><span style="color:#94a3b8;">Rasio ketergantungan anak</span><span style="font-weight:600;">' + formatDemoNum(p.demography_child_dependency_ratio) + ' / 100 usia kerja</span></div>'
      + '</div>'
      + buildAllDemographyPopupHtml(p)
      + '</div>';

    if (typeof window.showCenteredMapInfo === "function") {
      window.showCenteredMapInfo(html);
    } else {
      if (demographyPopup) demographyPopup.remove();
      demographyPopup = new maplibregl.Popup({ maxWidth: 340, maxHeight: 460, autoPan: false })
        .setLngLat(e.lngLat)
        .setHTML(html)
        .addTo(mbMap);
    }
  });

  // Hover
  mbMap.on('mouseenter', 'demography-fill', () => {
    if (mbMap) mbMap.getCanvas().style.cursor = 'pointer';
  });
  mbMap.on('mouseleave', 'demography-fill', () => {
    if (mbMap) mbMap.getCanvas().style.cursor = '';
  });
  demographyEventsBound = true;
  }

  if (demographyVisible) {
    mbMap.setLayoutProperty('demography-fill', 'visibility', 'visible');
    mbMap.setLayoutProperty('demography-outline', 'visibility', 'visible');
    // Bring demography layer di atas POI markers
    try {
      mbMap.moveLayer('demography-fill');
      mbMap.moveLayer('demography-outline');
    } catch (e) {}
  }

  // Bring POI markers, branch layer, dan radius circle di atas
  const mbMap2 = getMaplibreMap();
  if (mbMap2) {
    try {
      mbMap2.moveLayer('poi-markers-layer');
      if (branchVisible) mbMap.moveLayer('branch-markers');
    } catch (e) {}
  }
}

function fitMapToDemographyFeatures(features) {
  const mbMap = getMaplibreMap();
  if (!mbMap || !Array.isArray(features) || !features.length) return;
  const bounds = [[Infinity, Infinity], [-Infinity, -Infinity]];
  const visit = (coordinates) => {
    if (!Array.isArray(coordinates)) return;
    if (coordinates.length >= 2 && Number.isFinite(Number(coordinates[0])) && Number.isFinite(Number(coordinates[1]))) {
      bounds[0][0] = Math.min(bounds[0][0], Number(coordinates[0]));
      bounds[0][1] = Math.min(bounds[0][1], Number(coordinates[1]));
      bounds[1][0] = Math.max(bounds[1][0], Number(coordinates[0]));
      bounds[1][1] = Math.max(bounds[1][1], Number(coordinates[1]));
      return;
    }
    coordinates.forEach(visit);
  };
  features.forEach((feature) => visit(feature.geometry?.coordinates));
  if (!Number.isFinite(bounds[0][0])) return;
  try {
    mbMap.fitBounds(bounds, { padding: 70, maxZoom: 12, duration: 500 });
  } catch (error) {
    console.warn('DEMOGRAPHY: gagal memusatkan peta:', error.message);
  }
}

let arcgisSesData = [];
let arcgisSesVisible = false;
const arcgisSesBtnEl = document.getElementById("arcgis-ses-btn");
const arcgisSesStatusEl = document.getElementById("arcgis-ses-status");

function renderArcgisSesLayer(features = []) {
  const mbMap = getMaplibreMap();
  if (!mbMap) return;
  try {
    if (mbMap.getLayer("arcgis-ses-outline")) mbMap.removeLayer("arcgis-ses-outline");
    if (mbMap.getLayer("arcgis-ses-fill")) mbMap.removeLayer("arcgis-ses-fill");
    if (mbMap.getSource("arcgis-ses-source")) mbMap.removeSource("arcgis-ses-source");
  } catch (error) {}
  if (!features.length) return;
  mbMap.addSource("arcgis-ses-source", { type: "geojson", data: { type: "FeatureCollection", features } });
  mbMap.addLayer({
    id: "arcgis-ses-fill", type: "fill", source: "arcgis-ses-source",
    paint: { "fill-color": "#8b5cf6", "fill-opacity": 0.28 },
    layout: { visibility: arcgisSesVisible ? "visible" : "none" },
  });
  mbMap.addLayer({
    id: "arcgis-ses-outline", type: "line", source: "arcgis-ses-source",
    paint: { "line-color": "#a78bfa", "line-width": 2 },
    layout: { visibility: arcgisSesVisible ? "visible" : "none" },
  });
  mbMap.on("click", "arcgis-ses-fill", (event) => {
    const p = event.features?.[0]?.properties || {};
    new maplibregl.Popup({ maxWidth: 280 }).setLngLat(event.lngLat).setHTML(`
      <div style="font-family:system-ui;font-size:12px;line-height:1.5;">
        <strong style="color:#7c3aed;">Profil SES ArcGIS</strong><br>
        <b>${escapeHtml(p.nama_kel || p.nama_kec || "-")}</b><br>
        Penduduk: ${escapeHtml(formatDemoNum(Number(p.arcgis_totpop)))}<br>
        Rumah tangga: ${escapeHtml(formatDemoNum(Number(p.arcgis_tothh)))}<br>
        Rata-rata ukuran rumah: ${escapeHtml(String(p.arcgis_avghhsz ?? "-"))}<br>
        Laki-laki / Perempuan: ${escapeHtml(formatDemoNum(Number(p.arcgis_males)))} / ${escapeHtml(formatDemoNum(Number(p.arcgis_females)))}
        <div style="margin-top:6px;color:#64748b;font-size:10px;">${escapeHtml(p.ses_note || "Data ArcGIS")}</div>
      </div>`).addTo(mbMap);
  });
}

async function loadArcgisSesProfile() {
  const sourceFeatures = demographyData.length ? demographyData : allDemographyFeatures;
  if (!sourceFeatures.length) {
    if (arcgisSesStatusEl) arcgisSesStatusEl.textContent = "Muat polygon dahulu";
    return;
  }
  if (arcgisSesBtnEl) arcgisSesBtnEl.disabled = true;
  if (arcgisSesStatusEl) arcgisSesStatusEl.textContent = "Memuat...";
  try {
    const response = await fetch(`${API_BASE}/api/arcgis-ses-enrich`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ features: sourceFeatures }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    arcgisSesData = payload.features || [];
    arcgisSesVisible = true;
    renderArcgisSesLayer(arcgisSesData);
    if (arcgisSesStatusEl) arcgisSesStatusEl.textContent = `${arcgisSesData.length} polygon siap`;
  } catch (error) {
    if (arcgisSesStatusEl) arcgisSesStatusEl.textContent = "Error: " + error.message;
  } finally {
    if (arcgisSesBtnEl) arcgisSesBtnEl.disabled = false;
  }
}

if (arcgisSesBtnEl) arcgisSesBtnEl.addEventListener("click", loadArcgisSesProfile);

function formatSesNumber(value, maximumFractionDigits = 1) {
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString("id-ID", { maximumFractionDigits })
    : "—";
}

function sesFeatureKey(feature) {
  const p = feature?.properties || {};
  return [p.nama_prop, p.nama_kab, p.nama_kec, p.nama_kel, p.level]
    .map((value) => String(value || ""))
    .join("|");
}

function setSesProxyVisibility(visible) {
  const mbMap = getMaplibreMap();
  sesProxyVisible = Boolean(visible);
  if (!mbMap) return;
  ["ses-proxy-fill", "ses-proxy-outline"].forEach((layerId) => {
    if (mbMap.getLayer(layerId)) {
      mbMap.setLayoutProperty(layerId, "visibility", sesProxyVisible ? "visible" : "none");
    }
  });
}

function setSesGridControlState(enabled, checked = false) {
  if (!sesGridToggleEl) return;
  sesGridToggleEl.disabled = !enabled;
  sesGridToggleEl.checked = Boolean(enabled && checked);
}

function updateSesLayerPanel(ready) {
  const isReady = Boolean(ready);
  if (sesLayerPanelEl) sesLayerPanelEl.classList.toggle("hidden", !isReady);
  if (isReady) {
    setSesGridControlState(true, sesProxyVisible);
  } else {
    if (demographyToggleEl) demographyToggleEl.checked = false;
    setSesGridControlState(false, false);
  }
}

function formatSesComponentValue(value, suffix = "") {
  if (!Number.isFinite(Number(value))) return "Belum tersedia";
  return `${formatSesNumber(value)}${suffix}`;
}

function buildSesComponentPopupHtml(properties = {}) {
  const domains = [
    ["economic_capacity", "Economic Capacity"],
    ["education", "Education"],
    ["employment", "Employment"],
    ["household_housing", "Household & Housing"],
    ["consumption", "Consumption / Purchasing Power"],
    ["demography", "Demografi usia"],
  ];
  const domainRows = domains.map(([key, label]) => `
    <div style="display:grid;grid-template-columns:1fr auto;gap:4px;margin:3px 0;">
      <span>${escapeHtml(label)} <small style="color:#94a3b8;">bobot ${formatSesComponentValue(properties[`ses_component_${key}_weight_pct`], "%")}</small></span>
      <strong>${formatSesComponentValue(properties[`ses_component_${key}_score`])}</strong>
      <span style="color:#94a3b8;font-size:10px;">Kontribusi efektif</span>
      <span style="color:#0f766e;font-size:10px;">${formatSesComponentValue(properties[`ses_component_${key}_contribution_pct`], "%")}</span>
    </div>`).join("");
  return `
    <div style="border-top:1px solid #cbd5e1;margin-top:6px;padding-top:6px;color:#475569;">
      <div style="font-weight:700;color:#0f766e;margin-bottom:4px;">Komponen penyusun SES</div>
      ${domainRows}
      <div style="border-top:1px dashed #cbd5e1;margin-top:5px;padding-top:5px;font-size:10px;">
        Pendidikan: SLTA+ ${formatSesComponentValue(properties.ses_pct_high_school_plus, "%")}, Diploma+ ${formatSesComponentValue(properties.ses_pct_diploma_plus, "%")}, S1+ ${formatSesComponentValue(properties.ses_pct_bachelor_plus, "%")}<br>
        Hunian: ukuran KK ${formatSesComponentValue(properties.ses_household_size, " orang/KK")}, tanah hak milik ATR/BPN ${formatSesComponentValue(properties.ses_freehold_share, "%")}<br>
        Pekerjaan: profesional/terampil ${formatSesComponentValue(properties.ses_pct_professional_skilled, "%")}, usaha/perdagangan ${formatSesComponentValue(properties.ses_pct_business, "%")}, belum/tidak bekerja ${formatSesComponentValue(properties.ses_pct_unemployed, "%")}<br>
        Demografi: usia 0-14 ${formatSesComponentValue(properties.ses_pct_children_0_14, "%")}, usia produktif 15-64 ${formatSesComponentValue(properties.ses_pct_working_age_15_64, "%")}, usia 65+ ${formatSesComponentValue(properties.ses_pct_elderly_65_plus, "%")}<br>
        Rincian usia: ${[
          ["0-4", "0_4"], ["5-9", "5_9"], ["10-14", "10_14"], ["15-19", "15_19"],
          ["20-24", "20_24"], ["25-29", "25_29"], ["30-34", "30_34"], ["35-39", "35_39"],
          ["40-44", "40_44"], ["45-49", "45_49"], ["50-54", "50_54"], ["55-59", "55_59"],
          ["60-64", "60_64"], ["65-69", "65_69"], ["70-74", "70_74"], ["75+", "75_plus"],
        ].map(([label, key]) => `${label} ${formatSesComponentValue(properties[`ses_pct_age_${key}`], "%")}`).join(", ")}
      </div>
    </div>`;
}

function buildAreaPotentialExplanationHtml(properties = {}) {
  const rawU0 = Number(properties.u0);
  const rawU5 = Number(properties.u5);
  const child05Fallback = Number.isFinite(rawU0) && Number.isFinite(rawU5) ? rawU0 + (rawU5 / 5) : null;
  const childShareFallback = Number.isFinite(Number(properties.ses_child_share)) ? Number(properties.ses_child_share) : null;
  const populationFallback = Number.isFinite(Number(properties.jumlah_penduduk)) ? Number(properties.jumlah_penduduk) : null;
  const items = [
    ["Porsi anak usia 0–5", properties.area_target_children_0_5 ?? child05Fallback, "Anak lebih banyak → potensi pasar PAUD lebih tinggi. Proxy dihitung dari u0 + 1/5 u5.", "target_demand", "orang"],
    ["Proporsi anak usia 0–14", properties.area_child_share ?? childShareFallback, "Menunjukkan komposisi keluarga muda terhadap seluruh penduduk.", "child_share", "%"],
    ["Jumlah penduduk", properties.area_population ?? populationFallback, "Basis pasar absolut. Ini bukan kepadatan karena belum dibagi luas wilayah.", "population", "orang"],
    ["Sebaran hak milik", properties.area_freehold_share, "Proporsi bidang/luas dengan hak milik. Lebih tinggi berarti keamanan tenure lebih baik.", "tenure_security", "%"],
    ["Sebaran permukiman padat", properties.area_dense_residential_share, "Proporsi area permukiman padat. Lebih tinggi berarti potensi pelanggan lebih terkonsentrasi, bukan otomatis SES lebih tinggi.", "residential_density", "%"],
    ["Sebaran permukiman formal/padat BHUMI", properties.area_bhumi_formal_residential_share ?? properties.bhumi_formal_residential_share, "Proporsi objek guna tanah BHUMI yang teridentifikasi sebagai perumahan, cluster, hunian, apartemen, atau residential; kategori kampung dikeluarkan.", "residential_density", "%"],
    ["Perumahan menengah BHUMI", properties.area_bhumi_residential_middle_share ?? properties.bhumi_residential_middle_share, "Proporsi observasi guna tanah yang mengandung kategori menengah.", "residential_density", "%"],
    ["Perumahan mewah BHUMI", properties.area_bhumi_residential_luxury_share ?? properties.bhumi_residential_luxury_share, "Proporsi observasi guna tanah yang mengandung kategori mewah/premium.", "residential_density", "%"],
    ["Zonasi hunian BHUMI", properties.area_bhumi_zoning_housing_share ?? properties.bhumi_zoning_housing_share, "Proporsi observasi zonasi yang mengindikasikan hunian/perumahan.", "residential_density", "%"],
    ["Zonasi utama BHUMI", properties.bhumi_zoning_primary, "Kategori zonasi yang paling sering ditemukan dari titik sampling.", "residential_density", ""],
    ["Kelahiran 2020-2024", properties.area_birth_count_2020_2024, "Sinyal tambahan ukuran pasar anak; bukan indikator SES ekonomi.", "birth_signal", ""],
    ["Pertumbuhan penduduk", properties.area_population_growth_average, "Rata-rata pertumbuhan tahunan pada periode data Dukcapil.", "growth_signal", "%"],
    ["Rata-rata nilai tanah BHUMI", properties.area_bhumi_land_value_average ?? properties.bhumi_land_value_average ?? properties.bhumi_land_value_median, "Rata-rata nilai tanah dari sampling BHUMI di dalam hexagon. Ini proxy lokasi, bukan pendapatan rumah tangga.", "land_market", ""],
  ];
  const rows = items.map(([label, value, explanation, domain, suffix]) => {
    const numeric = Number.isFinite(Number(value));
    const componentScore = properties[`area_component_${domain}_score`];
    return `<div style="padding:5px 0;border-top:1px solid rgba(148,163,184,.18);">
      <div style="display:flex;justify-content:space-between;gap:8px;"><b>${label}</b><b>${numeric ? `${formatSesNumber(value)}${suffix}` : "Belum tersedia"}</b></div>
      <div style="color:#64748b;font-size:10px;margin-top:2px;">${explanation}</div>
      <div style="color:#0f766e;font-size:10px;margin-top:2px;">Nilai relatif: ${formatSesNumber(componentScore)}%</div>
    </div>`;
  }).join("");
  return `<div style="border-top:1px solid #cbd5e1;margin-top:6px;padding-top:6px;color:#475569;">
    <div style="font-weight:700;color:#0f766e;margin-bottom:4px;">Penjelasan Potensi Area</div>
    <div style="font-size:10px;color:#64748b;margin-bottom:4px;">Skor ini mengukur kecocokan pasar area, bukan SES ekonomi resmi. Nilai relatif dibandingkan kecamatan lain dalam kota/kabupaten yang sama.</div>
    ${rows}
    <div style="border-top:1px solid rgba(148,163,184,.18);margin-top:5px;padding-top:5px;font-size:10px;color:#64748b;">
      <b>Sumber:</b> Dukcapil untuk usia dan populasi. ${properties.bhumi_data_available ? `BHUMI/BIG diagregasi dari ${formatSesNumber(properties.bhumi_observation_count, 0)} observasi${properties.bhumi_sample_count ? ` pada ${formatSesNumber(properties.bhumi_sample_count, 0)} titik sampel` : ""}${properties.bhumi_znt_feature_count ? `; BIG ZNT ${formatSesNumber(properties.bhumi_znt_feature_count, 0)} poligon` : ""}${properties.big_land_use_feature_count ? `; BIG guna tanah ${formatSesNumber(properties.big_land_use_feature_count, 0)} poligon` : ""}${properties.big_freehold_feature_count ? `; BIG Hak Milik ${formatSesNumber(properties.big_freehold_feature_count, 0)} bidang` : ""}${properties.big_slum_feature_count ? `; BIG kumuh ${formatSesNumber(properties.big_slum_feature_count, 0)} poligon` : ""}.` : "Data BHUMI/BIG belum berhasil diambil untuk hexagon ini."}<br>
      ${properties.bhumi_znt_ranges ? `<b>Range nilai tanah BIG:</b> ${escapeHtml(properties.bhumi_znt_ranges)}<br>` : ""}
      ${properties.bhumi_right_types ? `<b>Jenis hak:</b> ${escapeHtml(properties.bhumi_right_types)}<br>` : ""}
      ${properties.bhumi_land_use_types ? `<b>Guna tanah:</b> ${escapeHtml(properties.bhumi_land_use_types)}<br>` : ""}
      ${properties.bhumi_missing_layers ? `<b>Layer belum ditemukan:</b> ${escapeHtml(properties.bhumi_missing_layers)}<br>` : ""}
      ${properties.big_query_errors ? `<b>Endpoint data:</b> ${escapeHtml(properties.big_query_errors)}<br>` : ""}
      ${properties.bhumi_observation_layer_counts ? `<b>Observasi per layer:</b> ${escapeHtml(properties.bhumi_observation_layer_counts)}` : ""}
    </div>
    <div style="margin-top:6px;font-size:10px;color:#64748b;">Index Potensi Area: <b>${formatSesNumber(properties.area_potential_index)}%</b> · Coverage data: <b>${formatSesNumber(properties.area_potential_data_coverage)}%</b></div>
  </div>`;
}

function enrichSesColorMetrics(features = []) {
  const values = features.map((feature) => Number(feature.properties?.ses_index)).filter(Number.isFinite);
  const low = percentileValue(values, 0.05);
  const highRaw = percentileValue(values, 0.95);
  const high = highRaw != null && highRaw > low ? highRaw : Math.max(...values, low || 0);
  return features.map((feature) => {
    const value = Number(feature.properties?.ses_index);
    const score = Number.isFinite(value) && low != null
      ? (high > low ? Math.max(0, Math.min(100, ((value - low) / (high - low)) * 100)) : 50)
      : null;
    return {
      ...feature,
      properties: {
        ...(feature.properties || {}),
        ses_color_score: score == null ? null : Math.round(score * 10) / 10,
      },
    };
  });
}

function renderSesProxyLayer(features = []) {
  const mbMap = getMaplibreMap();
  if (!mbMap) {
    if (features.length) waitForMap(() => renderSesProxyLayer(features));
    return;
  }

  try {
    if (mbMap.getLayer("ses-proxy-fill")) mbMap.removeLayer("ses-proxy-fill");
    if (mbMap.getLayer("ses-proxy-outline")) mbMap.removeLayer("ses-proxy-outline");
    if (mbMap.getSource("ses-proxy-source")) mbMap.removeSource("ses-proxy-source");
  } catch (error) {}

  if (!features.length) return;

  const colorFeatures = enrichSesColorMetrics(features);
  mbMap.addSource("ses-proxy-source", {
    type: "geojson",
    data: { type: "FeatureCollection", features: colorFeatures },
  });
  mbMap.addLayer({
    id: "ses-proxy-fill",
    type: "fill",
    source: "ses-proxy-source",
    paint: {
      // Skala konsisten: nilai terendah biru, nilai tertinggi merah.
      // Data tanpa skor tidak boleh dianggap sebagai nilai 50 (kuning).
      "fill-color": [
        "case",
        ["<", ["coalesce", ["get", "ses_color_score"], -1], 0], "#64748b",
        ["interpolate", ["linear"], ["get", "ses_color_score"],
          0, "#2563eb",
          25, "#60a5fa",
          50, "#facc15",
          75, "#f97316",
          100, "#dc2626",
        ],
      ],
      "fill-opacity": 0.78,
    },
    layout: { visibility: sesProxyVisible ? "visible" : "none" },
  });
  mbMap.addLayer({
    id: "ses-proxy-outline",
    type: "line",
    source: "ses-proxy-source",
    paint: { "line-color": "#111827", "line-width": 1.8, "line-opacity": 0.95 },
    layout: { visibility: sesProxyVisible ? "visible" : "none" },
  });

  if (!sesProxyEventsBound) {
    mbMap.on("click", "ses-proxy-fill", (event) => {
      const p = event.features?.[0]?.properties || {};
      const html = `
        <div style="font-family:system-ui;font-size:11px;line-height:1.5;min-width:205px;">
          <strong style="color:#10b981;">${p.polygon_type === "ses_analysis_hexagon" ? "SES Grid Hexagon" : "SES Proxy Polygon"}</strong><br>
          <b>${escapeHtml(p.nama_kel || p.nama_kec || "-")}</b><br>
          <span style="color:#64748b;">${escapeHtml([p.nama_kec, p.nama_kab].filter(Boolean).join(", "))}</span>
          <div style="border-top:1px solid #cbd5e1;margin-top:5px;padding-top:5px;">
            <div><b>Index relatif:</b> ${formatSesNumber(p.ses_index)}</div>
            <div><b>Kelas:</b> ${escapeHtml(p.ses_class || "-")} — ${escapeHtml(p.ses_class_label || "-")}</div>
            <div><b>Confidence:</b> ${formatSesNumber(p.ses_confidence, 0)}%</div>
            <div><b>Coverage:</b> ${formatSesNumber(p.ses_data_coverage)}%</div>
            <div><b>Potensi area:</b> ${formatSesNumber(p.area_potential_index)}% · ${escapeHtml(p.area_potential_class || "-")}</div>
          </div>
          <div style="border-top:1px solid #cbd5e1;margin-top:5px;padding-top:5px;color:#475569;">
            Ukuran KK: ${formatSesNumber(p.ses_household_size)} orang<br>
            Proporsi usia 0–14: ${formatSesNumber(p.ses_child_share)}%<br>
            Proxy kelahiran: ${formatSesNumber(p.ses_birth_rate_proxy)} / 1.000
          </div>
          ${buildSesComponentPopupHtml(p)}
          ${buildAreaPotentialExplanationHtml(p)}
          <div style="margin-top:6px;color:#64748b;font-size:10px;">
            Sumber: ${escapeHtml(p.demographic_source_url || p.ses_source || "Dukcapil")}
            <br>Periode: ${escapeHtml(p.demographic_reference_period || "Mengikuti periode sumber")}
            <br>Ekonomi: ${escapeHtml(p.economic_indicator_note || "Belum tersedia pada layer sumber")}
          </div>
          <div style="margin-top:6px;color:#64748b;font-size:10px;">${escapeHtml(p.ses_note || "Proxy demografi")}</div>
        </div>`;
      if (typeof window.showCenteredMapInfo === "function") {
        window.showCenteredMapInfo(`<div class="ses-centered-popup-content">${html}</div>`);
      } else {
        new maplibregl.Popup({ maxWidth: 290, closeOnClick: true }).setLngLat(event.lngLat).setHTML(html).addTo(mbMap);
      }
    });
    mbMap.on("mouseenter", "ses-proxy-fill", () => { mbMap.getCanvas().style.cursor = "pointer"; });
    mbMap.on("mouseleave", "ses-proxy-fill", () => { mbMap.getCanvas().style.cursor = ""; });
    sesProxyEventsBound = true;
  }

  try {
    mbMap.moveLayer("ses-proxy-fill");
    mbMap.moveLayer("ses-proxy-outline");
  } catch (error) {}
}

async function calculateSesHexagonGrid() {
  const sourceFeatures = Array.isArray(demographyData) && demographyData.length
    ? demographyData
    : allDemographyFeatures;
  if (!sourceFeatures.length) {
    if (sesProxyStatusEl) sesProxyStatusEl.textContent = "Muat polygon sumber dahulu";
    return;
  }

  if (sesProxyStatusEl) sesProxyStatusEl.textContent = "Membangun grid...";
  try {
    // Grid SES harus mengikuti polygon Dukcapil yang sedang dipilih.
    // Jangan memakai koordinat input/pusat peta karena keduanya bisa berada
    // di lokasi lain dan menghasilkan sel grid tanpa polygon sumber.
    const response = await fetch(`${API_BASE}/api/ses/grid`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        features: sourceFeatures,
        cellSizeM: SES_GRID_CELL_SIZE_M,
        coverageRadiusM: SES_GRID_RADIUS_M,
      }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    if (payload.meta?.error) throw new Error(payload.meta.error);

    sesProxyData = payload.features || [];
    sesProxyVisible = true;
    renderSesProxyLayer(sesProxyData);
    setSesGridControlState(sesProxyData.length > 0, sesProxyData.length > 0);
    if (sesProxyLegendEl) sesProxyLegendEl.classList.remove("hidden");
    if (sesProxyStatusEl) {
      const cellSizeKm = Math.round((payload.meta?.cell_size_m || SES_GRID_CELL_SIZE_M) / 1000);
      const widthKm = Math.max(1, Math.round((payload.meta?.coverage_width_m || 0) / 1000));
      const heightKm = Math.max(1, Math.round((payload.meta?.coverage_height_m || 0) / 1000));
      const sourceCount = Number(payload.meta?.source_features || sourceFeatures.length || 0);
      sesProxyStatusEl.textContent = sesProxyData.length
        ? `${sesProxyData.length} hexagon · sel ${cellSizeKm} km · sumber ${sourceCount} polygon · wilayah ${widthKm}×${heightKm} km`
        : `0 hexagon · sel ${cellSizeKm} km · sumber ${sourceCount} polygon · tidak ada polygon sumber beririsan`;
    }
  } catch (error) {
    setSesGridControlState(true, false);
    if (sesProxyStatusEl) sesProxyStatusEl.textContent = "Error: " + error.message;
  }
}

function showDemographyInfo(props) {
  function setTxt(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }
  setTxt("demo-info-title", props.nama_kel || props.nama_kec || "—");
  setTxt("demo-info-sub", `${props.nama_kec || ""}, ${props.nama_kab || ""}, ${props.nama_prop || ""}`);
  setTxt("demo-info-pop", formatDemoNum(props.jumlah_penduduk));
  setTxt("demo-info-kk", formatDemoNum(props.jumlah_kk));
  setTxt("demo-info-gender", `${formatDemoNum(props.pria)} / ${formatDemoNum(props.wanita)}`);
  setTxt("demo-info-u0", formatDemoNum(props.u0));
  setTxt("demo-info-u5", formatDemoNum(props.u5));
  setTxt("demo-info-u10", formatDemoNum(props.u10));
  setTxt("demo-info-lhr2021", formatDemoNum(props.lhr_2021));
  setTxt("demo-info-lhr2022", formatDemoNum(props.lhr_2022));
  setTxt("demo-info-lhr2023", formatDemoNum(props.lhr_2023));
  setTxt("demo-info-lhr2024", formatDemoNum(props.lhr_2024));
  setTxt("demo-info-early", formatDemoNum(props.total_anak));
  if (demographyInfoPanel) demographyInfoPanel.classList.remove("hidden");
}

function updateDemographyStats(features) {
  let totalAnak = 0;
  features.forEach(f => { totalAnak += f.properties.total_anak || 0; });
  if (demoCountEl) demoCountEl.textContent = features.length;
  if (demoKidsEl) demoKidsEl.textContent = formatDemoNum(totalAnak);
}

// ── Kota + Kecamatan Checklist (3-level hierarchy) ──
const kotaChecklistEl = document.getElementById("kota-checklist");
const kotaSelectAllEl = document.getElementById("kota-select-all");
const kotaDeselectAllEl = document.getElementById("kota-deselect-all");
const kecamatanChecklistEl = document.getElementById("kecamatan-checklist");
const kecSelectAllEl = document.getElementById("kec-select-all");
const kecDeselectAllEl = document.getElementById("kec-deselect-all");
const addProvinceBtnEl = document.getElementById("demo-add-province");
const loadedProvincesEl = document.getElementById("loaded-provinces");
const demoLevelEl = document.getElementById("demo-level-select");
function getDemoLevel() { return demoLevelEl ? demoLevelEl.value : "kelurahan"; }

// ── Render loaded province tags ──
function renderLoadedProvinceTags() {
  if (!loadedProvincesEl) return;
  loadedProvincesEl.innerHTML = "";
  if (loadedProvinces.size === 0) {
    loadedProvincesEl.style.display = "none";
    return;
  }
  loadedProvincesEl.style.display = "";
  loadedProvinces.forEach(prov => {
    const tag = document.createElement("span");
    tag.className = "loaded-province-tag";
    tag.innerHTML = `${escapeHtml(prov)} <button class="tag-remove" data-prov="${escapeAttribute(prov)}" title="Hapus ${escapeHtml(prov)}">✕</button>`;
    tag.querySelector(".tag-remove").addEventListener("click", () => {
      removeProvince(prov);
    });
    loadedProvincesEl.appendChild(tag);
  });
}

// ── Add a province to the master list ──
let skipToggleHandler = false;
async function addProvince(province) {
  if (!province) return;
  if (loadedProvinces.has(province)) {
    if (demographyStatusEl) demographyStatusEl.textContent = "Sudah dimuat";
    return;
  }

  if (demographyStatusEl) demographyStatusEl.textContent = `Memuat ${province}...`;

  // Cancel previous request
  if (demographyAbortController) {
    demographyAbortController.abort();
  }
  const controller = new AbortController();
  demographyAbortController = controller;

  try {
    let demographicMetricsUnavailable = false;
    const response = await fetch(`${API_BASE}/api/demography-polygons?province=${encodeURIComponent(province)}&level=${getDemoLevel()}&limit=5000`, {
      signal: controller.signal,
    });
    let data = await response.json().catch(() => ({}));
    // The server may return a local GeoJSON fallback when its outbound
    // request is blocked. That fallback has boundaries but not the detailed
    // Dukcapil age, birth, and growth fields needed for the color score.
    if (!response.ok || data.error || data.meta?.source === "local_geojson_fallback") {
      try {
        const directData = await fetchDukcapilPolygonsDirect(province, getDemoLevel());
        if (directData.features?.length) data = directData;
      } catch (directError) {
        if (!response.ok || data.error) {
          throw new Error(`Data Dukcapil belum dapat dimuat untuk ${province}. Pastikan koneksi Dukcapil tersedia lalu coba lagi.`);
        }
        // Keep the local boundary fallback, but make its missing metrics
        // explicit in the status instead of presenting it as a low score.
        demographicMetricsUnavailable = true;
      }
    }
    if (data.error) throw new Error(data.error);
    if (controller.signal.aborted) return;

    const features = data.features || [];
    if (features.length === 0) {
      if (demographyStatusEl) demographyStatusEl.textContent = "Tidak ada data";
      return;
    }

    // Add to master list
    const hadDemographyFeatures = allDemographyFeatures.length > 0;
    loadedProvinces.add(province);
    allDemographyFeatures = allDemographyFeatures.concat(features);

    // Checklist keys must use the same composite format as filterAndRenderDemography.
    // The previous version stored only the kabupaten/kecamatan name, which made
    // the filter return zero features for a freshly loaded province.
    const isKelurahan = getDemoLevel() === "kelurahan";
    features.forEach((feature) => {
      const props = feature.properties || {};
      const provinceKey = props.nama_prop || province;
      const kabupatenKey = props.nama_kab || "";
      const kecamatanKey = props.nama_kec || "";
      const kelurahanKey = props.nama_kel || "";
      if (kecamatanKey) {
        selectedKecamatan.add(isKelurahan
          ? `${provinceKey}||${kabupatenKey}||${kecamatanKey}||${kelurahanKey}`
          : `${provinceKey}||${kabupatenKey}||${kecamatanKey}`);
      }
    });

    rebuildChecklists();
    filterAndRenderDemography();
    if (!hadDemographyFeatures && demographyData.length) {
      fitMapToDemographyFeatures(demographyData);
    }
    renderLoadedProvinceTags();

    if (demographyStatusEl) demographyStatusEl.textContent = demographicMetricsUnavailable
      ? "Aktif; detail demografi belum tersedia"
      : "Aktif";
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error("DEMOGRAPHY: Gagal memuat polygon:", error.message);
    if (allDemographyFeatures.length) {
      rebuildChecklists();
      filterAndRenderDemography();
      if (demographyStatusEl) demographyStatusEl.textContent = "Sebagian data tampil; wilayah baru gagal dimuat";
    } else if (demographyStatusEl) {
      demographyStatusEl.textContent = `Data wilayah belum dapat dimuat: ${error.message || "gagal memuat data"}`;
    }
  }
}

// ── Remove a province from the master list ──
function removeProvince(province) {
  loadedProvinces.delete(province);
  const isJabodetabek = province === "JABODETABEK";
  const jabodetabekProvinces = new Set(["DKI JAKARTA", "JAWA BARAT", "BANTEN"]);
  allDemographyFeatures = allDemographyFeatures.filter(f => {
    const featureProvince = f.properties.nama_prop;
    return isJabodetabek
      ? !jabodetabekProvinces.has(featureProvince)
      : featureProvince !== province;
  });

  // Rebuild all selected sets from remaining features
  const remainingKotaKeys = new Set(allDemographyFeatures.map(f => `${f.properties.nama_prop}||${f.properties.nama_kab}`));
  const remainingKecKeys = new Set(allDemographyFeatures.map(f => `${f.properties.nama_prop}||${f.properties.nama_kab}||${f.properties.nama_kec}`));
  selectedKota.forEach(k => { if (!remainingKotaKeys.has(k)) selectedKota.delete(k); });
  selectedKecamatan.forEach(k => {
    // Check both kec and kel keys
    const parts = k.split("||");
    if (parts.length === 4) {
      // kelurahan key — check if kelurahan still exists
      if (!allDemographyFeatures.some(f => `${f.properties.nama_prop}||${f.properties.nama_kab}||${f.properties.nama_kec}||${f.properties.nama_kel}` === k)) {
        selectedKecamatan.delete(k);
      }
    } else {
      if (!remainingKecKeys.has(k)) selectedKecamatan.delete(k);
    }
  });

  if (loadedProvinces.size === 0) {
    demographyCurrentProvince = "";
    demographyData = [];
    renderDemographyLayer([]);
    updateDemographyStats([]);
    updateSesLayerPanel(false);
  } else {
    rebuildChecklists();
    filterAndRenderDemography();
  }
  renderLoadedProvinceTags();
}

// ── Build checklists from accumulated features ──
function rebuildChecklists() {
  buildKotaChecklist();
  rebuildKecamatanFromKota();
}

// Build unique kota list from all features
function buildKotaChecklist() {
  if (!kotaChecklistEl) return;
  kotaChecklistEl.innerHTML = "";

  const kotaMap = new Map();
  allDemographyFeatures.forEach(f => {
    const key = `${f.properties.nama_prop}||${f.properties.nama_kab}`;
    const name = f.properties.nama_kab || "Tidak diketahui";
    const prov = f.properties.nama_prop || "";
    if (!kotaMap.has(key)) {
      kotaMap.set(key, { key, name, prov, kids: 0, kecamatan: new Set() });
    }
    const entry = kotaMap.get(key);
    entry.kids += f.properties.total_anak || 0;
    entry.kecamatan.add(f.properties.nama_kec || "");
  });

  // Group by province
  const byProv = new Map();
  Array.from(kotaMap.values()).forEach(kota => {
    if (!byProv.has(kota.prov)) byProv.set(kota.prov, []);
    byProv.get(kota.prov).push(kota);
  });

  if (kotaMap.size === 0) {
    kotaChecklistEl.innerHTML = `<div class="kec-empty">Tambah provinsi terlebih dahulu</div>`;
    return;
  }

  // Render grouped by province
  const sortedProvs = Array.from(byProv.keys()).sort();
  sortedProvs.forEach(prov => {
    const group = byProv.get(prov).sort((a, b) => b.kids - a.kids);

    // Province header
    const header = document.createElement("div");
    header.className = "kec-province-header";
    header.textContent = prov;
    kotaChecklistEl.appendChild(header);

    group.forEach(kota => {
      const item = document.createElement("label");
      item.className = "kec-item";
      const checked = kotaFilterTouched && selectedKota.has(kota.key) ? "checked" : "";
      item.innerHTML = `
        <input type="checkbox" ${checked} data-kota="${escapeAttribute(kota.key)}">
        <span>${escapeHtml(kota.name)}</span>
        <span class="kec-kids">${kota.kecamatan.size} kec · ${formatDemoNum(kota.kids)}</span>
      `;
      const checkbox = item.querySelector("input");
      checkbox.addEventListener("change", () => {
        kotaFilterTouched = true;
        if (checkbox.checked) {
          selectedKota.add(kota.key);
        } else {
          selectedKota.delete(kota.key);
        }
        rebuildKecamatanFromKota();
        filterAndRenderDemography();
      });
      kotaChecklistEl.appendChild(item);
    });
  });
}

// Rebuild kecamatan/kelurahan checklist based on selected kota
function rebuildKecamatanFromKota() {
  if (!kecamatanChecklistEl) return;
  kecamatanChecklistEl.innerHTML = "";

  const level = getDemoLevel();
  const isKelurahan = level === "kelurahan";
  const labelEl = kecamatanChecklistEl.closest(".kecamatan-checklist-wrap")?.querySelector(".demo-province-label");
  if (labelEl) labelEl.textContent = isKelurahan ? "Kelurahan:" : "Kecamatan:";

  const featuresInKota = allDemographyFeatures.filter(f => {
    const kotaKey = `${f.properties.nama_prop}||${f.properties.nama_kab}`;
    return !kotaFilterTouched || selectedKota.has(kotaKey);
  });

  // Build item map based on level
  const itemMap = new Map();
  featuresInKota.forEach(f => {
    const prov = f.properties.nama_prop || "";
    const kab = f.properties.nama_kab || "";
    const kec = f.properties.nama_kec || "";
    const kel = f.properties.nama_kel || "";

    let key, name, groupKey;
    if (isKelurahan) {
      key = `${prov}||${kab}||${kec}||${kel}`;
      name = kel || "Tidak diketahui";
      groupKey = `${prov}||${kab}||${kec}`;
    } else {
      key = `${prov}||${kab}||${kec}`;
      name = kec || "Tidak diketahui";
      groupKey = `${prov}||${kab}`;
    }

    if (!itemMap.has(key)) {
      itemMap.set(key, { key, name, groupKey, kab, kec, prov, kids: 0 });
    }
    itemMap.get(key).kids += f.properties.total_anak || 0;
  });

  // Group items
  const byGroup = new Map();
  Array.from(itemMap.values()).forEach(item => {
    if (!byGroup.has(item.groupKey)) byGroup.set(item.groupKey, { groupKey: item.groupKey, kab: item.kab, kec: item.kec, prov: item.prov, items: [] });
    byGroup.get(item.groupKey).items.push(item);
  });

  if (itemMap.size === 0) {
    kecamatanChecklistEl.innerHTML = `<div class="kec-empty">Pilih kota terlebih dahulu</div>`;
    return;
  }

  // Render grouped
  const sortedGroups = Array.from(byGroup.values()).sort((a, b) => a.prov.localeCompare(b.prov) || a.kab.localeCompare(b.kab) || (a.kec || "").localeCompare(b.kec || ""));
  sortedGroups.forEach(group => {
    group.items.sort((a, b) => b.kids - a.kids);

    const header = document.createElement("div");
    header.className = "kec-province-header";
    header.textContent = isKelurahan ? `${group.kab} — ${group.kec}` : `${group.kab}`;
    kecamatanChecklistEl.appendChild(header);

    group.items.forEach(item => {
      const el = document.createElement("label");
      el.className = "kec-item";
      const dataAttr = isKelurahan ? `data-kec="${escapeAttribute(item.key)}"` : `data-kec="${escapeAttribute(item.key)}"`;
      const checked = selectedKecamatan.has(item.key) ? "checked" : "";
      el.innerHTML = `
        <input type="checkbox" ${checked} ${dataAttr}>
        <span>${escapeHtml(item.name)}</span>
        <span class="kec-kids">${formatDemoNum(item.kids)} anak</span>
      `;
      const checkbox = el.querySelector("input");
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) {
          selectedKecamatan.add(item.key);
        } else {
          selectedKecamatan.delete(item.key);
        }
        filterAndRenderDemography();
      });
      kecamatanChecklistEl.appendChild(el);
    });
  });
}

function filterAndRenderDemography() {
  if (!allDemographyFeatures.length) {
    demographyData = [];
    renderDemographyLayer([]);
    updateDemographyStats([]);
    updateSesLayerPanel(false);
    if (sesProxyVisible || sesProxyData.length) {
      sesProxyData = [];
      sesProxyVisible = false;
      renderSesProxyLayer([]);
      if (sesProxyStatusEl) sesProxyStatusEl.textContent = "Belum dihitung";
    }
    return;
  }

  const level = getDemoLevel();
  const isKelurahan = level === "kelurahan";

  const filtered = allDemographyFeatures.filter(f => {
    const kotaKey = `${f.properties.nama_prop}||${f.properties.nama_kab}`;
    if (kotaFilterTouched && !selectedKota.has(kotaKey)) return false;

    if (isKelurahan) {
      const kelKey = `${f.properties.nama_prop}||${f.properties.nama_kab}||${f.properties.nama_kec}||${f.properties.nama_kel}`;
      return selectedKecamatan.has(kelKey);
    } else {
      const kecKey = `${f.properties.nama_prop}||${f.properties.nama_kab}||${f.properties.nama_kec}`;
      return selectedKecamatan.has(kecKey);
    }
  });

  demographyData = filtered;
  renderDemographyLayer(filtered);
  updateDemographyStats(filtered);
  updateSesLayerPanel(filtered.length > 0);

  // Keep the layer visible when selections were restored or changed while the
  // checkbox was off. The user has already selected demographic areas, so the
  // map should immediately show the resulting polygons.
  if (filtered.length > 0 && !demographyVisible && demographyToggleEl) {
    skipToggleHandler = true;
    demographyToggleEl.checked = true;
    demographyVisible = true;
    skipToggleHandler = false;
    renderDemographyLayer(filtered);
  }

  // SES is calculated against the selected comparison universe. If the user
  // changes the polygon checklist afterwards, keep only matching results and
  // ask for recalculation when new polygons are introduced.
  if (sesProxyVisible || sesProxyData.length) {
    sesProxyData = [];
    sesProxyVisible = false;
    renderSesProxyLayer([]);
    setSesGridControlState(false, false);
    if (sesProxyStatusEl) sesProxyStatusEl.textContent = "Pilihan berubah · buat ulang grid SES";
  }
}

// ── Tambah Provinsi button ──
if (addProvinceBtnEl) {
  addProvinceBtnEl.addEventListener("click", () => {
    const province = demoProvinceEl ? demoProvinceEl.value : "";
    if (!province) return;
    demographyUserSelected = true;
    if (!demographyVisible && demographyToggleEl) {
      skipToggleHandler = true;
      demographyToggleEl.checked = true;
      demographyVisible = true;
      skipToggleHandler = false;
    }
    addProvince(province);
  });
}

// ── Kota select all / deselect all ──
if (kotaSelectAllEl) {
  kotaSelectAllEl.addEventListener("click", () => {
    if (!kotaChecklistEl) return;
    kotaChecklistEl.querySelectorAll("input[type=checkbox]").forEach(cb => {
      cb.checked = true;
      selectedKota.add(cb.dataset.kota);
    });
    kotaFilterTouched = true;
    rebuildKecamatanFromKota();
    filterAndRenderDemography();
  });
}

if (kotaDeselectAllEl) {
  kotaDeselectAllEl.addEventListener("click", () => {
    if (!kotaChecklistEl) return;
    kotaChecklistEl.querySelectorAll("input[type=checkbox]").forEach(cb => {
      cb.checked = false;
      selectedKota.delete(cb.dataset.kota);
    });
    kotaFilterTouched = true;
    rebuildKecamatanFromKota();
    filterAndRenderDemography();
  });
}

// ── Kecamatan select all / deselect all ──
if (kecSelectAllEl) {
  kecSelectAllEl.addEventListener("click", () => {
    if (!kecamatanChecklistEl) return;
    kecamatanChecklistEl.querySelectorAll("input[type=checkbox]").forEach(cb => {
      cb.checked = true;
      selectedKecamatan.add(cb.dataset.kec);
    });
    filterAndRenderDemography();
  });
}

if (kecDeselectAllEl) {
  kecDeselectAllEl.addEventListener("click", () => {
    if (!kecamatanChecklistEl) return;
    kecamatanChecklistEl.querySelectorAll("input[type=checkbox]").forEach(cb => {
      cb.checked = false;
      selectedKecamatan.delete(cb.dataset.kec);
    });
    filterAndRenderDemography();
  });
}

if (demoLevelEl) {
  demoLevelEl.addEventListener("change", () => {
    // Clear selections and rebuild when level changes
    selectedKecamatan.clear();
    kotaFilterTouched = false;
    sesProxyData = [];
    sesProxyVisible = false;
    renderSesProxyLayer([]);
    setSesGridControlState(false, false);
    if (sesProxyStatusEl) sesProxyStatusEl.textContent = "Level berubah · hitung ulang";
    if (allDemographyFeatures.length > 0) {
      rebuildChecklists();
      filterAndRenderDemography();
    }
  });
}

if (demographyToggleEl) {
  demographyToggleEl.addEventListener("change", () => {
    if (skipToggleHandler) return;
    demographyVisible = demographyToggleEl.checked;
    demographyUserSelected = false;
    if (demographyVisible) {
      // Auto-detect province from map center
      const mbMap = getMaplibreMap();
      const center = mbMap ? mbMap.getCenter() : null;
      const detected = center ? getProvinceFromCoords(center.lat, center.lng) : undefined;
      if (detected && demoProvinceEl) {
        demoProvinceEl.value = detected;
      }
      if (Array.isArray(demographyData) && demographyData.length) {
        renderDemographyLayer(demographyData);
      } else {
        loadDemographyPolygons(detected || undefined);
      }
    } else {
      const mbMap = getMaplibreMap();
      if (mbMap) {
        try {
          mbMap.setLayoutProperty('demography-fill', 'visibility', 'none');
          mbMap.setLayoutProperty('demography-outline', 'visibility', 'none');
        } catch (e) {}
      }
      demographyInfoPanel.classList.add("hidden");
    }
  });
}

if (sesGridToggleEl) {
  sesGridToggleEl.addEventListener("change", () => {
    if (!sesGridToggleEl.checked) {
      setSesProxyVisibility(false);
      return;
    }
    if (sesProxyData.length) {
      setSesProxyVisibility(true);
      return;
    }
    calculateSesHexagonGrid();
  });
}

if (demoProvinceEl) {
  demoProvinceEl.addEventListener("change", () => {
    demographyUserSelected = true;
    if (demographyVisible) {
      loadDemographyPolygons(demoProvinceEl.value, { force: true });
    }
  });
}

if (demoInfoCloseEl) {
  demoInfoCloseEl.addEventListener("click", () => {
    demographyInfoPanel.classList.add("hidden");
  });
}

// Auto-detect province when map is moved
let demographyMoveTimer = null;
waitForMap((mbMap) => {
  mbMap.on("moveend", () => {
    if (!demographyVisible) return;
    // Skip auto-detect if user explicitly selected a province via dropdown
    if (demographyUserSelected) return;
    clearTimeout(demographyMoveTimer);
    demographyMoveTimer = setTimeout(() => {
      if (demographyUserSelected) return;
      const center = mbMap.getCenter();
      const detected = getProvinceFromCoords(center.lat, center.lng);
      if (detected && detected !== demographyCurrentProvince) {
        if (demoProvinceEl) demoProvinceEl.value = detected;
        loadDemographyPolygons(detected);
      }
    }, 500);
  });
});

// ── Cek Coordinates Button ──
const cekCoordinatesBtn = document.getElementById("cek-coordinates");
if (cekCoordinatesBtn) {
  cekCoordinatesBtn.addEventListener("click", () => {
    try {
      const { lat, lon } = parseCoordinates(coordinatesInput.value);
      // Simpan dalam format konsisten agar tombol Analisa memakai titik yang sama.
      coordinatesInput.value = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
      coordinatesInput.setCustomValidity("");
      ensureMapLayers();
      const mbMap = getMaplibreMap();
      if (!mbMap) {
        setStatus("Peta masih dimuat. Koordinat sudah valid; tunggu sebentar lalu klik Cek lagi.", true);
        return;
      }
      mbMap.setCenter([lon, lat]);
      mbMap.setZoom(15);
      if (window.updateRadiusCircle) {
        window.updateRadiusCircle(lat, lon, 3);
      } else {
        addRadiusCircleLocal(lat, lon, 3);
      }
      setStatus(`Peta dipindah ke ${lat.toFixed(5)}, ${lon.toFixed(5)}.`);
      appendActivityLog(`Peta dipindah ke koordinat ${lat.toFixed(5)}, ${lon.toFixed(5)}.`, "success");
    } catch (error) {
      coordinatesInput.setCustomValidity(error.message || "Koordinat tidak valid.");
      coordinatesInput.reportValidity();
      setStatus(error.message || "Format koordinat tidak valid.", true);
    }
  });
}

// ── Demo Search: Filter Kota/Kab Checklist ──
const demoSearchInput = document.getElementById("demo-search-input");
const demoSearchBtn = document.getElementById("demo-search-btn");

function filterKecamatanChecklist(query) {
  const kotaEl = document.getElementById("kota-checklist");
  if (!kotaEl) return;
  const items = kotaEl.querySelectorAll(".kec-item");
  const q = (query || "").toLowerCase().trim();
  items.forEach((item) => {
    const name = (item.textContent || "").toLowerCase();
    item.style.display = !q || name.includes(q) ? "" : "none";
  });
}

if (demoSearchInput) {
  let filterTimer = null;
  demoSearchInput.addEventListener("input", () => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      filterKecamatanChecklist(demoSearchInput.value);
    }, 200);
  });
  demoSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      filterKecamatanChecklist(demoSearchInput.value);
    }
  });
}

if (demoSearchBtn) {
  demoSearchBtn.addEventListener("click", () => {
    filterKecamatanChecklist(demoSearchInput ? demoSearchInput.value : "");
  });
}

// ==================== REKOMENDASI AREA / SES ====================
const recommendationProvinceToggleEl = document.getElementById("recommendation-province-toggle");
const recommendationProvinceMenuEl = document.getElementById("recommendation-province-menu");
const recommendationProvinceChecklistEl = document.getElementById("recommendation-province-checklist");
const recommendationProvinceSearchEl = document.getElementById("recommendation-province-search");
const recommendationCityToggleEl = document.getElementById("recommendation-city-toggle");
const recommendationCityMenuEl = document.getElementById("recommendation-city-menu");
const recommendationCitySearchEl = document.getElementById("recommendation-city-search");
const recommendationCityChecklistEl = document.getElementById("recommendation-city-checklist");
const recommendationKecamatanToggleEl = document.getElementById("recommendation-kecamatan-toggle");
const recommendationKecamatanMenuEl = document.getElementById("recommendation-kecamatan-menu");
const recommendationKecamatanSearchEl = document.getElementById("recommendation-kecamatan-search");
const recommendationKecamatanChecklistEl = document.getElementById("recommendation-kecamatan-checklist");
const recommendationKecamatanSelectAllEl = document.getElementById("recommendation-kecamatan-select-all");
const recommendationKecamatanDeselectAllEl = document.getElementById("recommendation-kecamatan-deselect-all");
const recommendationCalculateEl = document.getElementById("recommendation-calculate");
const recommendationStatusEl = document.getElementById("recommendation-status");
const recommendationComponentsEl = document.getElementById("recommendation-components");
const recommendationResultEl = document.getElementById("recommendation-result");
const sesMapLoadingEl = document.getElementById("ses-map-loading");
const sesMapLoadingTitleEl = document.getElementById("ses-map-loading-title");
const sesMapLoadingTextEl = document.getElementById("ses-map-loading-text");
const sesMapLoadingProgressEl = document.getElementById("ses-map-loading-progress");
let recommendationFeatures = [];
let recommendationSelectionRequestId = 0;
let recommendationCityOptions = [];
let recommendationSelectedProvinces = new Set();
let recommendationKecamatanOptions = [];
let recommendationSelectedKecamatan = new Set();

function setRecommendationStatus(message, loading = false) {
  if (!recommendationStatusEl) return;
  recommendationStatusEl.textContent = message;
  recommendationStatusEl.classList.toggle("is-loading", loading);
}

function setSesMapLoading(visible, title = "Menghitung SES...", text = "Sedang menghitung data demografi dan menyiapkan hexagon.") {
  if (!sesMapLoadingEl) return;
  sesMapLoadingEl.classList.toggle("hidden", !visible);
  sesMapLoadingEl.setAttribute("aria-hidden", visible ? "false" : "true");
  if (sesMapLoadingTitleEl) sesMapLoadingTitleEl.textContent = title;
  if (sesMapLoadingTextEl) sesMapLoadingTextEl.textContent = text;
  if (!visible && sesMapLoadingProgressEl) {
    sesMapLoadingProgressEl.textContent = "";
    sesMapLoadingProgressEl.classList.add("hidden");
  }
}

function setSesMapLoadingProgress(message) {
  if (!sesMapLoadingProgressEl) return;
  sesMapLoadingProgressEl.textContent = message || "";
  sesMapLoadingProgressEl.classList.toggle("hidden", !message);
}

function recommendationSelectedFeatures() {
  if (!recommendationSelectedKecamatan.size) return [];
  return recommendationFeatures.filter((feature) => recommendationSelectedKecamatan.has(recommendationKecamatanKey(feature)));
}

function recommendationKecamatanKey(feature) {
  const properties = feature?.properties || {};
  return [
    properties.nama_prop || properties.province || "",
    properties.nama_kab || properties.KABKOT || properties.kabupaten_kota || "",
    properties.nama_kec || properties.KECAMATAN || properties.kecamatan || "",
  ].map(normalizeDemographyCityName).join("||");
}

function updateRecommendationKecamatanToggle() {
  if (!recommendationKecamatanToggleEl) return;
  const count = recommendationSelectedKecamatan.size;
  recommendationKecamatanToggleEl.textContent = count ? `${count} kecamatan dipilih` : "Pilih kecamatan...";
}

function renderRecommendationKecamatanOptions() {
  if (!recommendationKecamatanChecklistEl) return;
  if (!recommendationKecamatanOptions.length) {
    recommendationKecamatanChecklistEl.innerHTML = `<div class="recommendation-city-loading">Pilih kota/kabupaten terlebih dahulu...</div>`;
    if (recommendationKecamatanToggleEl) recommendationKecamatanToggleEl.disabled = true;
    updateRecommendationKecamatanToggle();
    return;
  }
  if (recommendationKecamatanToggleEl) recommendationKecamatanToggleEl.disabled = false;
  if (recommendationKecamatanSelectAllEl) {
    recommendationKecamatanSelectAllEl.checked = recommendationSelectedKecamatan.size === recommendationKecamatanOptions.length;
  }
  recommendationKecamatanChecklistEl.innerHTML = recommendationKecamatanOptions.map((item) => `
    <label class="recommendation-city-item">
      <input type="checkbox" value="${escapeAttribute(item.key)}"${recommendationSelectedKecamatan.has(item.key) ? " checked" : ""}>
      <span>${escapeHtml(item.name)} <small>(${escapeHtml(item.city)})</small></span>
    </label>`).join("");
  recommendationKecamatanChecklistEl.querySelectorAll("input").forEach((input) => input.addEventListener("change", () => {
    if (input.checked) recommendationSelectedKecamatan.add(input.value);
    else recommendationSelectedKecamatan.delete(input.value);
    updateRecommendationKecamatanToggle();
    if (recommendationCalculateEl) recommendationCalculateEl.disabled = !recommendationSelectedFeatures().length;
    setRecommendationStatus(recommendationSelectedKecamatan.size ? `${recommendationSelectedKecamatan.size} kecamatan dipilih.` : "Pilih minimal satu kecamatan.");
  }));
  updateRecommendationKecamatanToggle();
  filterRecommendationChecklist(recommendationKecamatanChecklistEl, recommendationKecamatanSearchEl?.value || "");
}

function rebuildRecommendationKecamatanOptions() {
  const seen = new Map();
  recommendationFeatures.forEach((feature) => {
    const properties = feature?.properties || {};
    const name = String(properties.nama_kec || properties.KECAMATAN || properties.kecamatan || "").trim();
    if (!name) return;
    const key = recommendationKecamatanKey(feature);
    if (!seen.has(key)) {
      seen.set(key, {
        key,
        name,
        city: String(properties.nama_kab || properties.KABKOT || properties.kabupaten_kota || "").trim(),
      });
    }
  });
  recommendationKecamatanOptions = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "id"));
  recommendationSelectedKecamatan = new Set(recommendationKecamatanOptions.map((item) => item.key));
  renderRecommendationKecamatanOptions();
}

function normalizeDemographyCityName(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/KABUPATEN|KAB\.?|KOTA|ADMINISTRASI|ADM\.?/g, "")
    .replace(/[^A-Z0-9]/g, "")
    .trim();
}

function displayDemographyCityName(value, province = "") {
  const name = String(value || "").trim();
  const upper = name.toUpperCase();
  if (!name || upper.startsWith("KOTA ") || upper.startsWith("KAB") || upper.startsWith("JAKARTA ") || upper === "KEPULAUAN SERIBU") return name;
  // The KAB layer often returns TANGERANG instead of KABUPATEN TANGERANG.
  return `Kab. ${name}`;
}

function renderRecommendationComponents(properties = {}) {
  if (!recommendationComponentsEl) return;
  const domains = [
    ["economic_capacity", "Kapasitas ekonomi", "Data pendapatan/pengeluaran belum ada di layer aktif."],
    ["education", "Pendidikan", "SLTA+, diploma+, dan S1+ dari data Dukcapil."],
    ["employment", "Pekerjaan", "Profesional/terampil, usaha/perdagangan, dan belum/tidak bekerja."],
    ["household_housing", "Rumah tangga & hunian", "Saat ini memakai proxy ukuran rumah tangga."],
    ["consumption", "Konsumsi / daya beli", "Belum ada angka konsumsi atau daya beli resmi."],
    ["demography", "Demografi usia", "Komposisi usia 0-14, usia produktif 15-64, dan usia 65+."],
  ];
  const rows = domains.map(([key, label, note]) => {
    const score = Number(properties[`ses_component_${key}_score`]);
    const weight = Number(properties[`ses_component_${key}_weight_pct`]);
    const available = Number.isFinite(score);
    return `<div class="recommendation-component-row">
      <div><strong>${escapeHtml(label)}</strong><small>${escapeHtml(note)}</small></div>
      <span>${Number.isFinite(weight) ? `${formatSesNumber(weight, 0)}% bobot` : "—"}<br><strong>${available ? `${formatSesNumber(score)}%` : "—"}</strong></span>
      <span class="${available ? "recommendation-data-ok" : "recommendation-data-missing"}">${available ? "ADA" : "TIDAK ADA"}</span>
    </div>`;
  }).join("");
  const indicators = `
    <div style="margin-top:9px;color:var(--muted);font-size:10px;line-height:1.55;">
      Indikator tersedia: SLTA+ ${formatSesComponentValue(properties.ses_pct_high_school_plus, "%")},
      diploma+ ${formatSesComponentValue(properties.ses_pct_diploma_plus, "%")},
      S1+ ${formatSesComponentValue(properties.ses_pct_bachelor_plus, "%")},
      profesional/terampil ${formatSesComponentValue(properties.ses_pct_professional_skilled, "%")},
      usaha/perdagangan ${formatSesComponentValue(properties.ses_pct_business, "%")},
      ukuran rumah tangga ${formatSesComponentValue(properties.ses_household_size, " orang/KK")}.
      <br>Demografi: usia 0-14 ${formatSesComponentValue(properties.ses_pct_children_0_14, "%")}, usia produktif 15-64 ${formatSesComponentValue(properties.ses_pct_working_age_15_64, "%")}, usia 65+ ${formatSesComponentValue(properties.ses_pct_elderly_65_plus, "%")}.
      <br>Persentase tiap kelompok usia: ${[
        ["0-4", "0_4"], ["5-9", "5_9"], ["10-14", "10_14"], ["15-19", "15_19"],
        ["20-24", "20_24"], ["25-29", "25_29"], ["30-34", "30_34"], ["35-39", "35_39"],
        ["40-44", "40_44"], ["45-49", "45_49"], ["50-54", "50_54"], ["55-59", "55_59"],
        ["60-64", "60_64"], ["65-69", "65_69"], ["70-74", "70_74"], ["75+", "75_plus"],
      ].map(([label, key]) => `${label}: ${formatSesComponentValue(properties[`ses_pct_age_${key}`], "%")}`).join(" · ")}.
    </div>`;
  const areaRows = [
    ["Anak usia 0–5 (proxy)", properties.area_target_children_0_5, "orang", "target_demand"],
    ["Proporsi anak 0–14", properties.area_child_share, "%", "child_share"],
    ["Jumlah penduduk", properties.area_population, "orang", "population"],
    ["Hak milik", properties.area_freehold_share, "%", "tenure_security"],
    ["Perumahan padat", properties.area_dense_residential_share, "%", "residential_density"],
    ["Perumahan formal/padat BHUMI", properties.area_bhumi_formal_residential_share ?? properties.bhumi_formal_residential_share, "%", "residential_density"],
    ["Perumahan menengah BHUMI", properties.area_bhumi_residential_middle_share ?? properties.bhumi_residential_middle_share, "%", "residential_density"],
    ["Perumahan mewah BHUMI", properties.area_bhumi_residential_luxury_share ?? properties.bhumi_residential_luxury_share, "%", "residential_density"],
    ["Zonasi hunian BHUMI", properties.area_bhumi_zoning_housing_share ?? properties.bhumi_zoning_housing_share, "%", "residential_density"],
    ["Nilai tanah BHUMI", properties.area_bhumi_land_value_average ?? properties.bhumi_land_value_average, "", "land_market"],
    ["Kelahiran 2020-2024", properties.area_birth_count_2020_2024, "", "birth_signal"],
    ["Pertumbuhan penduduk", properties.area_population_growth_average, "%", "growth_signal"],
  ].map(([label, value, suffix, domain]) => {
    const available = Number.isFinite(Number(value));
    const score = properties[`area_component_${domain}_score`];
    return `<div class="recommendation-component-row"><div><strong>${label}</strong><small>Nilai: ${available ? `${formatSesNumber(value)}${suffix}` : "belum tersedia"}</small></div><span>${Number.isFinite(Number(score)) ? `${formatSesNumber(score)}%` : "—"}</span><span class="${available ? "recommendation-data-ok" : "recommendation-data-missing"}">${available ? "ADA" : "TIDAK ADA"}</span></div>`;
  }).join("");
  recommendationComponentsEl.innerHTML = `<strong>Komponen SES dan ketersediaan data</strong>${rows}${indicators}<div style="border-top:1px solid rgba(148,163,184,.25);margin-top:10px;padding-top:9px;"><strong>Potensi Area / kecocokan pasar</strong>${areaRows}<div style="margin-top:8px;color:#0f766e;font-weight:700;">Index Potensi Area: ${formatSesComponentValue(properties.area_potential_index, "%")} · Coverage: ${formatSesComponentValue(properties.area_potential_data_coverage, "%")}</div></div>`;
  recommendationComponentsEl.classList.remove("hidden");
}

function fitRecommendationFeature(feature) {
  const map = getMaplibreMap();
  const ring = feature?.geometry?.coordinates?.[0] || [];
  if (!map || ring.length < 3) return;
  const bounds = ring.reduce((result, point) => result.extend(point), new maplibregl.LngLatBounds(ring[0], ring[0]));
  map.fitBounds(bounds, { padding: 80, maxZoom: 11, duration: 700 });
}

async function loadRecommendationSelection() {
  const requestId = ++recommendationSelectionRequestId;
  recommendationFeatures = [];
  recommendationKecamatanOptions = [];
  recommendationSelectedKecamatan.clear();
  renderRecommendationKecamatanOptions();
  if (recommendationCalculateEl) recommendationCalculateEl.disabled = true;
  const selected = Array.from(recommendationCityChecklistEl?.querySelectorAll("input:checked") || []).map((input) => input.value);
  if (!selected.length) {
    setRecommendationStatus("Pilih wilayah untuk memulai.");
    return;
  }
  setRecommendationStatus("Memuat seluruh kelurahan/kecamatan kota terpilih...", true);
  try {
    const groups = new Map();
    selected.forEach((value) => {
      const parts = value.split("||");
      const province = parts[1];
      const city = parts.slice(2).join("||");
      if (!groups.has(province)) groups.set(province, new Set());
      groups.get(province).add(city);
    });
    const responses = await Promise.all([...groups.entries()].map(async ([province, cities]) => {
      try {
        const cityQuery = [...cities].join("||");
        const response = await fetch(`${API_BASE}/api/demography-polygons?province=${encodeURIComponent(province)}&cities=${encodeURIComponent(cityQuery)}&level=kelurahan&limit=5000`);
        let payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.error) {
          payload = await fetchDukcapilPolygonsDirect(province, "kelurahan");
        } else if (payload.meta?.source === "local_geojson_fallback") {
          try {
            payload = await fetchDukcapilPolygonsDirect(province, "kelurahan");
          } catch {
            // Keep the local fallback if direct browser access is unavailable.
          }
        }
        const features = Array.isArray(payload.features) ? payload.features : [];
        const normalizedCities = new Set([...cities].map(normalizeDemographyCityName));
        return {
          province,
          features: cities
            ? features.filter((feature) => normalizedCities.has(normalizeDemographyCityName(
              feature.properties?.nama_kab || feature.properties?.KABKOT || feature.properties?.kabupaten_kota,
            )))
            : features,
          error: features.length ? null : "Tidak ada polygon kelurahan yang diterima",
        };
      } catch (error) {
        return { province, features: [], error: error.message || "Gagal mengambil data" };
      }
    }));
    if (requestId !== recommendationSelectionRequestId) return;
    recommendationFeatures = responses.flatMap((result) => result.features);
    if (!recommendationFeatures.length) throw new Error("Tidak ada data kecamatan untuk wilayah tersebut.");
    rebuildRecommendationKecamatanOptions();
    if (recommendationCalculateEl) recommendationCalculateEl.disabled = false;
    const failedProvinces = responses.filter((result) => result.error).map((result) => result.province);
    setRecommendationStatus(`${recommendationFeatures.length} kelurahan dimuat. Klik hitung SES.${failedProvinces.length ? ` Data belum tersedia: ${failedProvinces.join(", ")}.` : ""}`);
  } catch (error) {
    setRecommendationStatus(`Gagal memuat wilayah: ${error.message}`);
  }
}

async function loadRecommendationCityOptions() {
  if (!recommendationCityChecklistEl) return;
  try {
    const response = await fetch(`${API_BASE}/api/demography-cities`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    recommendationCityChecklistEl.innerHTML = "";
    (payload.data || []).forEach((item) => {
      const label = document.createElement("label");
      label.className = "recommendation-city-item";
      label.innerHTML = `<input type="checkbox" value="CITY||${escapeAttribute(item.province)}||${escapeAttribute(item.city)}"><span>${escapeHtml(item.city)} — ${escapeHtml(item.province)}</span>`;
      recommendationCityChecklistEl.appendChild(label);
    });
    recommendationCityChecklistEl.querySelectorAll("input").forEach((input) => input.addEventListener("change", loadRecommendationSelection));
  } catch (error) {
    recommendationCityChecklistEl.innerHTML = `<div class="recommendation-city-loading">Daftar kota gagal dimuat: ${escapeHtml(error.message)}</div>`;
  }
}

function renderRecommendationCityOptions() {
  if (!recommendationCityChecklistEl) return;
  const selectedProvinces = recommendationSelectedProvinces;
  const selectedCities = new Set(Array.from(recommendationCityChecklistEl.querySelectorAll("input:checked")).map((input) => input.value));
  if (!selectedProvinces.size) {
    recommendationCityChecklistEl.innerHTML = `<div class="recommendation-city-loading">Pilih provinsi terlebih dahulu...</div>`;
    if (recommendationCityToggleEl) {
      recommendationCityToggleEl.textContent = "Pilih provinsi terlebih dahulu...";
      recommendationCityToggleEl.disabled = true;
    }
    setRecommendationStatus("Pilih provinsi untuk memulai.");
    if (recommendationCalculateEl) recommendationCalculateEl.disabled = true;
    return;
  }
  const cities = recommendationCityOptions
    .filter((item) => selectedProvinces.has(item.province))
    .sort((a, b) => a.city.localeCompare(b.city, "id"));
  recommendationCityChecklistEl.innerHTML = "";
  if (recommendationCityToggleEl) recommendationCityToggleEl.disabled = false;
  cities.forEach((item) => {
    const label = document.createElement("label");
    label.className = "recommendation-city-item";
    const value = `CITY||${item.province}||${item.city}`;
    label.innerHTML = `<input type="checkbox" value="${escapeAttribute(value)}"${selectedCities.has(value) ? " checked" : ""}><span>${escapeHtml(displayDemographyCityName(item.city, item.province))} <small>(${escapeHtml(item.province)})</small></span>`;
    recommendationCityChecklistEl.appendChild(label);
  });
  recommendationCityChecklistEl.querySelectorAll("input").forEach((input) => input.addEventListener("change", () => {
    updateRecommendationCityToggle();
    loadRecommendationSelection();
  }));
  updateRecommendationCityToggle();
  filterRecommendationChecklist(recommendationCityChecklistEl, recommendationCitySearchEl?.value || "");
}

function updateRecommendationProvinceToggle() {
  if (!recommendationProvinceToggleEl) return;
  const count = recommendationSelectedProvinces.size;
  recommendationProvinceToggleEl.textContent = count ? `${count} provinsi dipilih` : "Pilih provinsi...";
}

function updateRecommendationCityToggle() {
  if (!recommendationCityToggleEl || !recommendationCityChecklistEl) return;
  const count = recommendationCityChecklistEl.querySelectorAll("input:checked").length;
  recommendationCityToggleEl.textContent = count ? `${count} kota/kabupaten dipilih` : "Pilih kota/kabupaten...";
}

function filterRecommendationChecklist(checklist, query) {
  if (!checklist) return;
  const needle = String(query || "").trim().toLocaleLowerCase("id-ID");
  checklist.querySelectorAll(".recommendation-city-item").forEach((item) => {
    item.classList.toggle("hidden", Boolean(needle) && !item.textContent.toLocaleLowerCase("id-ID").includes(needle));
  });
}

function setupRecommendationDropdown(toggle, menu) {
  if (!toggle || !menu) return;
  toggle.addEventListener("click", (event) => {
    event.stopPropagation();
    document.querySelectorAll(".recommendation-dropdown-menu").forEach((otherMenu) => {
      if (otherMenu !== menu) otherMenu.classList.add("hidden");
    });
    menu.classList.toggle("hidden");
  });
  menu.addEventListener("click", (event) => event.stopPropagation());
}

if (recommendationProvinceSearchEl) {
  recommendationProvinceSearchEl.addEventListener("input", () => filterRecommendationChecklist(recommendationProvinceChecklistEl, recommendationProvinceSearchEl.value));
}
if (recommendationCitySearchEl) {
  recommendationCitySearchEl.addEventListener("input", () => filterRecommendationChecklist(recommendationCityChecklistEl, recommendationCitySearchEl.value));
}
setupRecommendationDropdown(recommendationProvinceToggleEl, recommendationProvinceMenuEl);
setupRecommendationDropdown(recommendationCityToggleEl, recommendationCityMenuEl);
setupRecommendationDropdown(recommendationKecamatanToggleEl, recommendationKecamatanMenuEl);
document.addEventListener("click", () => {
  recommendationProvinceMenuEl?.classList.add("hidden");
  recommendationCityMenuEl?.classList.add("hidden");
  recommendationKecamatanMenuEl?.classList.add("hidden");
});

if (recommendationKecamatanSearchEl) {
  recommendationKecamatanSearchEl.addEventListener("input", () => filterRecommendationChecklist(recommendationKecamatanChecklistEl, recommendationKecamatanSearchEl.value));
}
if (recommendationKecamatanSelectAllEl) {
  recommendationKecamatanSelectAllEl.addEventListener("change", () => {
    recommendationSelectedKecamatan = recommendationKecamatanSelectAllEl.checked
      ? new Set(recommendationKecamatanOptions.map((item) => item.key))
      : new Set();
    renderRecommendationKecamatanOptions();
    if (recommendationCalculateEl) recommendationCalculateEl.disabled = !recommendationSelectedFeatures().length;
    setRecommendationStatus(recommendationSelectedKecamatan.size ? `${recommendationSelectedKecamatan.size} kecamatan dipilih.` : "Pilih minimal satu kecamatan.");
  });
}
if (recommendationKecamatanDeselectAllEl) {
  recommendationKecamatanDeselectAllEl.addEventListener("click", () => {
    recommendationSelectedKecamatan.clear();
    renderRecommendationKecamatanOptions();
    if (recommendationCalculateEl) recommendationCalculateEl.disabled = true;
    setRecommendationStatus("Semua kecamatan dikosongkan. Pilih minimal satu.");
  });
}

async function loadRecommendationProvinceCityOptions() {
  if (!recommendationCityChecklistEl || !recommendationProvinceChecklistEl) return;
  try {
    const response = await fetch(`${API_BASE}/api/demography-cities`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    recommendationCityOptions = Array.isArray(payload.data) ? payload.data : [];
    if (payload.meta?.source === "local_geojson_fallback") {
      try {
        const directCities = await fetchDukcapilCitiesDirect();
        if (directCities.length) recommendationCityOptions = directCities;
      } catch {
        // Keep local fallback when the browser also cannot reach Dukcapil.
      }
    }
    const provinces = [...new Set(recommendationCityOptions.map((item) => item.province).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "id"));
    recommendationProvinceChecklistEl.innerHTML = provinces.map((province) =>
      `<label class="recommendation-city-item"><input type="checkbox" value="${escapeAttribute(province)}"><span>${escapeHtml(province)}</span></label>`
    ).join("");
    recommendationProvinceChecklistEl.querySelectorAll("input").forEach((input) => input.addEventListener("change", () => {
      if (input.checked) recommendationSelectedProvinces.add(input.value);
      else recommendationSelectedProvinces.delete(input.value);
      updateRecommendationProvinceToggle();
      renderRecommendationCityOptions();
    }));
    updateRecommendationProvinceToggle();
    renderRecommendationCityOptions();
  } catch (error) {
    recommendationProvinceChecklistEl.innerHTML = `<div class="recommendation-city-loading">Gagal memuat provinsi: ${escapeHtml(error.message)}</div>`;
    recommendationCityChecklistEl.innerHTML = `<div class="recommendation-city-loading">Daftar wilayah gagal dimuat: ${escapeHtml(error.message)}</div>`;
  }
}

loadRecommendationProvinceCityOptions();

if (recommendationCalculateEl) {
  recommendationCalculateEl.addEventListener("click", async () => {
    const selectedFeatures = recommendationSelectedFeatures();
    if (!selectedFeatures.length) return;
    recommendationCalculateEl.disabled = true;
    if (recommendationComponentsEl) recommendationComponentsEl.classList.add("hidden");
    if (recommendationResultEl) recommendationResultEl.classList.add("hidden");
    setSesMapLoading(true, "Tahap 1/4 — Menghitung SES", "Mengolah data demografi kecamatan yang dipilih.");
    setSesMapLoadingProgress("Menyiapkan data wilayah...");
    setRecommendationStatus("Menghitung SES dari data Dukcapil...", true);
    try {
      const comparisonFeatures = recommendationFeatures;
      // SES only needs attributes. Keep geometry for the later grid request,
      // but omit it from the scoring payload to reduce upload, parsing, and
      // response time for provinces with many kelurahan.
      const sesInputFeatures = (comparisonFeatures.length ? comparisonFeatures : selectedFeatures).map((feature) => ({
        type: "Feature",
        properties: feature.properties || {},
      }));
      const sesResponse = await fetch(`${API_BASE}/api/ses/calculate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ features: sesInputFeatures }),
      });
      const sesPayload = await sesResponse.json();
      if (!sesResponse.ok) throw new Error(sesPayload.error || `HTTP ${sesResponse.status}`);
      const selectedKeys = new Set(selectedFeatures.map(sesFeatureKey));
      const sesFeatures = (sesPayload.features || []).filter((feature) => selectedKeys.has(sesFeatureKey(feature)));
      if (!sesFeatures.length) throw new Error("Hasil SES kosong.");
      const componentProps = { ...(sesFeatures[0].properties || {}) };
      ["economic_capacity", "education", "employment", "household_housing", "consumption",
        "ses_pct_high_school_plus", "ses_pct_diploma_plus", "ses_pct_bachelor_plus",
        "ses_pct_professional_skilled", "ses_pct_business", "ses_household_size"].forEach((key) => {
        const field = key.startsWith("ses_") ? key : `ses_component_${key}_score`;
        const values = sesFeatures.map((feature) => Number(feature.properties?.[field])).filter(Number.isFinite);
        if (values.length) componentProps[field] = values.reduce((sum, value) => sum + value, 0) / values.length;
      });
      renderRecommendationComponents(componentProps);
      setRecommendationStatus(`SES selesai untuk ${sesFeatures.length} wilayah relatif terhadap ${comparisonFeatures.length || selectedFeatures.length} wilayah. Membangun hexagon radius 750 m...`, true);
      setSesMapLoading(true, "Tahap 2/4 — Membangun hexagon", "Membuat grid radius 750 m dari hasil SES.");
      setSesMapLoadingProgress("Grid hexagon sedang dibuat...");

      const gridResponse = await fetch(`${API_BASE}/api/ses/grid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          features: comparisonFeatures.length ? comparisonFeatures : selectedFeatures,
          selectedKeys: selectedFeatures.map(sesFeatureKey),
          cellSizeM: 750,
          coverageRadiusM: 750,
        }),
      });
      const gridPayload = await gridResponse.json();
      if (!gridResponse.ok) throw new Error(gridPayload.error || `HTTP ${gridResponse.status}`);
      let enrichedGridFeatures = gridPayload.features || [];
      let bhumiEnrichmentSucceeded = false;
      const totalHexagons = enrichedGridFeatures.length;
      // Tampilkan grid SES dasar segera setelah selesai dibuat. Enrichment
      // BHUMI sampling berjalan setelahnya dan akan memperbarui warna serta skor.
      sesProxyData = enrichedGridFeatures;
      sesProxyVisible = true;
      renderSesProxyLayer(sesProxyData);
      setSesGridControlState(sesProxyData.length > 0, sesProxyData.length > 0);
      if (sesProxyLegendEl) sesProxyLegendEl.classList.remove("hidden");
      setRecommendationStatus(`Grid awal tampil: ${totalHexagons} hexagon. Memperkaya data BHUMI...`, true);
      setRecommendationStatus(`Mengambil sampling BHUMI untuk ${totalHexagons} hexagon...`, true);
      setSesMapLoading(true, "Tahap 3/4 — Sampling BHUMI", `Mengambil sampling BHUMI pada ${totalHexagons} hexagon.`);
      setSesMapLoadingProgress(`Hexagon selesai: 0/${totalHexagons} (0%)`);
      try {
        const enriched = [];
        const batchSize = 8;
        for (let offset = 0; offset < totalHexagons; offset += batchSize) {
          const batch = enrichedGridFeatures.slice(offset, offset + batchSize);
          const batchEnd = Math.min(offset + batch.length, totalHexagons);
          const batchNumber = Math.floor(offset / batchSize) + 1;
          const totalBatches = Math.ceil(totalHexagons / batchSize);
          setSesMapLoadingProgress(`Memproses BHUMI batch ${batchNumber}/${totalBatches} (hexagon ${offset + 1}-${batchEnd}/${totalHexagons})...`);
          setRecommendationStatus(`BHUMI sedang memproses hexagon ${offset + 1}-${batchEnd} dari ${totalHexagons}...`, true);
          try {
            const bhumiResponse = await fetch(`${API_BASE}/api/bhumi-enrich-hexagons`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ features: batch }),
            });
            const bhumiPayload = await bhumiResponse.json();
            if (!bhumiResponse.ok || !Array.isArray(bhumiPayload.features)) {
              throw new Error(bhumiPayload.error || `HTTP ${bhumiResponse.status}`);
            }
            enriched.push(...bhumiPayload.features);
          } catch (batchError) {
            // Keep the base grid for only this failed batch; never discard
            // BHUMI results already collected from previous batches.
            enriched.push(...batch.map((feature) => ({
              ...feature,
              properties: {
                ...(feature.properties || {}),
                bhumi_data_available: false,
                bhumi_enrichment_error: batchError.message,
                enrichment_source: "bhumi_sampling_failed",
              },
            })));
            setRecommendationStatus(`Batch BHUMI ${batchNumber} gagal; batch lain tetap diproses: ${batchError.message}`, false);
          }
          // Perbarui peta setiap batch; hexagon yang belum selesai tetap
          // memakai skor dasar sehingga peta tidak menunggu seluruh proses.
          sesProxyData = [...enriched, ...enrichedGridFeatures.slice(offset + batch.length)];
          renderSesProxyLayer(sesProxyData);
          const completed = Math.min(offset + batch.length, totalHexagons);
          const percent = totalHexagons ? Math.round((completed / totalHexagons) * 100) : 100;
          setSesMapLoadingProgress(`Hexagon selesai: ${completed}/${totalHexagons} (${percent}%)`);
          setRecommendationStatus(`BHUMI: hexagon ${completed}/${totalHexagons} selesai (${percent}%).`, true);
        }
        enrichedGridFeatures = enriched;
        bhumiEnrichmentSucceeded = enriched.some((feature) => feature.properties?.bhumi_data_available);
      } catch (bhumiError) {
        setRecommendationStatus(`Hexagon tampil; BHUMI belum tersedia: ${bhumiError.message}`, false);
      }
      setSesMapLoading(true, "Tahap 4/5 — Menghitung ulang SES", "Menggabungkan hasil sampling BHUMI ke skor hexagon.");
      setSesMapLoadingProgress(`Menghitung ulang ${enrichedGridFeatures.length} hexagon...`);
      try {
        const recalculationResponse = await fetch(`${API_BASE}/api/ses/calculate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ features: enrichedGridFeatures }),
        });
        const recalculationPayload = await recalculationResponse.json();
        if (!recalculationResponse.ok || !Array.isArray(recalculationPayload.features)) {
          throw new Error(recalculationPayload.error || `HTTP ${recalculationResponse.status}`);
        }
        enrichedGridFeatures = recalculationPayload.features;
        setRecommendationStatus("SES diperbarui dengan hasil sampling BHUMI.", true);
      } catch (recalculationError) {
        setRecommendationStatus(`Hexagon tampil; SES BHUMI belum masuk: ${recalculationError.message}`, false);
      }
      setSesMapLoading(true, "Tahap 5/5 — Menampilkan hasil", "Menerapkan warna SES dan data BHUMI ke peta.");
      setSesMapLoadingProgress(`Menampilkan ${enrichedGridFeatures.length} hexagon...`);
      sesProxyData = enrichedGridFeatures;
      sesProxyVisible = true;
      renderSesProxyLayer(sesProxyData);
      setSesGridControlState(sesProxyData.length > 0, sesProxyData.length > 0);
      if (sesProxyLegendEl) sesProxyLegendEl.classList.remove("hidden");
      selectedFeatures.forEach(fitRecommendationFeature);
      const p = sesFeatures[0].properties || {};
      if (recommendationResultEl) {
        const resultRows = sesFeatures.map((feature) => {
          const props = feature.properties || {};
          return `<div style="padding:4px 0;border-bottom:1px solid rgba(148,163,184,.2);"><strong>${escapeHtml(props.nama_kec || "Wilayah terpilih")}</strong> · SES ${formatSesNumber(props.ses_index)} · Potensi Area ${formatSesNumber(props.area_potential_index)} · Kelas ${escapeHtml(props.ses_class || "-")} · Confidence ${formatSesNumber(props.ses_confidence, 0)}%</div>`;
        }).join("");
        recommendationResultEl.innerHTML = `<strong>Hasil wilayah terpilih</strong>${resultRows}<div style="margin-top:6px;">${sesProxyData.length} hexagon radius 750 m ditampilkan.</div>`;
        recommendationResultEl.classList.remove("hidden");
      }
      setRecommendationStatus(bhumiEnrichmentSucceeded
        ? `Selesai: ${sesProxyData.length} hexagon radius 750 m ditampilkan dengan data BHUMI.`
        : `Selesai: ${sesProxyData.length} hexagon radius 750 m ditampilkan; data BHUMI belum tersedia.`);
    } catch (error) {
      setRecommendationStatus(`Perhitungan gagal: ${error.message}`);
    } finally {
      setSesMapLoading(false);
      recommendationCalculateEl.disabled = !recommendationSelectedFeatures().length;
    }
  });
}

// ── Peta Sebaran Cabang (MapLibre GL JS) ──
let branchSourceAdded = false;
let branchDataLoaded = false;
let branchVisible = false;
let latestBranchesCache = [];
const toggleBranchBtn = document.getElementById("toggle-branch-map");
const BRANCH_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTz-W8aE93Sbzag_aPVKlEpI8Z9_hEU7JbUS8v7Vaw3LFnfrOK0Gh3Q0tfwdfLUTAB35TRKJ_29F7eC/pub?gid=1353940465&single=true&output=csv";
const BRANCH_RADIUS_KM = 3; // 3 km

const FALLBACK_BRANCHES = [
  { lat: -6.3676427, lon: 106.9703253, nama: "Smartkidz unit Kota Wisata Cibubur" },
  { lat: -6.1856638, lon: 106.9841334, nama: "Smartkidz Unit Harapan Indah" },
  { lat: -6.1485947, lon: 106.9142072, nama: "Smartkidz unit kelapa gading Jakarta Utara" },
  { lat: -6.3832501, lon: 106.9241635, nama: "Smartkidz unit Citragran Cibubur" },
  { lat: -6.3398662, lon: 106.7390978, nama: "Smartkidz Unit Pamulang Tangerang Selatan" },
  { lat: -6.3347656, lon: 106.7877683, nama: "Smartkidz Unit Cinere Depok" },
  { lat: -6.2926717, lon: 106.6209466, nama: "Smartkidz Unit Vanya BSD" },
  { lat: -6.3143229, lon: 106.6846908, nama: "Smartkidz Unit Kencana Loka BSD" },
  { lat: -6.3959026, lon: 106.8038023, nama: "Smartkidz Unit Pancoran Mas Depok" },
  { lat: -6.2791581, lon: 106.6179132, nama: "Smartkidz Unit Latigo" },
  { lat: -6.2770821, lon: 106.9751273, nama: "Smartkidz Unit Galaxy" },
  { lat: -6.2781024, lon: 106.7528951, nama: "Smartkidz Unit Bintaro Sek.2" },
  { lat: -6.2626234, lon: 106.6878713, nama: "Smartkidz Unit Graha Raya" },
  { lat: -6.1490485, lon: 106.6741452, nama: "Smartkidz Pusat" },
  { lat: -6.2172510, lon: 106.9276795, nama: "Smartkidz Unit Duren Sawit Jakarta Timur" },
  { lat: -6.3251518, lon: 106.8830197, nama: "Smartkidz Unit Ciracas Jakarta Timur" },
  { lat: -6.2524887, lon: 106.5760959, nama: "Smartkidz Unit Aryana Tangerang" },
  { lat: -6.1930456, lon: 106.6351772, nama: "Smartkidz Unit Tangcity Tangerang" },
  { lat: -6.1636616, lon: 106.7227535, nama: "Smartkidz Unit Semanan" },
  { lat: -6.1260832, lon: 106.5849651, nama: "Smartkidz Unit Sepatan" },
  { lat: -6.2017543, lon: 106.7306046, nama: "Smartkidz Unit Meruya Jakarta Barat" },
  { lat: -6.4205779, lon: 106.8283590, nama: "Smartkidz Unit GDC Depok" },
  { lat: -6.1966971, lon: 106.6578279, nama: "Smartkidz Unit BanjarWijaya" },
  { lat: -6.1966537, lon: 106.6148351, nama: "Smartkidz Unit Karawaci" },
  { lat: -6.3304421, lon: 106.8084970, nama: "Smartkidz Unit Jagakarsa Jakarta Selatan" },
  { lat: -6.3816106, lon: 106.7485304, nama: "Smartkidz Unit Sawangan Depok" },
  { lat: -6.2843313, lon: 106.8554623, nama: "Smartkidz Unit Condet Jakarta Timur" },
  { lat: -6.2302397, lon: 106.9351988, nama: "Smartkidz Unit Pondok Kelapa Jakarta Timur" },
  { lat: -6.4729146, lon: 106.8430378, nama: "Smartkidz Unit Cibinong Bogor" },
  { lat: -6.5977888, lon: 106.7792694, nama: "Smartkidz Unit Ciomas Bogor" },
  { lat: -6.5823816, lon: 106.8182053, nama: "Smartkidz Unit Pandu Raya Bogor" },
  { lat: -6.2048786, lon: 107.0217528, nama: "Smartkidz Unit Golden City Bekasi" },
  { lat: -6.5349629, lon: 106.7859935, nama: "Smartkidz Unit Cimanggu Bogor" },
  { lat: -6.3410636, lon: 106.6427069, nama: "Smartkidz Unit Cisauk Tangerang" },
  { lat: -6.3990127, lon: 106.8880568, nama: "Smartkidz Cabang Tapos Depok" },
  { lat: -6.1492405, lon: 106.6742739, nama: "Smartkidz Cabang Jurumudi" },
  { lat: -6.1446287, lon: 106.7005402, nama: "Smartkidz Cabang kalideres" },
  { lat: -6.1709723, lon: 106.6799045, nama: "Smartkidz Cabang Poris" },
  { lat: -6.1396052, lon: 106.5389551, nama: "Smartkidz Cabang Grand Batavia" },
  { lat: -6.1353020, lon: 106.7201603, nama: "Smartkidz Cabang Taman Palem Cengkareng" },
  { lat: -6.2312765, lon: 106.7267898, nama: "Smartkidz Cabang Ciledug" },
  { lat: -6.2628934, lon: 106.7340205, nama: "Smartkidz Cabang Pondok Aren" },
  { lat: -6.1705040, lon: 106.5940306, nama: "Smartkidz Cabang Sangiang" },
  { lat: -6.2665928, lon: 106.5247698, nama: "Smartkidz Cabang Citra Raya Cikupa" },
  { lat: -6.3958264, lon: 106.8515917, nama: "Smartkidz Cabang Sukmajaya Depok" },
  { lat: -6.3368338, lon: 106.9255897, nama: "Smartkidz Cabang Jatisampurna Bekasi" },
  { lat: -6.2859400, lon: 106.9194883, nama: "Smartkidz Cabang Pondok Gede Bekasi" },
  { lat: -6.3029087, lon: 106.7285093, nama: "Smartkidz Cabang Citra Garden Bintaro Tangerang Selatan" },
  { lat: -6.1934732, lon: 106.4979835, nama: "Smartkidz Cabang Talaga Bestari Tangerang" }
];

function parseBranchCsv(csvText) {
  const lines = csvText.trim().split(/\r?\n/);
  const results = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const match = line.match(/^"([^"]*)",?\s*(.*)$/);
    if (match) {
      const coords = match[1].split(",").map(Number);
      const nama = match[2].replace(/^"/, '').replace(/"$/, '').trim();
      if (coords.length >= 2 && !isNaN(coords[0]) && !isNaN(coords[1])) {
        results.push({ lat: coords[0], lon: coords[1], nama });
      }
    } else {
      const parts = line.split(",");
      if (parts.length >= 3) {
        const lat = Number(parts[0]);
        const lon = Number(parts[1]);
        const nama = parts.slice(2).join(",").trim();
        if (!isNaN(lat) && !isNaN(lon)) {
          results.push({ lat, lon, nama });
        }
      }
    }
  }
  return results.length > 0 ? results : FALLBACK_BRANCHES;
}

function setupBranchLayers() {
  const mbMap = getMaplibreMap();
  if (!mbMap) return;
  
  try {
    if (mbMap.getLayer('branch-markers')) mbMap.removeLayer('branch-markers');
    if (mbMap.getSource('branch-markers-source')) mbMap.removeSource('branch-markers-source');
    if (mbMap.getLayer('branch-radius-outline')) mbMap.removeLayer('branch-radius-outline');
    if (mbMap.getLayer('branch-radius-fill')) mbMap.removeLayer('branch-radius-fill');
    if (mbMap.getSource('branch-radius-source')) mbMap.removeSource('branch-radius-source');
  } catch (e) {}
  
  mbMap.addSource('branch-radius-source', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });
  
  mbMap.addLayer({
    id: 'branch-radius-fill',
    type: 'fill',
    source: 'branch-radius-source',
    paint: {
      'fill-color': '#f59e0b',
      'fill-opacity': 0.12,
    },
    layout: { visibility: 'none' },
  });
  
  mbMap.addLayer({
    id: 'branch-radius-outline',
    type: 'line',
    source: 'branch-radius-source',
    paint: {
      'line-color': '#f59e0b',
      'line-width': 2,
      'line-opacity': 0.8,
    },
    layout: { visibility: 'none' },
  });
  
  mbMap.addSource('branch-markers-source', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });
  
  mbMap.addLayer({
    id: 'branch-markers',
    type: 'circle',
    source: 'branch-markers-source',
    paint: {
      'circle-radius': 9,
      'circle-color': '#f59e0b',
      'circle-opacity': 1,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
    layout: { visibility: 'none' },
  });
  
  const maplibreglObj = window.maplibregl || (typeof maplibregl !== 'undefined' ? maplibregl : null);
  
  mbMap.on('click', 'branch-markers', (e) => {
    if (!e.features || !e.features.length) return;
    const feature = e.features[0];
    const props = feature.properties;
    
    if (props && props.nama && maplibreglObj) {
      new maplibreglObj.Popup({ maxWidth: 280, closeOnClick: true, autoClose: true })
        .setLngLat([props.lon, props.lat])
        .setHTML(`
          <div style="font-family:Arial,sans-serif;min-width:180px;">
            <div style="font-weight:700;font-size:13px;color:#00f0ff;margin-bottom:4px;">📍 ${escapeHtml(props.nama)}</div>
            <div style="font-size:11px;color:#94a3b8;">${props.lat.toFixed(6)}, ${props.lon.toFixed(6)}</div>
            <div style="font-size:10px;color:#38bdf8;margin-top:3px;">Radius Cabang: ${BRANCH_RADIUS_KM} km</div>
          </div>`)
        .addTo(mbMap);
    }
  });
  
  mbMap.on('mouseenter', 'branch-markers', () => {
    if (mbMap) mbMap.getCanvas().style.cursor = 'pointer';
  });
  mbMap.on('mouseleave', 'branch-markers', () => {
    if (mbMap) mbMap.getCanvas().style.cursor = '';
  });
  
  branchSourceAdded = true;
}

function createBranchCircle(lon, lat, radiusKm = 3, steps = 48) {
  const ret = [];
  const distanceX = radiusKm / (111.320 * Math.cos(lat * Math.PI / 180));
  const distanceY = radiusKm / 110.574;

  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * (2 * Math.PI);
    const x = distanceX * Math.cos(theta);
    const y = distanceY * Math.sin(theta);
    ret.push([lon + x, lat + y]);
  }
  ret.push(ret[0]);

  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [ret],
    },
    properties: {},
  };
}

function renderBranchGeoJson(branches) {
  const mbMap = getMaplibreMap();
  if (!mbMap) return;
  
  latestBranchesCache = branches;
  
  const pointFeatures = branches.map((b) => ({
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [b.lon, b.lat],
    },
    properties: {
      lat: b.lat,
      lon: b.lon,
      nama: b.nama,
    },
  }));
  
  const polygonFeatures = branches.map((b) => createBranchCircle(b.lon, b.lat, BRANCH_RADIUS_KM));
  const radiusGeoJson = {
    type: 'FeatureCollection',
    features: polygonFeatures,
  };
  
  const radiusSource = mbMap.getSource('branch-radius-source');
  if (radiusSource) {
    radiusSource.setData(radiusGeoJson);
  }
  
  const markersSource = mbMap.getSource('branch-markers-source');
  if (markersSource) {
    markersSource.setData({
      type: 'FeatureCollection',
      features: pointFeatures,
    });
  }
}

async function loadBranchData() {
  if (branchDataLoaded && latestBranchesCache.length > 0) {
    renderBranchGeoJson(latestBranchesCache);
    return;
  }
  
  let branches = FALLBACK_BRANCHES;
  
  try {
    const resp = await fetch(BRANCH_CSV_URL);
    if (resp.ok) {
      const text = await resp.text();
      const parsed = parseBranchCsv(text);
      if (parsed && parsed.length > 0) {
        branches = parsed;
      }
    }
  } catch (err) {
    console.warn("BRANCH_MAP_CSV_FETCH_WARNING, using fallback:", err);
  }
  
  renderBranchGeoJson(branches);
  branchDataLoaded = true;
  appendActivityLog(`Peta Sebaran Cabang: ${branches.length} titik cabang berhasil dimuat.`, "success");
}

if (toggleBranchBtn) {
  toggleBranchBtn.addEventListener("click", async () => {
    const mbMap = getMaplibreMap();
    if (!mbMap) {
      waitForMap(() => {
        if (toggleBranchBtn) toggleBranchBtn.click();
      });
      return;
    }
    
    branchVisible = !branchVisible;
    toggleBranchBtn.classList.toggle("active", branchVisible);
    
    if (!branchSourceAdded || !mbMap.getSource('branch-markers-source')) {
      setupBranchLayers();
    }
    
    if (branchVisible) {
      await loadBranchData();
      if (mbMap) {
        mbMap.setLayoutProperty('branch-radius-fill', 'visibility', 'visible');
        mbMap.setLayoutProperty('branch-radius-outline', 'visibility', 'visible');
        mbMap.setLayoutProperty('branch-markers', 'visibility', 'visible');
        
        try {
          mbMap.moveLayer('branch-radius-fill');
          mbMap.moveLayer('branch-radius-outline');
          mbMap.moveLayer('branch-markers');
        } catch (e) {}
        
        appendActivityLog("Peta Sebaran Cabang ditampilkan.", "success");
      }
    } else {
      if (mbMap) {
        try {
          mbMap.setLayoutProperty('branch-radius-fill', 'visibility', 'none');
          mbMap.setLayoutProperty('branch-radius-outline', 'visibility', 'none');
          mbMap.setLayoutProperty('branch-markers', 'visibility', 'none');
        } catch (e) {}
        appendActivityLog("Peta Sebaran Cabang disembunyikan.");
      }
    }
  });
}

window.addEventListener('map-style-loaded', () => {
  if (branchVisible) {
    setupBranchLayers();
    loadBranchData();
    const mbMap = getMaplibreMap();
    if (mbMap) {
      try {
        mbMap.setLayoutProperty('branch-radius-fill', 'visibility', 'visible');
        mbMap.setLayoutProperty('branch-radius-outline', 'visibility', 'visible');
        mbMap.setLayoutProperty('branch-markers', 'visibility', 'visible');
      } catch (e) {}
    }
  }
});

syncActionButtons();
loadLauncherLog();
startHotmapPolling();
