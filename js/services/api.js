const API_BASE_URL = "https://tu-instancia-n8n.neubox.net/webhook/budget";
const API_KEY = "bdg_9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} en la solicitud a Budget`);
  }

  if (options.method && options.method !== "GET") return null;
  return response.json();
}

export function fetchBudgetData(month) {
  return request(`/transactions?month=${encodeURIComponent(month)}`);
}

export function createBudgetTransaction(transaction) {
  return request("/transactions", {
    method: "POST",
    body: JSON.stringify(transaction),
  });
}

export function markBudgetTransactionPaid(id) {
  return request("/transactions/pay", {
    method: "PATCH",
    body: JSON.stringify({ id, estatus: "PAGADO" }),
  });
}

export function deleteBudgetTransaction(id) {
  return request(`/transactions?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
