import { createHmac, randomUUID } from "node:crypto";

export function createEventId(prefix = "evt"): string {
  return `${prefix}_${randomUUID().replace(/-/g, "")}`;
}

export function hmacSha256Hex(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function signedWebhookHeaders(input: {
  body: string;
  secret: string;
  timestampSeconds: number;
}): Record<string, string> {
  const message = `${input.timestampSeconds}.${input.body}`;

  return {
    "Content-Type": "application/json",
    "X-Reference-Signature": `sha256=${hmacSha256Hex(input.secret, message)}`,
    "X-Reference-Timestamp": String(input.timestampSeconds)
  };
}
