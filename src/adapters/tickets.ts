import { createHash } from "node:crypto";
import { Invalid } from "../core/contract.js";

export function validKey(key: string) {
  if (!/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(key))
    throw new Invalid("WIS009", "Expected a work item key");
  return key;
}
export function record(x: unknown): Record<string, unknown> {
  if (!x || typeof x !== "object" || Array.isArray(x))
    throw new Error("Invalid ticket response");
  return x as Record<string, unknown>;
}
export async function getTicket(url: URL, headers: Record<string, string>) {
  try {
    const response = await fetch(url, {
      headers,
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("Ticket HTTP " + response.status);
    return record(await response.json());
  } catch (e) {
    if (e instanceof Error && /^Ticket HTTP [0-9]{3}$/.test(e.message)) throw e;
    throw new Error("Ticket request failed or returned invalid data");
  }
}
export function digest(input: unknown) {
  const canonical = JSON.stringify(input, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, value[k]]),
        )
      : value,
  );
  return "sha256:" + createHash("sha256").update(canonical).digest("hex");
}
export type Ticket = {
  key: string;
  title: string;
  description: string;
  metadata: Record<string, string>;
  snapshot: Record<string, unknown>;
  questions: string[];
};
