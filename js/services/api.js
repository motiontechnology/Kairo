const N8N_BASE_URL = "https://356963.appsneubox.com/webhook";
const KAIRO_API_KEY = "kairo_9f8a7b6c5d4e3f2a1b0c";
const BUDGET_WEBHOOK_URL = `${N8N_BASE_URL}/kairo-budget`;

async function request(method, body = null) {
  const options = {
    method,
    headers: {
      Accept: "application/json",
    },
  };

  if (body && method !== "GET") {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  const response = await fetch(BUDGET_WEBHOOK_URL, options);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} en la solicitud a Budget`);
  }

  return response.json();
}
export function fetchBudgetData() {
  return request("GET");
}

export function createBudgetTransaction(transaction) {
  return request("POST", transaction);
}

export function markBudgetTransactionPaid(id) {
  return request("PATCH", { id, estatus: "PAGADO" });
}

export function deleteBudgetTransaction(id) {
  return request("DELETE", { id });
}