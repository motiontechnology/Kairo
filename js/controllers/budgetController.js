import {
  createBudgetTransaction,
  deleteBudgetTransaction,
  fetchBudgetData,
  markBudgetTransactionPaid,
} from "../services/api.js";

// Catálogo respaldo en caso de que la BD aún esté vacía
const catalogoConceptosBD = [
  "FLSmidth",
  "Aplazo",
  "Nómina Quincenal",
  "Telcel / Internet",
  "Servicios (CFE, Agua)",
  "Despensa",
  "Suscripciones (Netflix, Spotify)",
  "Fondo de Emergencia",
  "Gasolina / Transporte",
  "Inversión / Cetes",
];

// FLSmidth 2026 Payroll & Saving Fund Schedule
const PAYROLL_CALENDAR_2026 = [
  { date: "2026-01-14", label: "Nómina Q1 Ene", type: "payroll" },
  { date: "2026-01-29", label: "Nómina Q2 Ene + Fondo Ahorro", type: "saving_fund" },
  { date: "2026-02-13", label: "Nómina Q1 Feb", type: "payroll" },
  { date: "2026-02-27", label: "Nómina Q2 Feb", type: "payroll" },
  { date: "2026-03-13", label: "Nómina Q1 Mar", type: "payroll" },
  { date: "2026-03-30", label: "Nómina Q2 Mar", type: "payroll" },
  { date: "2026-04-14", label: "Nómina Q1 Abr", type: "payroll" },
  { date: "2026-04-29", label: "Nómina Q2 Abr", type: "payroll" },
  { date: "2026-05-14", label: "Nómina Q1 May", type: "payroll" },
  { date: "2026-05-29", label: "Nómina Q2 May", type: "payroll" },
  { date: "2026-06-12", label: "Nómina Q1 Jun", type: "payroll" },
  { date: "2026-06-29", label: "Nómina Q2 Jun", type: "payroll" },
  { date: "2026-07-14", label: "Nómina Q1 Jul", type: "payroll" },
  { date: "2026-07-30", label: "Nómina Q2 Jul + Fondo Ahorro", type: "saving_fund" },
  { date: "2026-08-14", label: "Nómina Q1 Ago", type: "payroll" },
  { date: "2026-08-28", label: "Nómina Q2 Ago", type: "payroll" },
  { date: "2026-09-14", label: "Nómina Q1 Sep", type: "payroll" },
  { date: "2026-09-29", label: "Nómina Q2 Sep", type: "payroll" },
  { date: "2026-10-14", label: "Nómina Q1 Oct", type: "payroll" },
  { date: "2026-10-29", label: "Nómina Q2 Oct", type: "payroll" },
  { date: "2026-11-13", label: "Nómina Q1 Nov", type: "payroll" },
  { date: "2026-11-27", label: "Nómina Q2 Nov", type: "payroll" },
  { date: "2026-12-11", label: "Nómina Q1 Dic", type: "payroll" },
  { date: "2026-12-18", label: "Nómina Q2 Dic", type: "payroll" },
];

function getPayrollEventsForDate(isoDate) {
  return PAYROLL_CALENDAR_2026.filter((item) => item.date === isoDate).map(
    (item) => ({
      title: item.label,
      colorClass: item.type === "saving_fund" ? "dot-ahorro" : "dot-nomina",
      badgeColor: item.type === "saving_fund" ? "#3b82f6" : "#10b981",
    }),
  );
}

let transacciones = [];
let budgetRoot = null;
let mesCalendario = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
const formatoMoneda = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
});

export function mount({ root }) {
  const view = root.querySelector(".budget-page");
  if (!view) throw new Error("No se encontró la vista Budget");
  budgetRoot = view;

  const controller = new AbortController();
  const { signal } = controller;
  const statusSelect = view.querySelector("#estatus");
  const form = view.querySelector("#presupuestoForm");
  const budgetContent = view.querySelector("#budgetContent");
  mesCalendario = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  setupTransactionPanel(view, signal);
  cargarConceptosSelect(view);

  statusSelect.addEventListener(
    "change",
    (event) => {
      const tipoSelect = view.querySelector("#tipo");
      if (event.target.value === "AHORRO") {
        tipoSelect.value = "Ingreso";
        tipoSelect.disabled = true;
        tipoSelect.classList.add("opacity-50", "cursor-not-allowed");
      } else {
        tipoSelect.disabled = false;
        tipoSelect.classList.remove("opacity-50", "cursor-not-allowed");
      }
    },
    { signal },
  );

  form.addEventListener(
    "submit",
    (event) => void guardarTransaccion(event, view),
    { signal },
  );
  budgetContent.addEventListener(
    "click",
    (event) => void manejarAccionTabla(event, view),
    { signal },
  );
  view.querySelector("#calMesAnterior").addEventListener(
    "click",
    () => navegarCalendario(-1),
    { signal },
  );
  view.querySelector("#calMesSiguiente").addEventListener(
    "click",
    () => navegarCalendario(1),
    { signal },
  );
  view.querySelector("#calMesHoy").addEventListener(
    "click",
    () => {
      const hoy = new Date();
      mesCalendario = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
      renderizarCalendario();
    },
    { signal },
  );

  void sincronizarDesdeBD(view);
  return () => {
    controller.abort();
    if (budgetRoot === view) budgetRoot = null;
  };
}

function setupTransactionPanel(view, signal) {
  const budgetLayout = view.querySelector("#budgetLayout");
  const transactionPanel = view.querySelector("#transactionPanel");
  const panelToggle = view.querySelector("#toggleLeftPanel");
  const panelToggleText = view.querySelector("#panelToggleText");
  const panelBackdrop = view.querySelector("#panelBackdrop");
  const responsivePanel = window.matchMedia("(max-width: 1279px)");

  function setPanelExpanded(isExpanded, restoreFocus = false) {
    const isDrawer = responsivePanel.matches;
    panelToggle.setAttribute("aria-expanded", String(isExpanded));
    panelToggle.setAttribute(
      "aria-label",
      isDrawer
        ? isExpanded
          ? "Cerrar panel de nueva transacción"
          : "Abrir panel de nueva transacción"
        : isExpanded
          ? "Contraer panel de registro"
          : "Expandir panel de registro",
    );
    panelToggleText.textContent = isDrawer
      ? isExpanded
        ? "Cerrar"
        : "Abrir"
      : isExpanded
        ? "Contraer"
        : "Expandir";
    budgetLayout.classList.toggle("is-panel-collapsed", !isExpanded);
    panelBackdrop.hidden = !isExpanded || !isDrawer;

    if (isDrawer && isExpanded) {
      transactionPanel.setAttribute("role", "dialog");
      transactionPanel.setAttribute("aria-modal", "true");
    } else {
      transactionPanel.removeAttribute("role");
      transactionPanel.removeAttribute("aria-modal");
      if (restoreFocus) panelToggle.focus();
    }
  }

  setPanelExpanded(!responsivePanel.matches);

  panelToggle.addEventListener(
    "click",
    () => {
      const isExpanded = panelToggle.getAttribute("aria-expanded") === "true";
      setPanelExpanded(!isExpanded);
      if (!isExpanded && responsivePanel.matches) {
        view.querySelector("#nombre").focus();
      }
    },
    { signal },
  );
  panelBackdrop.addEventListener(
    "click",
    () => setPanelExpanded(false, true),
    { signal },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      const isDrawerOpen =
        responsivePanel.matches &&
        panelToggle.getAttribute("aria-expanded") === "true";

      if (event.key === "Escape" && isDrawerOpen) {
        setPanelExpanded(false, true);
        return;
      }

      if (event.key === "Tab" && isDrawerOpen) {
        const focusableElements = Array.from(
          transactionPanel.querySelectorAll(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]',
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

function cargarConceptosSelect(view) {
  const select = view.querySelector("#nombre");
  select.innerHTML =
    '<option value="" disabled selected>Selecciona un concepto...</option>';
  catalogoConceptosBD.forEach((concepto) => {
    const option = document.createElement("option");
    option.value = concepto;
    option.textContent = concepto;
    select.appendChild(option);
  });
}

async function sincronizarDesdeBD(view = budgetRoot) {
  try {
    const data = await fetchBudgetData();
    if (view !== budgetRoot || !view?.isConnected) return;
    if (!Array.isArray(data.transactions)) {
      throw new Error("La respuesta de Budget no contiene una lista de transacciones.");
    }

    transacciones = data.transactions.map((row) => ({
      id: Number(row.id),
      nombre: row.nombre,
      estatus: row.estatus,
      fecha_de_pago: row.fecha_de_pago.split("T")[0],
      monto_mensual: parseFloat(row.monto_mensual),
      monto_quincenal: parseFloat(row.monto_mensual) / 2,
      monto_semanal: parseFloat(row.monto_mensual) / 4,
      // Si ya está PAGADO, el monto restante por pagar de ese ítem es 0
      restante: row.estatus === "PAGADO" ? 0 : parseFloat(row.monto_mensual),
      balance: row.tipo === "Ingreso" ? "POSITIVO" : "NEGATIVO",
      assigned_period: row.assigned_period || "",
    }));

    if (Array.isArray(data.payroll_dates) && data.payroll_dates.length > 0) {
      const periodSelect = view.querySelector("#assigned_period");
      periodSelect.replaceChildren();
      data.payroll_dates.forEach((period) => {
        const payDate = period.pay_date.split("T")[0];
        const option = document.createElement("option");
        option.value = `${period.label} (${payDate})`;
        option.textContent = `${period.label} - ${payDate}`;
        periodSelect.appendChild(option);
      });

      const extraOption = document.createElement("option");
      extraOption.value = "Ingreso Extra";
      extraOption.textContent = "Ingreso Extra / Libre";
      periodSelect.appendChild(extraOption);
    }

    reportBudgetError(view, "");
    renderizarTabla();
  } catch (err) {
    if (view !== budgetRoot || !view?.isConnected) return;
    console.error("Error sincronizando con n8n:", err);
    reportBudgetError(
      view,
      `No se pudieron cargar las transacciones: ${err.message}`,
    );
    renderizarTabla();
  }
}

async function guardarTransaccion(event, view) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Guardando...";

  const status = view.querySelector("#estatus").value;
  const period = view.querySelector("#assigned_period");
  const payload = {
    nombre: view.querySelector("#nombre").value,
    estatus: status,
    fecha_de_pago: view.querySelector("#fecha_de_pago").value,
    monto_mensual: Number.parseFloat(view.querySelector("#monto_mensual").value),
    tipo: status === "AHORRO" ? "Ingreso" : view.querySelector("#tipo").value,
    assigned_period: period ? period.value : null,
  };

  try {
    await createBudgetTransaction(payload);
    await sincronizarDesdeBD(view);
    form.reset();
    const tipoSelect = view.querySelector("#tipo");
    tipoSelect.disabled = false;
    tipoSelect.classList.remove("opacity-50", "cursor-not-allowed");
  } catch (err) {
    reportBudgetError(view, `No se pudo guardar la transacción: ${err.message}`);
    console.error(err);
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

async function manejarAccionTabla(event, view) {
  const button = event.target.closest("[data-transaction-action]");
  if (!button) return;

  const transactionId = Number(button.dataset.transactionId);
  try {
    if (button.dataset.transactionAction === "mark-paid") {
      await markBudgetTransactionPaid(transactionId);
    } else if (
      button.dataset.transactionAction === "delete" &&
      window.confirm("¿Eliminar este movimiento de la base de datos?")
    ) {
      await deleteBudgetTransaction(transactionId);
    } else {
      return;
    }

    await sincronizarDesdeBD(view);
  } catch (err) {
    reportBudgetError(view, `No se pudo actualizar la transacción: ${err.message}`);
    console.error(err);
  }
}

function reportBudgetError(view, message) {
  const errorMessage = view.querySelector("#budgetError");
  errorMessage.textContent = message;
  errorMessage.hidden = !message;
}

function getBudgetElement(id) {
  return budgetRoot.querySelector(`#${id}`);
}

// ============================================================================
// RENDERIZADO DE TABLAS Y CÁLCULOS DE FLUJO NETO
// ============================================================================
function renderizarTabla() {
  if (!budgetRoot?.isConnected) return;
  const tbody = getBudgetElement("tablaBody");
  const tfoot = getBudgetElement("tablaFooter");
  const tbodyAh = getBudgetElement("tablaAhorroBody");
  const tfootAh = getBudgetElement("tablaAhorroFooter");
  renderizarResumenPagos();
  renderizarCalendario();

  tbody.innerHTML = "";
  tbodyAh.innerHTML = "";

  let sumMensual = 0,
    sumQuincenal = 0,
    sumSemanal = 0,
    sumRestante = 0;
  let sumAhMensual = 0,
    sumAhQuincenal = 0,
    sumAhSemanal = 0,
    sumAhRestante = 0;
  let hayPrincipal = false,
    hayAhorro = false;

  transacciones.forEach((item) => {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-slate-800/50 transition-colors";

    let badgeEstatus = "";
    if (item.estatus === "PAGADO") {
      badgeEstatus =
        '<span class="bg-emerald-900/40 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded text-xs font-bold tracking-wide">PAGADO</span>';
    } else if (item.estatus === "PENDIENTE") {
      badgeEstatus =
        '<span class="bg-red-900/40 text-red-400 border border-red-800 px-2 py-0.5 rounded text-xs font-bold tracking-wide">PENDIENTE</span>';
    } else if (item.estatus === "AHORRO") {
      badgeEstatus =
        '<span class="bg-blue-900/40 text-blue-400 border border-blue-800 px-2 py-0.5 rounded text-xs font-bold tracking-wide">AHORRO</span>';
    }

    const badgeBalance =
      item.balance === "POSITIVO"
        ? '<span class="bg-slate-800 text-emerald-400 px-2 py-1 rounded-md text-xs font-bold flex items-center justify-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> POSITIVO</span>'
        : '<span class="bg-slate-800 text-red-400 px-2 py-1 rounded-md text-xs font-bold flex items-center justify-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-red-400"></span> NEGATIVO</span>';

    const mult = item.balance === "NEGATIVO" ? -1 : 1;
    const valorCalculado = (valor) => formatoMoneda.format(valor * mult);

    // Etiqueta pequeña si tiene periodo/quincena asignada
    const tagPeriodo = item.assigned_period
      ? `<span class="block text-[10px] text-slate-400 font-normal">${item.assigned_period}</span>`
      : "";

    // Botón check rápido si está PENDIENTE
    const btnPagar =
      item.estatus === "PENDIENTE"
        ? `<button data-transaction-action="mark-paid" data-transaction-id="${item.id}" class="text-slate-400 hover:text-emerald-400 transition-colors p-1" title="Marcar como Pagado" aria-label="Marcar ${item.nombre} como pagado">
                 <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>
               </button>`
        : "";

    const btnQuitar = `
            <button data-transaction-action="delete" data-transaction-id="${item.id}" class="text-slate-500 hover:text-red-400 transition-colors p-1" title="Eliminar" aria-label="Eliminar ${item.nombre}">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
            </button>`;

    tr.innerHTML = `
            <td class="px-4 py-3">${badgeEstatus}</td>
            <td class="px-4 py-3 font-medium text-slate-200">${item.nombre}${tagPeriodo}</td>
            <td class="px-4 py-3 text-slate-400">${item.fecha_de_pago}</td>
            <td class="px-4 py-3 text-right text-slate-300 font-mono text-xs">${valorCalculado(item.monto_mensual)}</td>
            <td class="px-4 py-3 text-right text-slate-300 font-mono text-xs">${valorCalculado(item.monto_quincenal)}</td>
            <td class="px-4 py-3 text-right text-slate-300 font-mono text-xs">${valorCalculado(item.monto_semanal)}</td>
            <td class="px-4 py-3 text-right text-slate-300 font-mono text-xs">${valorCalculado(item.restante)}</td>
            <td class="px-4 py-3 flex justify-center">${badgeBalance}</td>
            <td class="px-4 py-3 text-center"><div class="flex items-center justify-center gap-1">${btnPagar}${btnQuitar}</div></td>
        `;

    if (item.estatus === "AHORRO") {
      tbodyAh.appendChild(tr);
      sumAhMensual += item.monto_mensual * mult;
      sumAhQuincenal += item.monto_quincenal * mult;
      sumAhSemanal += item.monto_semanal * mult;
      sumAhRestante += item.restante * mult;
      hayAhorro = true;
    } else {
      tbody.appendChild(tr);
      // Flujo Neto Real = Todos los ingresos del mes - Todos los gastos (pagados + pendientes)
      sumMensual += item.monto_mensual * mult;
      sumQuincenal += item.monto_quincenal * mult;
      sumSemanal += item.monto_semanal * mult;
      // Restante muestra exclusivamente lo que falta por pagar/cobrar en el mes
      sumRestante += item.restante * mult;
      hayPrincipal = true;
    }
  });

  if (!hayPrincipal) {
    tbody.innerHTML = `<tr><td colspan="9" class="text-center py-6 text-slate-500">Sin movimientos activos.</td></tr>`;
    tfoot.classList.add("hidden");
  } else {
    tfoot.classList.remove("hidden");
    getBudgetElement("totalMensual").textContent =
      formatoMoneda.format(sumMensual);
    getBudgetElement("totalMensual").className =
      `px-4 py-4 text-right font-mono text-sm ${sumMensual >= 0 ? "text-emerald-400" : "text-red-400"}`;

    getBudgetElement("totalQuincenal").textContent =
      formatoMoneda.format(sumQuincenal);
    getBudgetElement("totalQuincenal").className =
      `px-4 py-4 text-right font-mono text-sm ${sumQuincenal >= 0 ? "text-emerald-400" : "text-red-400"}`;

    getBudgetElement("totalSemanal").textContent =
      formatoMoneda.format(sumSemanal);
    getBudgetElement("totalSemanal").className =
      `px-4 py-4 text-right font-mono text-sm ${sumSemanal >= 0 ? "text-emerald-400" : "text-red-400"}`;

    getBudgetElement("totalRestante").textContent =
      formatoMoneda.format(sumRestante);
    getBudgetElement("totalRestante").className =
      `px-4 py-4 text-right font-mono text-sm ${sumRestante >= 0 ? "text-emerald-400" : "text-red-400"}`;
  }

  if (!hayAhorro) {
    tbodyAh.innerHTML = `<tr><td colspan="9" class="text-center py-6 text-slate-500">Aún no hay registros de ahorro.</td></tr>`;
    tfootAh.classList.add("hidden");
  } else {
    tfootAh.classList.remove("hidden");
    getBudgetElement("totalAhMensual").textContent =
      formatoMoneda.format(sumAhMensual);
    getBudgetElement("totalAhQuincenal").textContent =
      formatoMoneda.format(sumAhQuincenal);
    getBudgetElement("totalAhSemanal").textContent =
      formatoMoneda.format(sumAhSemanal);
    getBudgetElement("totalAhRestante").textContent =
      formatoMoneda.format(sumAhRestante);
  }
}

function renderizarResumenPagos() {
  const proximosLista = getBudgetElement("proximosPagosLista");
  const proximosTotal = getBudgetElement("proximosPagosTotal");
  const quincenaLista = getBudgetElement("pagosQuincenaLista");
  const quincenaTotal = getBudgetElement("pagosQuincenaTotal");
  const quincenaPeriodo = getBudgetElement("pagosQuincenaPeriodo");
  if (
    !proximosLista ||
    !proximosTotal ||
    !quincenaLista ||
    !quincenaTotal ||
    !quincenaPeriodo
  ) {
    return;
  }

  const hoy = new Date();
  const inicioQuincena = hoy.getDate() <= 15 ? 1 : 16;
  const finQuincena =
    hoy.getDate() <= 15
      ? 15
      : new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
  const inicioISO = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(inicioQuincena).padStart(2, "0")}`;
  const finISO = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(finQuincena).padStart(2, "0")}`;
  const esGastoPendiente = (item) =>
    item.estatus === "PENDIENTE" && item.balance === "NEGATIVO";
  const pagosPendientes = transacciones
    .filter(esGastoPendiente)
    .sort((a, b) => a.fecha_de_pago.localeCompare(b.fecha_de_pago));
  const pagosQuincena = transacciones
    .filter(
      (item) =>
        item.balance === "NEGATIVO" &&
        item.fecha_de_pago >= inicioISO &&
        item.fecha_de_pago <= finISO,
    )
    .sort((a, b) => a.fecha_de_pago.localeCompare(b.fecha_de_pago));

  const renderLista = (lista, items, vacio, limite) => {
    lista.replaceChildren();
    if (items.length === 0) {
      const mensaje = document.createElement("li");
      mensaje.className = "text-sm text-slate-500";
      mensaje.textContent = vacio;
      lista.appendChild(mensaje);
      return;
    }

    items.slice(0, limite).forEach((item) => {
      const fila = document.createElement("li");
      fila.className =
        "flex items-center justify-between gap-3 rounded-lg bg-slate-950/70 px-3 py-2";

      const detalle = document.createElement("div");
      detalle.className = "min-w-0";
      const concepto = document.createElement("p");
      concepto.className = "truncate text-sm font-medium text-slate-200";
      concepto.textContent = item.nombre;
      const fecha = document.createElement("p");
      fecha.className = "text-xs text-slate-400";
      const fechaCorta = new Date(
        `${item.fecha_de_pago}T00:00:00`,
      ).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
      fecha.textContent = `${fechaCorta} · ${item.estatus === "PAGADO" ? "Pagado" : "Pendiente"}`;
      detalle.append(concepto, fecha);

      const importe = document.createElement("span");
      importe.className = "shrink-0 text-sm font-mono text-slate-200";
      importe.textContent = formatoMoneda.format(item.monto_mensual);
      fila.append(detalle, importe);
      lista.appendChild(fila);
    });

    if (items.length > limite) {
      const mas = document.createElement("li");
      mas.className = "pt-1 text-xs text-slate-500";
      mas.textContent = `y ${items.length - limite} pago(s) más`;
      lista.appendChild(mas);
    }
  };

  proximosTotal.textContent = formatoMoneda.format(
    pagosPendientes.reduce((total, item) => total + item.monto_mensual, 0),
  );
  renderLista(
    proximosLista,
    pagosPendientes,
    "No hay pagos pendientes.",
    5,
  );

  const nombreMes = hoy.toLocaleDateString("es-MX", { month: "long" });
  quincenaPeriodo.textContent = `${inicioQuincena}–${finQuincena} de ${nombreMes}`;
  quincenaTotal.textContent = formatoMoneda.format(
    pagosQuincena.reduce(
      (total, item) =>
        total + (item.estatus === "PENDIENTE" ? item.monto_mensual : 0),
      0,
    ),
  );
  renderLista(
    quincenaLista,
    pagosQuincena,
    "No hay pagos programados para esta quincena.",
    6,
  );
}

function renderizarCalendario() {
  const grid = getBudgetElement("calendarioGrid");
  const titulo = getBudgetElement("calMesTitulo");
  if (!grid || !titulo) return;

  const hoy = new Date();
  const anio = mesCalendario.getFullYear();
  const mes = mesCalendario.getMonth(); // 0 - 11

  const nombreMes = new Date(anio, mes, 1).toLocaleDateString("es-MX", {
    month: "long",
    year: "numeric",
  });
  titulo.textContent = nombreMes;

  const primerDiaSemana = new Date(anio, mes, 1).getDay(); // 0 (Dom) - 6 (Sáb)
  const diasEnMes = new Date(anio, mes + 1, 0).getDate();

  grid.innerHTML = "";

  // Celdas vacías antes del día 1
  for (let i = 0; i < primerDiaSemana; i++) {
    const empty = document.createElement("div");
    empty.className =
      "min-h-[84px] bg-slate-950/40 rounded-lg border border-slate-800/40";
    grid.appendChild(empty);
  }

  // Días del mes
  for (let dia = 1; dia <= diasEnMes; dia++) {
    const fechaISO = `${anio}-${String(mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    const esHoy =
      anio === hoy.getFullYear() &&
      mes === hoy.getMonth() &&
      dia === hoy.getDate();

    // Filtrar movimientos de este día
    const eventosDia = transacciones.filter(
      (t) => t.fecha_de_pago === fechaISO,
    );
    const eventosNomina = getPayrollEventsForDate(fechaISO);

    const celda = document.createElement("div");
    celda.className = `min-h-[84px] p-2 rounded-lg border transition-colors flex flex-col justify-between ${
      esHoy
        ? "bg-slate-800/80 border-blue-500 ring-1 ring-blue-500/40"
        : "bg-slate-950 border-slate-800 hover:border-slate-700"
    }`;

    // Encabezado del número de día
    const headerDia = `
            <div class="flex justify-between items-center mb-1">
                <span class="text-xs font-bold ${esHoy ? "text-blue-400" : "text-slate-400"}">${dia}</span>
                ${esHoy ? '<span class="text-[9px] bg-blue-600 text-white px-1.5 rounded uppercase font-bold">Hoy</span>' : ""}
            </div>
        `;

    // Badges de transacciones del día
    const listaEventos = eventosDia
      .map((ev) => {
        let colorClass = "bg-red-950 text-red-300 border-red-800/70"; // PENDIENTE por defecto
        if (ev.estatus === "AHORRO") {
          colorClass = "bg-blue-950 text-blue-300 border-blue-800/70";
        } else if (ev.balance === "POSITIVO") {
          colorClass = "bg-emerald-950 text-emerald-300 border-emerald-800/70";
        } else if (ev.estatus === "PAGADO") {
          colorClass =
            "bg-slate-800 text-slate-400 border-slate-700 line-through";
        }

        return `
                <div class="text-[10px] px-1.5 py-0.5 rounded border truncate font-medium ${colorClass}" title="${ev.nombre}: ${formatoMoneda.format(ev.monto_mensual)}">
                    ${ev.nombre}
                </div>
            `;
      })
      .join("");

    const listaNomina = eventosNomina
      .map((ev) => {
        const colorClass =
          ev.colorClass === "dot-ahorro"
            ? "border-blue-800/70 bg-blue-950 text-blue-300"
            : "border-emerald-800/70 bg-emerald-950 text-emerald-300";
        return `
          <div class="flex items-center gap-1.5 text-[10px] px-1.5 py-0.5 rounded border ${colorClass} truncate font-medium"
              title="${ev.title}">
            <span class="w-2 h-2 rounded-full shrink-0 ${ev.colorClass}" style="background-color: ${ev.badgeColor}"></span>
            <span class="truncate">${ev.title}</span>
          </div>
        `;
      })
      .join("");

    celda.innerHTML = `${headerDia}<div class="space-y-1 overflow-y-auto max-h-[60px]">${listaEventos}${listaNomina}</div>`;
    grid.appendChild(celda);
  }
}

function navegarCalendario(desplazamiento) {
  mesCalendario = new Date(
    mesCalendario.getFullYear(),
    mesCalendario.getMonth() + desplazamiento,
    1,
  );
  renderizarCalendario();
}
