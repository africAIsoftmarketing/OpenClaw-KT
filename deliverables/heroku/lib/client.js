"use client";
import { createContext, useContext } from "react";

const TOKEN_KEY = "oc_token";

export const clientAuth = {
  get: () => (typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export async function apiGet(path) {
  const r = await fetch(`/api${path}`, {
    headers: { Authorization: `Bearer ${clientAuth.get() || ""}` },
    cache: "no-store",
  });
  if (r.status === 401 && typeof window !== "undefined") {
    clientAuth.clear();
    if (!window.location.pathname.includes("/login")) window.location.href = "/login";
  }
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

export async function apiPost(path, body = {}) {
  const r = await fetch(`/api${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${clientAuth.get() || ""}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

export async function apiPut(path, body = {}) {
  const r = await fetch(`/api${path}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${clientAuth.get() || ""}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
