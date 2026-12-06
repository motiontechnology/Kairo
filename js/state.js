const state = {
  currentRoute: null,
  viewCache: new Map(),
};

export function getCurrentRoute() {
  return state.currentRoute;
}

export function setCurrentRoute(route) {
  state.currentRoute = route;
}

export function getCachedView(viewName) {
  return state.viewCache.get(viewName);
}

export function cacheView(viewName, markup) {
  state.viewCache.set(viewName, markup);
}
