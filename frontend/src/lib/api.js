import axios from "axios";

export const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

const TOKEN_KEY = "okt_token";

export const auth = {
  getToken: () => localStorage.getItem(TOKEN_KEY),
  setToken: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

const client = axios.create({ baseURL: API });
client.interceptors.request.use((cfg) => {
  const t = auth.getToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

client.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err?.response?.status === 401) {
      auth.clear();
      if (!window.location.pathname.includes("/login")) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(err);
  }
);

export const api = client;

// Auth
export const login = (password) => client.post("/auth/login", { password }).then((r) => r.data);
export const getHealth = () => client.get("/backends/health").then((r) => r.data);

// Bot status
export const getStatus = () => client.get("/bots/status").then((r) => r.data);
export const startBot = () => client.post("/bots/kt/start").then((r) => r.data);
export const stopBot = () => client.post("/bots/kt/stop").then((r) => r.data);

// Config
export const getConfig = () => client.get("/config/kt").then((r) => r.data);
export const putConfig = (values) => client.put("/config/kt", { values }).then((r) => r.data);

// Logs / signals
export const getLogs = (limit = 200) => client.get(`/logs/kt?limit=${limit}`).then((r) => r.data);
export const getSignals = (limit = 100) => client.get(`/signals?limit=${limit}`).then((r) => r.data);

// Backtest
export const runBacktest = (payload) => client.post("/backtest", payload).then((r) => r.data);

// Kraken market data (public)
export const getPairs = () => client.get("/market/pairs").then((r) => r.data);
export const getTicker = (pair) => client.get(`/market/ticker/${encodeURIComponent(pair)}`).then((r) => r.data);
export const getOHLC = (pair, interval = 60) =>
  client.get(`/market/ohlc/${encodeURIComponent(pair)}?interval=${interval}`).then((r) => r.data);
export const getOrderBook = (pair, count = 25) =>
  client.get(`/market/orderbook/${encodeURIComponent(pair)}?count=${count}`).then((r) => r.data);
export const getScanner = ({ quote = "USD", min_volume = 0, sort_by = "volume", limit = 50 } = {}) =>
  client.get(`/market/scanner?quote=${quote}&min_volume=${min_volume}&sort_by=${sort_by}&limit=${limit}`)
    .then((r) => r.data);

// Trading (private)
export const getBalance = () => client.get("/trading/balance").then((r) => r.data);
export const placeOrder = (payload) => client.post("/trading/order", payload).then((r) => r.data);
export const getOpenOrders = () => client.get("/trading/orders/open").then((r) => r.data);
export const getClosedOrders = () => client.get("/trading/orders/closed").then((r) => r.data);
export const cancelOrder = (txid) => client.post(`/trading/cancel/${encodeURIComponent(txid)}`).then((r) => r.data);

// Alerts
export const getAlerts = () => client.get("/alerts").then((r) => r.data);
export const createAlert = (payload) => client.post("/alerts", payload).then((r) => r.data);
export const deleteAlert = (id) => client.delete(`/alerts/${id}`).then((r) => r.data);

// LLM
export const getOpenrouterModels = () => client.get("/llm/openrouter/models").then((r) => r.data);
export const getLmstudioModels = () => client.get("/llm/lmstudio/models").then((r) => r.data);
export const getLlmPing = () => client.get("/llm/ping").then((r) => r.data);
export const llmQuery = (payload) => client.post("/llm/query", payload).then((r) => r.data);

export const wsUrl = () => {
  const t = auth.getToken();
  const base = BACKEND_URL.replace(/^http/, "ws");
  return `${base}/api/logs/kt/stream?token=${encodeURIComponent(t || "")}`;
};
