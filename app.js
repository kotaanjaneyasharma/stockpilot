import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  getFirestore,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

const stockForm = document.getElementById("stockForm");
const stockNameInput = document.getElementById("stockName");
const descriptionInput = document.getElementById("description");
const quantityInput = document.getElementById("quantity");
const receiptDateInput = document.getElementById("receiptDate");
const checkedByInput = document.getElementById("checkedBy");

const formStatus = document.getElementById("formStatus");
const dashboardStatus = document.getElementById("dashboardStatus");
const reportStatus = document.getElementById("reportStatus");
const inventoryBody = document.getElementById("inventoryBody");
const reportBody = document.getElementById("reportBody");
const storageMode = document.getElementById("storageMode");
const refreshBtn = document.getElementById("refreshBtn");
const downloadInventoryBtn = document.getElementById("downloadInventoryBtn");
const downloadReportBtn = document.getElementById("downloadReportBtn");
const downloadChartBtn = document.getElementById("downloadChartBtn");

const metricSku = document.getElementById("metricSku");
const metricUnits = document.getElementById("metricUnits");
const metricLow = document.getElementById("metricLow");

const tabs = document.querySelectorAll(".tab");
const tabPanels = document.querySelectorAll(".tab-panel");

const LOW_STOCK_THRESHOLD = 10;
let records = [];
let chart;

const dbClient = createDataClient();
setTodayDefault();
bindTabs();
bindEvents();
bootstrap();

function setTodayDefault() {
  const today = new Date().toISOString().slice(0, 10);
  receiptDateInput.value = today;
}

function bindTabs() {
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((b) => b.classList.remove("is-active"));
      tab.classList.add("is-active");

      const targetId = tab.dataset.tab;
      tabPanels.forEach((panel) => {
        panel.classList.toggle("is-active", panel.id === targetId);
      });
    });
  });
}

function bindEvents() {
  stockForm.addEventListener("submit", handleStockSubmit);
  refreshBtn.addEventListener("click", () => loadAndRender("Dashboard refreshed."));
  downloadInventoryBtn.addEventListener("click", () => downloadCsv("inventory.csv", inventoryRows(records)));
  downloadReportBtn.addEventListener("click", () => downloadCsv("inventory-report.csv", reportRows(records)));
  downloadChartBtn.addEventListener("click", downloadChart);
}

async function bootstrap() {
  updateStatus(formStatus, "Ready to save stock entries.");
  updateStatus(dashboardStatus, "Loading inventory...");
  await loadAndRender("Inventory loaded.");
}

async function handleStockSubmit(event) {
  event.preventDefault();

  const payload = {
    name: stockNameInput.value.trim(),
    description: descriptionInput.value.trim(),
    quantity: Number(quantityInput.value),
    receiptDate: receiptDateInput.value,
    checkedBy: checkedByInput.value.trim(),
    updatedAtIso: new Date().toISOString()
  };

  if (!payload.name || !payload.description || !payload.checkedBy || !payload.receiptDate) {
    updateStatus(formStatus, "Please complete all fields.", "error");
    return;
  }

  if (!Number.isFinite(payload.quantity) || payload.quantity <= 0) {
    updateStatus(formStatus, "Quantity must be greater than 0.", "error");
    return;
  }

  updateStatus(formStatus, "Saving stock entry...");

  try {
    await dbClient.create(payload);
    stockForm.reset();
    setTodayDefault();
    updateStatus(formStatus, "Stock entry saved.");
    await loadAndRender("Inventory updated with latest stock entry.");
  } catch (error) {
    updateStatus(formStatus, `Save failed: ${error.message}`, "error");
  }
}

async function loadAndRender(statusMessage) {
  try {
    records = await dbClient.list();
    records.sort((a, b) => b.updatedAtLocale.localeCompare(a.updatedAtLocale));
    renderMetrics(records);
    renderDashboard(records);
    renderReports(records);
    updateStatus(dashboardStatus, statusMessage || "Inventory loaded.");
  } catch (error) {
    updateStatus(dashboardStatus, `Failed to load inventory: ${error.message}`, "error");
  }
}

function renderMetrics(list) {
  const totalSku = list.length;
  const totalUnits = list.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
  const lowStockCount = list.filter((row) => Number(row.quantity || 0) <= LOW_STOCK_THRESHOLD).length;

  metricSku.textContent = String(totalSku);
  metricUnits.textContent = String(totalUnits);
  metricLow.textContent = String(lowStockCount);
}

function renderDashboard(list) {
  if (!list.length) {
    inventoryBody.innerHTML = `<tr><td colspan="7">No stock records found.</td></tr>`;
    return;
  }

  inventoryBody.innerHTML = list.map((item) => {
    return `
      <tr>
        <td>${escapeHtml(item.name)}</td>
        <td>${escapeHtml(item.description)}</td>
        <td>${Number(item.quantity)}</td>
        <td>${escapeHtml(item.receiptDate)}</td>
        <td>${escapeHtml(item.checkedBy)}</td>
        <td>
          <div class="inline-control">
            <input type="number" min="1" value="1" data-id="${item.id}" data-role="sell-qty">
          </div>
        </td>
        <td>
          <button class="btn btn-secondary" data-id="${item.id}" data-role="sell-btn">Decrement</button>
        </td>
      </tr>
    `;
  }).join("");

  inventoryBody.querySelectorAll("[data-role='sell-btn']").forEach((button) => {
    button.addEventListener("click", async () => {
      const id = button.dataset.id;
      const qtyInput = inventoryBody.querySelector(`input[data-role='sell-qty'][data-id='${id}']`);
      const qty = Number(qtyInput.value);
      await handleSell(id, qty);
    });
  });
}

async function handleSell(id, qty) {
  if (!Number.isFinite(qty) || qty <= 0) {
    updateStatus(dashboardStatus, "Sold quantity must be greater than 0.", "error");
    return;
  }

  const current = records.find((row) => row.id === id);
  if (!current) {
    updateStatus(dashboardStatus, "Stock row no longer exists.", "error");
    return;
  }

  if (qty > current.quantity) {
    updateStatus(dashboardStatus, "Sold quantity cannot exceed available quantity.", "error");
    return;
  }

  const nextQty = current.quantity - qty;
  updateStatus(dashboardStatus, "Updating quantity...");

  try {
    await dbClient.update(id, {
      quantity: nextQty,
      updatedAtIso: new Date().toISOString()
    });
    await loadAndRender(`Quantity decremented for ${current.name}.`);
  } catch (error) {
    updateStatus(dashboardStatus, `Update failed: ${error.message}`, "error");
  }
}

function renderReports(list) {
  if (!list.length) {
    reportBody.innerHTML = `<tr><td colspan="3">No report data available.</td></tr>`;
    renderChart([], []);
    updateStatus(reportStatus, "Add inventory records to generate reports.", "warn");
    return;
  }

  reportBody.innerHTML = list.map((item) => {
    return `
      <tr>
        <td>${escapeHtml(item.name)}</td>
        <td>${Number(item.quantity)}</td>
        <td>${escapeHtml(item.updatedAtLocale)}</td>
      </tr>
    `;
  }).join("");

  const labels = list.map((item) => item.name);
  const values = list.map((item) => Number(item.quantity));
  renderChart(labels, values);
  updateStatus(reportStatus, "Report ready. Download CSV or chart PNG.");
}

function renderChart(labels, values) {
  const canvas = document.getElementById("stockChart");
  if (!canvas || !window.Chart) {
    return;
  }

  if (chart) {
    chart.destroy();
  }

  chart = new window.Chart(canvas, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Current Quantity",
          data: values,
          backgroundColor: [
            "#14774b",
            "#66b58b",
            "#9cd8b5",
            "#f0b949",
            "#2c9e69",
            "#b7e5c7"
          ]
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            precision: 0
          }
        }
      }
    }
  });
}

function downloadChart() {
  const canvas = document.getElementById("stockChart");
  if (!canvas) {
    updateStatus(reportStatus, "Chart not available.", "error");
    return;
  }

  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = "inventory-chart.png";
  link.click();
  updateStatus(reportStatus, "Chart PNG downloaded.");
}

function inventoryRows(list) {
  return [
    ["Stock", "Description", "Quantity", "Receipt Date", "Checked By", "Last Updated"],
    ...list.map((item) => [
      item.name,
      item.description,
      item.quantity,
      item.receiptDate,
      item.checkedBy,
      item.updatedAtLocale
    ])
  ];
}

function reportRows(list) {
  const totalUnits = list.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
  const lowStockCount = list.filter((row) => Number(row.quantity || 0) <= LOW_STOCK_THRESHOLD).length;

  return [
    ["Report Metric", "Value"],
    ["Total Stock Items", list.length],
    ["Total Units", totalUnits],
    ["Low Stock Items", lowStockCount],
    [],
    ["Stock", "Quantity", "Last Updated"],
    ...list.map((item) => [item.name, item.quantity, item.updatedAtLocale])
  ];
}

function downloadCsv(fileName, rows) {
  const csv = rows
    .map((row) => row.map((cell) => csvEscape(cell)).join(","))
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();

  URL.revokeObjectURL(url);
}

function csvEscape(value) {
  if (value === null || value === undefined) {
    return "";
  }

  const text = String(value);
  if (!text.includes(",") && !text.includes("\"") && !text.includes("\n")) {
    return text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

function updateStatus(element, message, tone = "") {
  element.textContent = message;
  element.classList.remove("error", "warn");
  if (tone) {
    element.classList.add(tone);
  }
}

function escapeHtml(input) {
  return String(input)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function createDataClient() {
  const config = window.FIREBASE_CONFIG || {};
  const hasFirebaseConfig = Boolean(config.apiKey && config.projectId);

  if (!hasFirebaseConfig || String(config.apiKey).startsWith("YOUR_")) {
    storageMode.textContent = "Storage: local browser fallback";
    updateStatus(formStatus, "Firebase config missing; using local browser storage.", "warn");
    return createLocalClient();
  }

  try {
    const app = initializeApp(config);
    const db = getFirestore(app);
    const itemsCollection = collection(db, "inventoryItems");
    storageMode.textContent = "Storage: Firebase Firestore";

    return {
      async create(payload) {
        await addDoc(itemsCollection, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      },
      async list() {
        const snapshot = await getDocs(itemsCollection);
        return snapshot.docs.map((entry) => normalizeFirebaseRow(entry.id, entry.data()));
      },
      async update(id, updates) {
        const reference = doc(db, "inventoryItems", id);
        await updateDoc(reference, {
          ...updates,
          updatedAt: serverTimestamp()
        });
      }
    };
  } catch (error) {
    storageMode.textContent = "Storage: local browser fallback";
    updateStatus(formStatus, `Firebase init failed; using local storage. ${error.message}`, "warn");
    return createLocalClient();
  }
}

function normalizeFirebaseRow(id, data) {
  const updatedAt = data.updatedAt?.toDate ? data.updatedAt.toDate() : null;
  const fallbackDate = data.updatedAtIso ? new Date(data.updatedAtIso) : new Date();
  const effective = updatedAt || fallbackDate;

  return {
    id,
    name: data.name || "",
    description: data.description || "",
    quantity: Number(data.quantity || 0),
    receiptDate: data.receiptDate || "",
    checkedBy: data.checkedBy || "",
    updatedAtLocale: effective.toLocaleString()
  };
}

function createLocalClient() {
  const key = "stockpilot-inventory";

  return {
    async create(payload) {
      const rows = read();
      rows.push({
        id: crypto.randomUUID(),
        ...payload
      });
      write(rows);
    },
    async list() {
      return read().map((row) => ({
        ...row,
        updatedAtLocale: new Date(row.updatedAtIso).toLocaleString()
      }));
    },
    async update(id, updates) {
      const rows = read();
      const index = rows.findIndex((row) => row.id === id);
      if (index === -1) {
        throw new Error("Inventory row not found.");
      }

      rows[index] = {
        ...rows[index],
        ...updates
      };
      write(rows);
    }
  };

  function read() {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return [];
    }

    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  function write(rows) {
    localStorage.setItem(key, JSON.stringify(rows));
  }
}
