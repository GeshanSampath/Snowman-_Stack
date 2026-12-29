// When hosted, the backend has its own address. Everywhere else /api is forwarded to it.
const HOST = import.meta.env.VITE_API_HOST;
export const API_URL = HOST ? `https://${HOST}/api` : "/api";

const WAKE_LIMIT_MS = 100_000;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function isAwake() {
  try {
    const response = await fetch(`${API_URL}/health`, { cache: "no-store" });
    return response.ok && (await response.json()).status === "ok";
  } catch {
    return false;
  }
}

let waking = null;

// Resolves once the server answers. Only a hosted server sleeps, so elsewhere one try is enough.
export function wakeServer() {
  waking ??= (async () => {
    const giveUpAt = Date.now() + (HOST ? WAKE_LIMIT_MS : 0);
    while (!(await isAwake())) {
      if (Date.now() >= giveUpAt) throw new Error("The game server did not answer");
      await pause(3000);
    }
  })().finally(() => { waking = null; });
  return waking;
}

async function send(method, path, body, token) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path} failed: ${response.status}`);
  return response;
}

export async function login({ name, phone }) {
  await wakeServer();
  return (await send("POST", "/user/login", { name, phone })).json();
}

export async function saveScore({ id, token }, { score, timeTaken }) {
  await wakeServer();
  await send("PATCH", `/user/${id}/finish`, { score, timeTaken }, token);
}
