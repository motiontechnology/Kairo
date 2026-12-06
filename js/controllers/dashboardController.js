export function mount({ root }) {
  const date = root.querySelector("#dashboardDate");
  if (!date) return;

  const today = new Date();
  date.dateTime = today.toISOString().slice(0, 10);
  date.textContent = today.toLocaleDateString("es-MX", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
