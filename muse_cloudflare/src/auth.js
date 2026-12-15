// A ausência de configuração não libera o acesso.
const encoder = new TextEncoder();
export async function authorize(request, secret) {
  if (typeof secret !== "string" || !/^[a-fA-F0-9]{64}$/.test(secret)) return false;
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer ([a-fA-F0-9]{64})$/i.exec(header);
  if (!match) return false;
  const [a,b] = await Promise.all([
    crypto.subtle.digest("SHA-256",encoder.encode(match[1])),
    crypto.subtle.digest("SHA-256",encoder.encode(secret))
  ]);
  return crypto.subtle.timingSafeEqual(a,b);
}
