import { initRouter } from "./router.js";

const sidebar = document.getElementById("appSidebar");
const openSidebarButton = document.getElementById("openSidebar");
const closeSidebarButton = document.getElementById("closeSidebar");
const collapseSidebarButton = document.getElementById("collapseSidebar");
const sidebarBackdrop = document.getElementById("sidebarBackdrop");
const mobileViewport = window.matchMedia("(max-width: 760px)");

function setMobileSidebarOpen(isOpen, restoreFocus = false) {
  document.body.classList.toggle("sidebar-open", isOpen);
  sidebarBackdrop.hidden = !isOpen;
  openSidebarButton.setAttribute("aria-expanded", String(isOpen));
  if (restoreFocus) openSidebarButton.focus();
}

openSidebarButton.addEventListener("click", () => setMobileSidebarOpen(true));
closeSidebarButton.addEventListener("click", () => setMobileSidebarOpen(false, true));
sidebarBackdrop.addEventListener("click", () => setMobileSidebarOpen(false, true));

collapseSidebarButton.addEventListener("click", () => {
  const isCollapsed = document.body.classList.toggle("sidebar-collapsed");
  collapseSidebarButton.setAttribute("aria-pressed", String(isCollapsed));
  collapseSidebarButton.setAttribute(
    "aria-label",
    isCollapsed ? "Expandir navegación" : "Plegar navegación",
  );
  collapseSidebarButton.firstElementChild.textContent = isCollapsed ? "»" : "«";
});

sidebar.querySelectorAll("[data-route]").forEach((link) => {
  link.addEventListener("click", () => setMobileSidebarOpen(false));
});

mobileViewport.addEventListener("change", (event) => {
  setMobileSidebarOpen(false);
  if (event.matches) {
    document.body.classList.remove("sidebar-collapsed");
    collapseSidebarButton.setAttribute("aria-pressed", "false");
    collapseSidebarButton.setAttribute("aria-label", "Plegar navegación");
    collapseSidebarButton.firstElementChild.textContent = "«";
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.body.classList.contains("sidebar-open")) {
    setMobileSidebarOpen(false, true);
  }
});

initRouter(document.getElementById("app-view"));
