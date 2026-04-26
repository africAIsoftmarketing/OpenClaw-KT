import { SignJWT, jwtVerify } from "jose";

const enc = new TextEncoder();
export const JWT_SECRET = () => enc.encode(process.env.NEXTAUTH_SECRET || "change-me-secret");

export async function issueToken(sub = "dashboard") {
  return await new SignJWT({ sub })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(JWT_SECRET());
}

export async function verifyToken(token) {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET());
    return payload;
  } catch {
    return null;
  }
}

export async function requireAuth(req) {
  const h = req.headers.get("authorization") || "";
  if (!h.toLowerCase().startsWith("bearer ")) return null;
  return await verifyToken(h.slice(7));
}
