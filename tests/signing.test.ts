import { describe, expect, it } from "vitest";
import { WebhookEventSink } from "../src/downstream/webhookSink.js";
import { hmacSha256Hex, signedWebhookHeaders } from "../src/security/signing.js";
import type { BridgeEvent } from "../src/types.js";

describe("signed downstream webhooks", () => {
  it("builds deterministic HMAC headers for receivers to verify", () => {
    const body = JSON.stringify({ ok: true });
    const headers = signedWebhookHeaders({
      body,
      secret: "shared-secret",
      timestampSeconds: 1_787_227_500
    });

    expect(headers["X-Reference-Timestamp"]).toBe("1787227500");
    expect(headers["X-Reference-Signature"]).toBe(`sha256=${hmacSha256Hex("shared-secret", `1787227500.${body}`)}`);
  });

  it("publishes event envelopes without leaking implementation-specific state", async () => {
    const calls: Array<{ body: string; headers: Headers; url: string }> = [];
    const sink = new WebhookEventSink({
      fetchImpl: async (url, init) => {
        calls.push({
          body: String(init?.body || ""),
          headers: new Headers(init?.headers),
          url: String(url)
        });

        return Response.json({ ok: true });
      },
      now: () => 1_787_227_500_000,
      signingSecret: "shared-secret",
      url: "https://hooks.example.com/realtime-events"
    });
    const event: BridgeEvent = {
      callId: "call-1",
      id: "evt-1",
      occurredAt: "2026-08-21T12:00:00.000Z",
      payload: { text: "hello" },
      sequence: 1,
      type: "transcript.final"
    };

    await sink.publish(event);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://hooks.example.com/realtime-events");
    expect(calls[0]?.headers.get("X-Reference-Signature")).toMatch(/^sha256=[a-f0-9]{64}$/);
    expect(JSON.parse(calls[0]?.body || "{}")).toEqual(event);
  });
});
