import {
  cacheView,
  getCachedView,
  setCurrentRoute,
} from "./state.js";

const routes = {
  dashboard: { view: "dashboard", title: "Dashboard", controller: "dashboard" },
  budget: { view: "budget", title: "Budget y Finanzas", controller: "budget" },
  coderfy: { view: "coderfy", title: "Coderfy para Docencia" },
  news: { view: "news", title: "Noticias y Correos" },
  learning: { view: "learning", title: "Aprendizaje y Roadmap" },
  trading: { view: "trading", title: "Trading: ByBit y Oro", controller: "trading" },
  "404": { view: "404", title: "Vista no encontrada" },
};

const controllers = {
  dashboard: () => import("./controllers/dashboardController.js"),
  budget: () => import("./controllers/budgetController.js"),
  trading: () => import("./controllers/tradingController.js"),
};

export function initRouter(appView) {
  let renderSequence = 0;
  let cleanupController = null;

  function getRouteFromHash() {
    const route = window.location.hash
      .replace(/^#\/?/, "")
      .split(/[/?]/)[0];
    if (route === "notes") return "dashboard";
    return route || "dashboard";
  }

  function updateNavigation(activeRoute) {
    document.querySelectorAll(".sidebar-navigation [data-route]").forEach((link) => {
      if (link.dataset.route === activeRoute) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function showLoadError(routeTitle, error) {
    appView.replaceChildren();
    const section = document.createElement("section");
    section.className = "error-panel";
    section.setAttribute("role", "alert");

    const heading = document.createElement("h2");
    heading.textContent = "No se pudo cargar la vista";
    const message = document.createElement("p");
    message.textContent = `${routeTitle}: ${error.message}`;
    const retry = document.createElement("a");
    retry.href = window.location.hash;
    retry.dataset.route = getRouteFromHash();
    retry.textContent = "Intentar de nuevo";

    section.append(heading, message, retry);
    appView.appendChild(section);
  }

  async function loadView(viewName) {
    const cachedMarkup = getCachedView(viewName);
    if (cachedMarkup !== undefined) return cachedMarkup;
    if (window.location.protocol === "file:") {
      throw new Error(
        "El router usa fetch para cargar vistas. Abre Kairo desde un servidor HTTP local, no desde file://.",
      );
    }

    const response = await fetch(new URL(`views/${viewName}.html`, document.baseURI));
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} al cargar views/${viewName}.html`);
    }

    const markup = await response.text();
    cacheView(viewName, markup);
    return markup;
  }

  async function renderRoute(routeKey) {
    const sequence = ++renderSequence;
    const route = routes[routeKey] || routes["404"];
    const activeRoute = routes[routeKey] ? routeKey : "404";

    if (cleanupController) {
      cleanupController();
      cleanupController = null;
    }

    setCurrentRoute(activeRoute);
    updateNavigation(activeRoute);
    document.title = `${route.title} | Kairo`;
    document.getElementById("pageTitle").textContent = route.title;

    try {
      const markup = await loadView(route.view);
      if (sequence !== renderSequence) return;

      appView.innerHTML = markup;
      appView.scrollTop = 0;

      if (route.controller) {
        const controllerModule = await controllers[route.controller]();
        if (sequence !== renderSequence) return;

        const cleanup = await controllerModule.mount({
          root: appView,
        });
        if (sequence !== renderSequence) {
          if (typeof cleanup === "function") cleanup();
          return;
        }
        cleanupController = typeof cleanup === "function" ? cleanup : null;
      }
      appView.focus({ preventScroll: true });
    } catch (error) {
      if (sequence !== renderSequence) return;
      console.error(`Error cargando la vista "${route.view}":`, error);
      showLoadError(route.title, error);
    }
  }

  function navigate(routeKey) {
    const normalizedRoute = routes[routeKey] ? routeKey : "404";
    const nextHash = `#/${normalizedRoute}`;
    if (window.location.hash === nextHash) {
      void renderRoute(normalizedRoute);
    } else {
      window.location.hash = nextHash;
    }
  }

  function handleNavigationClick(event) {
    const link = event.target.closest("[data-route]");
    if (!link || link.tagName !== "A") return;
    event.preventDefault();
    navigate(link.dataset.route);
  }

  function handleHashChange() {
    void renderRoute(getRouteFromHash());
  }

  document.addEventListener("click", handleNavigationClick);
  window.addEventListener("hashchange", handleHashChange);

  if (!window.location.hash) {
    window.history.replaceState(null, "", "#/dashboard");
  }
  void renderRoute(getRouteFromHash());

  return () => {
    renderSequence += 1;
    if (cleanupController) cleanupController();
    document.removeEventListener("click", handleNavigationClick);
    window.removeEventListener("hashchange", handleHashChange);
  };
}
