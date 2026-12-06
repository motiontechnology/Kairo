export function mount({ root }) {
  const status = root.querySelector("#tradingStatus");
  if (status) {
    status.textContent = "Este módulo aún no tiene una fuente de datos conectada.";
  }
}
