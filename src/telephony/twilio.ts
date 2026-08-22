import { parse as parseQueryString } from "node:querystring";
import type { CallContext, TelephonyEvent } from "../types.js";

export interface TwilioVoiceRequest {
  body: string;
  headers?: Record<string, string | string[] | undefined>;
}

function getString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// TwiML is XML, and the stream URL includes provider-supplied call metadata.
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function parseTwilioFormBody(body: string): Record<string, string> {
  const parsed = parseQueryString(body);

  return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, Array.isArray(value) ? value[0] || "" : value || ""]));
}

export function buildTwilioStreamUrl(input: {
  callId: string;
  caller: string;
  publicBaseUrl: string;
  streamPath: string;
}): string {
  const base = input.publicBaseUrl.replace(/^http/i, "ws").replace(/\/+$/, "");
  const path = input.streamPath.startsWith("/") ? input.streamPath : `/${input.streamPath}`;
  const url = new URL(`${base}${path}`);

  url.searchParams.set("callId", input.callId || "unknown");
  url.searchParams.set("from", input.caller || "unknown");

  return url.toString();
}

export function buildTwilioVoiceResponse(input: {
  callId: string;
  caller: string;
  publicBaseUrl: string;
  streamPath: string;
}): string {
  const streamUrl = buildTwilioStreamUrl(input);

  return `
<Response>
  <Start>
    <Stream name="realtime-voice-bridge" track="inbound_track" url="${escapeXml(streamUrl)}" />
  </Start>
  <Pause length="60" />
</Response>`.trim();
}

export function parseTwilioVoiceWebhook(body: string): { callId: string; caller: string } {
  const parsed = parseTwilioFormBody(body);

  return {
    callId: parsed.CallSid || parsed.CallSid || "unknown",
    caller: parsed.From || "unknown"
  };
}

function contextFromStartMessage(input: Record<string, unknown>, fallback: Partial<CallContext>): CallContext {
  const start = input.start && typeof input.start === "object" ? (input.start as Record<string, unknown>) : {};
  const customParameters =
    start.customParameters && typeof start.customParameters === "object"
      ? (start.customParameters as Record<string, unknown>)
      : {};

  return {
    callId: getString(start.callSid) || getString(customParameters.callId) || fallback.callId || "unknown",
    caller: getString(customParameters.from) || fallback.caller || "unknown",
    provider: "twilio",
    streamId: getString(start.streamSid) || fallback.streamId || "unknown"
  };
}

export function parseTwilioMediaMessage(raw: string, fallback: Partial<CallContext> = {}): TelephonyEvent | null {
  let input: Record<string, unknown>;

  try {
    // Provider WebSocket frames are the external trust boundary; normalize
    // them before the bridge or model adapter sees any provider-specific shape.
    input = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }

  const event = getString(input.event);

  if (event === "start") {
    return {
      context: contextFromStartMessage(input, fallback),
      event: "start"
    };
  }

  if (event === "media") {
    const media = input.media && typeof input.media === "object" ? (input.media as Record<string, unknown>) : {};
    const payload = getString(media.payload);

    if (!payload) return null;

    return {
      audioBase64: payload,
      event: "media",
      sequenceNumber: Number.isFinite(Number(input.sequenceNumber)) ? Number(input.sequenceNumber) : null
    };
  }

  if (event === "stop") {
    return {
      event: "stop",
      reason: "provider_stop"
    };
  }

  return null;
}
