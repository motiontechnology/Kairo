const N8N_BASE_URL = "https://356963.appsneubox.com/webhook/Select-mysql";
const KAIRO_API_KEY = "tu_token_secreto";
const BUDGET_WEBHOOK_URL = `${N8N_BASE_URL}/kairo-budget`;

async function request(action, payload = {}) {
  const response = await fetch(BUDGET_WEBHOOK_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-API-Key": KAIRO_API_KEY,
    },
    body: JSON.stringify({ action, ...payload }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} en la solicitud a Budget`);
  }

  return response.json();
}

export function fetchBudgetData() {
  return request("LIST");
}

export function createBudgetTransaction(transaction) {
  return request("CREATE", { transaction });
}

export function markBudgetTransactionPaid(id) {
  return request("MARK_PAID", { id, estatus: "PAGADO" });
}

export function deleteBudgetTransaction(id) {
  return request("DELETE", { id });
}