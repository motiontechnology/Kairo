import {
  createBudgetTransaction,
  deleteBudgetTransaction,
  fetchBudgetData,
} from "../services/api.js";

let calendarYear = new Date().getFullYear();
let calendarMonth = new Date().getMonth();
let transactions = [];
let recurringConcepts = [];
let budgetRoot = null;
let activePeriod = getCurrentPeriod();
let savingsPctByPeriod = { Q1: 0, Q2: 0 };
let savingsStorageError = "";

const savingsStorageKey = "kairo_budget_savings_pct";

const currencyFormatter = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
});

export function calculateBiweeklySummary({
  period,
  recurringConcepts: concepts,
  transactions: movementList,
  savingsPct = 0,
}) {
  const fixedItems = concepts.filter(
    (item) =>
      item.default_tipo === "Gasto" &&
      getPeriodFromDueDay(item.due_day) === period,
  );
  const payrollItems = concepts.filter(
    (item) =>
      item.default_tipo === "Ingreso" &&
      getPeriodFromDueDay(item.due_day) === period,
  );
  const periodTransactions = movementList.filter(
    (item) => getTransactionPeriod(item) === period,
  );

  const extraIncome = periodTransactions
    .filter((item) => item.tipo === "Ingreso")
    .reduce((total, item) => total + item.amount, 0);
  const variableExpenses = periodTransactions
    .filter((item) => item.tipo === "Gasto")
    .reduce((total, item) => total + item.amount, 0);
  const committedExpenses = sumAmounts(fixedItems);
  const payrollIncome = sumAmounts(payrollItems);
  const incomeTotal = payrollIncome + extraIncome;
  const savingsAmount = incomeTotal * (clampPercentage(savingsPct) / 100);
  const available =
    incomeTotal - committedExpenses - variableExpenses - savingsAmount;

  return {
    fixedItems,
    periodTransactions,
    payrollIncome,
    extraIncome,
    incomeTotal,
    committedExpenses,
    variableExpenses,
    savingsAmount,
    available,
    availableBalance: available,
  };
}

export function mount({ root }) {
  const view = root.querySelector(".budget-page");
  if (!view) throw new Error("Budget view was not found.");

  budgetRoot = view;
  activePeriod = getCurrentPeriod();
  savingsStorageError = "";
  try {
    savingsPctByPeriod = loadSavingsPctByPeriod();
  } catch (error) {
    savingsPctByPeriod = { Q1: 0, Q2: 0 };
    console.error("Could not load Budget savings percentages:", error);
    savingsStorageError =
      `No se pudo cargar el porcentaje de ahorro: ${error.message}`;
    reportBudgetError(view, savingsStorageError);
  }

  const controller = new AbortController();
  const { signal } = controller;
  const form = view.querySelector("#presupuestoForm");
  const content = view.querySelector("#budgetContent");
  const dateInput = view.querySelector("#fecha_de_pago");
  const periodSelect = view.querySelector("#assigned_period");

  const today = new Date();
  calendarYear = today.getFullYear();
  calendarMonth = today.getMonth();

  view
    .querySelector("#prevMonth")
    .addEventListener("click", () => moveCalendarMonth(-1), { signal });
  view
    .querySelector("#nextMonth")
    .addEventListener("click", () => moveCalendarMonth(1), { signal });
  view.querySelector("#goToToday").addEventListener(
    "click",
    () => {
      const currentDate = new Date();
      calendarYear = currentDate.getFullYear();
      calendarMonth = currentDate.getMonth();
      renderBiweeklyCalendar();
    },
    { signal },
  );

  dateInput.value = getTodayIsoDate();
  periodSelect.value = activePeriod;

  setupTransactionPanel(view, signal);

  view.querySelectorAll("[data-budget-period]").forEach((button) => {
    button.addEventListener(
      "click",
      () => {
        activePeriod = button.dataset.budgetPeriod;
        periodSelect.value = activePeriod;
        renderDashboard();
      },
      { signal },
    );
  });

  const savingsInput = view.querySelector("#savingsPct");
  savingsInput.addEventListener(
    "input",
    () => updateSavingsPercentage(savingsInput, view, false),
    { signal },
  );
  savingsInput.addEventListener(
    "change",
    () => updateSavingsPercentage(savingsInput, view, true),
    { signal },
  );

  dateInput.addEventListener(
    "change",
    () => {
      periodSelect.value = getPeriodFromDate(dateInput.value);
    },
    { signal },
  );

  form.addEventListener(
    "submit",
    (event) => void saveTransaction(event, view),
    { signal },
  );

  content.addEventListener(
    "click",
    (event) => void handleTransactionAction(event, view),
    { signal },
  );

  renderDashboard();
  void synchronizeFromApi(view);

  return () => {
    controller.abort();
    if (budgetRoot === view) budgetRoot = null;
  };
}

function setupTransactionPanel(view, signal) {
  const layout = view.querySelector("#budgetLayout");
  const panel = view.querySelector("#transactionPanel");
  const toggle = view.querySelector("#toggleLeftPanel");
  const toggleText = view.querySelector("#panelToggleText");
  const backdrop = view.querySelector("#panelBackdrop");
  const responsivePanel = window.matchMedia("(max-width: 1279px)");

  function setPanelExpanded(isExpanded, restoreFocus = false) {
    const isDrawer = responsivePanel.matches;

    toggle.setAttribute("aria-expanded", String(isExpanded));
    toggle.setAttribute(
      "aria-label",
      isDrawer
        ? isExpanded
          ? "Cerrar panel de nueva transacción"
          : "Abrir panel de nueva transacción"
        : isExpanded
          ? "Contraer panel de registro"
          : "Expandir panel de registro",
    );
    toggleText.textContent = isDrawer
      ? isExpanded
        ? "Cerrar"
        : "Abrir"
      : isExpanded
        ? "Contraer"
        : "Expandir";

    layout.classList.toggle("is-panel-collapsed", !isExpanded);
    backdrop.hidden = !isExpanded || !isDrawer;

    if (isDrawer && isExpanded) {
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
    } else {
      panel.removeAttribute("role");
      panel.removeAttribute("aria-modal");
      if (restoreFocus) toggle.focus();
    }
  }

  setPanelExpanded(!responsivePanel.matches);

  toggle.addEventListener(
    "click",
    () => {
      const isExpanded = toggle.getAttribute("aria-expanded") === "true";
      setPanelExpanded(!isExpanded);
      if (!isExpanded && responsivePanel.matches) {
        view.querySelector("#nombre").focus();
      }
    },
    { signal },
  );

  backdrop.addEventListener("click", () => setPanelExpanded(false, true), {
    signal,
  });

  document.addEventListener(
    "keydown",
    (event) => {
      const isDrawerOpen =
        responsivePanel.matches &&
        toggle.getAttribute("aria-expanded") === "true";

      if (event.key === "Escape" && isDrawerOpen) {
        setPanelExpanded(false, true);
        return;
      }

      if (event.key !== "Tab" || !isDrawerOpen) return;

      const focusableElements = Array.from(
        panel.querySelectorAll(
          "button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]",
        ),
      );
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    },
    { signal },
  );

  responsivePanel.addEventListener(
    "change",
    (event) => setPanelExpanded(!event.matches),
    { signal },
  );
}

async function synchronizeFromApi(view) {
  try {
    const data = await fetchBudgetData();

    if (view !== budgetRoot || !view.isConnected) return;
    if (!Array.isArray(data.transactions)) {
      throw new Error(
        "The Budget response does not contain a transactions list.",
      );
    }

    const concepts = data.recurring_concepts ?? [];
    if (!Array.isArray(concepts)) {
      throw new Error("The recurring_concepts value must be a list.");
    }

    transactions = data.transactions.map(normalizeTransaction);
    recurringConcepts = concepts.map(normalizeRecurringConcept);

    reportBudgetError(view, savingsStorageError);
    renderDashboard();
  } catch (error) {
    if (view !== budgetRoot || !view.isConnected) return;

    console.error("Could not load Budget data:", error);
    reportBudgetError(
      view,
      `No se pudieron cargar los datos: ${error.message}`,
    );
    renderDashboard();
  }
}

function normalizeTransaction(row) {
  const date = normalizeIsoDate(row.fecha ?? row.fecha_de_pago);
  const amount = Number(row.monto_mensual ?? row.monto);

  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(
      `Invalid transaction amount for "${row.nombre ?? "unknown"}".`,
    );
  }
  if (row.tipo !== "Gasto" && row.tipo !== "Ingreso") {
    throw new Error(
      `Invalid transaction type for "${row.nombre ?? "unknown"}".`,
    );
  }

  return {
    id: row.id,
    nombre: String(row.nombre ?? ""),
    tipo: row.tipo,
    fecha_de_pago: date,
    assigned_period: row.assigned_period ?? "",
    amount,
  };
}

function normalizeRecurringConcept(row) {
  const amount = Number(row.default_monto);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(
      `Invalid recurring amount for "${row.nombre ?? "unknown"}".`,
    );
  }

  return {
    id: row.id,
    nombre: String(row.nombre ?? ""),
    default_tipo: row.default_tipo,
    default_monto: amount,
    due_day: Number(row.due_day),
  };
}

async function saveTransaction(event, view) {
  event.preventDefault();

  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const originalText = button.textContent;

  const payload = {
    nombre: view.querySelector("#nombre").value.trim(),
    fecha_de_pago: view.querySelector("#fecha_de_pago").value,
    monto_mensual: Number(view.querySelector("#monto_mensual").value),
    tipo: view.querySelector("#tipo").value,
    assigned_period: view.querySelector("#assigned_period").value,
  };

  if (!payload.nombre || !payload.fecha_de_pago || payload.monto_mensual <= 0) {
    reportBudgetError(
      view,
      "Completa el concepto, la fecha y un monto mayor a cero.",
    );
    return;
  }

  button.disabled = true;
  button.textContent = "Guardando...";

  try {
    await createBudgetTransaction(payload);
    await synchronizeFromApi(view);

    form.reset();
    view.querySelector("#fecha_de_pago").value = getTodayIsoDate();
    view.querySelector("#assigned_period").value = activePeriod;
    view.querySelector("#tipo").value = "Gasto";
  } catch (error) {
    reportBudgetError(
      view,
      `No se pudo guardar la transacción: ${error.message}`,
    );
    console.error("Could not save Budget transaction:", error);
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

async function handleTransactionAction(event, view) {
  const button = event.target.closest("[data-transaction-action]");
  if (!button) return;

  if (
    button.dataset.transactionAction !== "delete" ||
    !window.confirm("¿Eliminar este movimiento?")
  ) {
    return;
  }

  try {
    await deleteBudgetTransaction(button.dataset.transactionId);
    await synchronizeFromApi(view);
  } catch (error) {
    reportBudgetError(
      view,
      `No se pudo eliminar el movimiento: ${error.message}`,
    );
    console.error("Could not delete Budget transaction:", error);
  }
}

function renderDashboard() {
  if (!budgetRoot?.isConnected) return;

  const summary = calculateBiweeklySummary({
    period: activePeriod,
    recurringConcepts,
    transactions,
    savingsPct: savingsPctByPeriod[activePeriod],
  });

  renderPeriodControls();
  renderBiweeklyCalendar();
  renderSummary(summary);
  renderFixedExpenses(summary);
  renderTransactions(summary);
}

function renderPeriodControls() {
  const periodDescription = budgetRoot.querySelector("#periodDescription");

  periodDescription.textContent =
    activePeriod === "Q1"
      ? "Primera quincena · del día 1 al 15"
      : "Segunda quincena · del día 16 al último día del mes";

  budgetRoot.querySelectorAll("[data-budget-period]").forEach((button) => {
    const isSelected = button.dataset.budgetPeriod === activePeriod;
    button.setAttribute("aria-pressed", String(isSelected));
    button.classList.toggle("border-blue-500", isSelected);
    button.classList.toggle("bg-blue-600", isSelected);
    button.classList.toggle("text-white", isSelected);
    button.classList.toggle("text-slate-300", !isSelected);
  });
}

function renderSummary(summary) {
  const savingsInput = budgetRoot.querySelector("#savingsPct");
  const savingsPercentage = savingsPctByPeriod[activePeriod];

  budgetRoot.querySelector("#incomeTotal").textContent =
    currencyFormatter.format(summary.incomeTotal);
  budgetRoot.querySelector("#committedTotal").textContent =
    currencyFormatter.format(summary.committedExpenses);
  budgetRoot.querySelector("#variableTotal").textContent =
    currencyFormatter.format(summary.variableExpenses);
  budgetRoot.querySelector("#savingsTotal").textContent =
    currencyFormatter.format(summary.savingsAmount);
  budgetRoot.querySelector("#availableTotal").textContent =
    currencyFormatter.format(summary.available);
  budgetRoot.querySelector("#savingsPctDescription").textContent =
    `${savingsPercentage}% de los ingresos`;
  if (document.activeElement !== savingsInput) {
    savingsInput.value = String(savingsPercentage);
  }
}

function updateSavingsPercentage(input, view, normalizeInput) {
  const percentage = clampPercentage(input.value);
  savingsPctByPeriod[activePeriod] = percentage;

  if (
    normalizeInput ||
    (input.value !== "" && Number(input.value) !== percentage)
  ) {
    input.value = String(percentage);
  }

  try {
    localStorage.setItem(
      savingsStorageKey,
      JSON.stringify(savingsPctByPeriod),
    );
    if (savingsStorageError) {
      if (
        view.querySelector("#budgetError").textContent === savingsStorageError
      ) {
        reportBudgetError(view, "");
      }
      savingsStorageError = "";
    }
  } catch (error) {
    console.error("Could not save Budget savings percentages:", error);
    savingsStorageError =
      `No se pudo guardar el porcentaje de ahorro: ${error.message}`;
    reportBudgetError(view, savingsStorageError);
  }

  renderDashboard();
}

function loadSavingsPctByPeriod() {
  const storedValue = localStorage.getItem(savingsStorageKey);
  if (storedValue === null) return { Q1: 0, Q2: 0 };

  const parsedValue = JSON.parse(storedValue);
  if (
    parsedValue === null ||
    typeof parsedValue !== "object" ||
    Array.isArray(parsedValue)
  ) {
    throw new Error("The saved savings percentages are not a valid object.");
  }

  return {
    Q1: loadStoredPercentage(parsedValue.Q1),
    Q2: loadStoredPercentage(parsedValue.Q2),
  };
}

function loadStoredPercentage(value) {
  if (value === undefined) return 0;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("A saved savings percentage is not a valid number.");
  }
  return clampPercentage(value);
}

function clampPercentage(value) {
  const percentage = Number(value);
  if (!Number.isFinite(percentage)) return 0;
  return Math.min(100, Math.max(0, percentage));
}

function renderFixedExpenses(summary) {
  const list = budgetRoot.querySelector("#fixedExpensesList");
  const total = budgetRoot.querySelector("#fixedListTotal");

  total.textContent = currencyFormatter.format(summary.committedExpenses);
  list.replaceChildren();

  if (summary.fixedItems.length === 0) {
    list.appendChild(
      createEmptyMessage("No hay gastos fijos para esta quincena."),
    );
    return;
  }

  summary.fixedItems.forEach((item) => {
    const row = document.createElement("li");
    row.className =
      "flex items-center justify-between gap-3 rounded-lg bg-slate-950/70 px-3 py-2";

    const name = document.createElement("span");
    name.className = "truncate text-sm font-medium text-slate-200";
    name.textContent = item.nombre;

    const amount = document.createElement("span");
    amount.className = "shrink-0 font-mono text-sm text-red-300";
    amount.textContent = currencyFormatter.format(item.default_monto);

    row.append(name, amount);
    list.appendChild(row);
  });
}

function renderTransactions(summary) {
  const list = budgetRoot.querySelector("#transactionsList");
  list.replaceChildren();

  if (summary.periodTransactions.length === 0) {
    list.appendChild(
      createEmptyMessage("No hay movimientos extras para esta quincena."),
    );
    return;
  }

  summary.periodTransactions.forEach((item) => {
    const row = document.createElement("li");
    row.className =
      "flex items-center justify-between gap-3 rounded-lg bg-slate-950/70 px-3 py-2";

    const details = document.createElement("div");
    details.className = "min-w-0";

    const name = document.createElement("p");
    name.className = "truncate text-sm font-medium text-slate-200";
    name.textContent = item.nombre;

    const metadata = document.createElement("p");
    metadata.className = "text-xs text-slate-400";
    metadata.textContent = `${formatDate(item.fecha_de_pago)} · ${item.tipo}`;

    details.append(name, metadata);

    const actions = document.createElement("div");
    actions.className = "flex shrink-0 items-center gap-2";

    const amount = document.createElement("span");
    amount.className = `font-mono text-sm ${
      item.tipo === "Ingreso" ? "text-emerald-400" : "text-amber-300"
    }`;
    amount.textContent = currencyFormatter.format(item.amount);

    actions.appendChild(amount);

    if (item.id !== undefined && item.id !== null) {
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.dataset.transactionAction = "delete";
      deleteButton.dataset.transactionId = String(item.id);
      deleteButton.className = "rounded p-1 text-slate-500 hover:text-red-400";
      deleteButton.setAttribute("aria-label", `Eliminar ${item.nombre}`);
      deleteButton.title = "Eliminar";
      deleteButton.textContent = "×";
      actions.appendChild(deleteButton);
    }

    row.append(details, actions);
    list.appendChild(row);
  });
}

function createEmptyMessage(message) {
  const item = document.createElement("li");
  item.className = "text-sm text-slate-500";
  item.textContent = message;
  return item;
}

function reportBudgetError(view, message) {
  const errorMessage = view.querySelector("#budgetError");
  errorMessage.textContent = message;
  errorMessage.hidden = !message;
}

function sumAmounts(items) {
  return items.reduce((total, item) => total + item.default_monto, 0);
}

function getPeriodFromDueDay(dueDay) {
  if (!Number.isFinite(dueDay)) return null;
  return dueDay <= 15 ? "Q1" : "Q2";
}

function getTransactionPeriod(transaction) {
  return (
    normalizePeriod(transaction.assigned_period) ??
    getPeriodFromDate(transaction.fecha_de_pago)
  );
}

function normalizePeriod(value) {
  const period = String(value ?? "").trim();
  if (/^(Q1|Quincena\s*1\b)/i.test(period)) return "Q1";
  if (/^(Q2|Quincena\s*2\b)/i.test(period)) return "Q2";
  return null;
}

function getPeriodFromDate(value) {
  const date = normalizeIsoDate(value);
  const day = Number(date.slice(8, 10));
  return day <= 15 ? "Q1" : "Q2";
}

function getCurrentPeriod() {
  return new Date().getDate() <= 15 ? "Q1" : "Q2";
}

function getTodayIsoDate() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeIsoDate(value) {
  const date = String(value ?? "").split("T")[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Invalid transaction date: "${value}".`);
  }
  return date;
}

function formatDate(value) {
  const [year, month, day] = normalizeIsoDate(value).split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function moveCalendarMonth(offset) {
  const nextMonth = new Date(calendarYear, calendarMonth + offset, 1);
  calendarYear = nextMonth.getFullYear();
  calendarMonth = nextMonth.getMonth();
  renderBiweeklyCalendar();
}

function renderBiweeklyCalendar() {
  if (!budgetRoot?.isConnected) return;

  const grid = budgetRoot.querySelector("#calendarGrid");
  const monthLabel = budgetRoot.querySelector("#calendarMonthLabel");
  if (!grid || !monthLabel) return;

  const viewedMonthDate = new Date(calendarYear, calendarMonth, 1);
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const firstWeekday = viewedMonthDate.getDay();
  const today = new Date();
  const isCurrentMonth =
    today.getFullYear() === calendarYear && today.getMonth() === calendarMonth;

  monthLabel.textContent = viewedMonthDate
    .toLocaleDateString("es-MX", { month: "long", year: "numeric" })
    .toLocaleUpperCase("es-MX");

  grid.replaceChildren();

  for (let index = 0; index < firstWeekday; index += 1) {
    const emptyCell = document.createElement("div");
    emptyCell.className = "min-h-24 rounded-lg border border-transparent";
    emptyCell.setAttribute("aria-hidden", "true");
    grid.appendChild(emptyCell);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const isSelectedPeriodDay =
      (activePeriod === "Q1" && day <= 15) ||
      (activePeriod === "Q2" && day > 15);
    const isToday = isCurrentMonth && today.getDate() === day;
    const cell = document.createElement("div");

    cell.className = [
      "min-h-24 rounded-lg border p-2",
      isSelectedPeriodDay
        ? "border-blue-700/70 bg-blue-950/40"
        : "border-slate-800 bg-slate-950",
      isToday ? "ring-1 ring-blue-400" : "",
    ]
      .filter(Boolean)
      .join(" ");
    cell.setAttribute(
      "aria-label",
      `${day} ${viewedMonthDate.toLocaleDateString("es-MX", { month: "long" })} ${calendarYear}`,
    );

    const dayHeader = document.createElement("div");
    dayHeader.className = "mb-1 flex items-center justify-between";

    const dayNumber = document.createElement("span");
    dayNumber.className = isToday
      ? "text-xs font-bold text-blue-300"
      : "text-xs font-bold text-slate-400";
    dayNumber.textContent = String(day);
    dayHeader.appendChild(dayNumber);

    if (isToday) {
      const todayBadge = document.createElement("span");
      todayBadge.className =
        "rounded bg-blue-600 px-1.5 text-[9px] font-bold uppercase text-white";
      todayBadge.textContent = "Hoy";
      dayHeader.appendChild(todayBadge);
    }

    const events = document.createElement("div");
    events.className = "max-h-16 space-y-1 overflow-y-auto";

    recurringConcepts
      .filter((concept) => {
        const dueDay = Number(concept.due_day);
        if (!Number.isFinite(dueDay) || dueDay < 1) return false;
        return Math.min(dueDay, daysInMonth) === day;
      })
      .forEach((concept) => {
        const conceptType =
          concept.default_tipo === "Ingreso" ? "Ingreso" : "Gasto fijo";
        const conceptClass =
          concept.default_tipo === "Ingreso"
            ? "border-emerald-800 bg-emerald-950 text-emerald-300"
            : "border-red-800 bg-red-950 text-red-300";

        events.appendChild(
          createCalendarEvent(
            `${conceptType} · ${concept.nombre}`,
            concept.default_monto,
            conceptClass,
          ),
        );
      });

    transactions
      .filter((transaction) => {
        const [year, month, transactionDay] = transaction.fecha_de_pago
          .split("-")
          .map(Number);
        return (
          year === calendarYear &&
          month === calendarMonth + 1 &&
          transactionDay === day
        );
      })
      .forEach((transaction) => {
        const isIncome = transaction.tipo === "Ingreso";
        const typeLabel = isIncome ? "Ingreso extra" : "Variable";
        const eventClass = isIncome
          ? "border-emerald-800 bg-emerald-950 text-emerald-300"
          : "border-amber-800 bg-amber-950 text-amber-300";

        events.appendChild(
          createCalendarEvent(
            `${typeLabel} · ${transaction.nombre}`,
            transaction.amount,
            eventClass,
          ),
        );
      });

    cell.append(dayHeader, events);
    grid.appendChild(cell);
  }
}

function createCalendarEvent(label, amount, className) {
  const event = document.createElement("div");
  event.className = `truncate rounded border px-1.5 py-0.5 text-[10px] font-medium ${className}`;
  event.title = `${label}: ${currencyFormatter.format(amount)}`;
  event.textContent = label;
  return event;
}