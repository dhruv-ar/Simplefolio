/**
 * Address of the Python API. Accepts a full URL ("https://api.example.com") or
 * a bare host and port ("plainly-api:10000"), which is what hosting platforms
 * hand out for private networking.
 */
export function apiUrl(): string {
  const raw = (process.env.API_URL ?? "http://localhost:8000").trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(raw) ? raw : `http://${raw}`;
}
