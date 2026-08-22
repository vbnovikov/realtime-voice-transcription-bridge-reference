import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const configSchema = z.object({
  DOWNSTREAM_SIGNING_SECRET: z.string().default("local-development-signing-secret"),
  DOWNSTREAM_WEBHOOK_URL: z.string().url().default("https://hooks.example.com/realtime-events"),
  EXTRACTION_SCHEMA_PATH: z.string().min(1).default("examples/contact-intake.schema.json"),
  EXTRACTION_TOOL_NAME: z.string().min(1).default("emit_structured_update"),
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().int().positive().default(8080),
  PUBLIC_BASE_URL: z.string().url().default("https://voice-bridge.example.com"),
  REALTIME_API_KEY: z.string().default(""),
  REALTIME_BETA_HEADER: z.string().default("realtime=v1"),
  REALTIME_INPUT_AUDIO_FORMAT: z.string().default("g711_ulaw"),
  REALTIME_TRANSCRIPTION_MODEL: z.string().default("whisper-1"),
  REALTIME_WS_URL: z.string().url().default("wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview"),
  STREAM_PATH: z.string().min(1).default("/streams/twilio")
});

export interface AppConfig {
  downstreamSigningSecret: string;
  downstreamWebhookUrl: string;
  extractionSchema: Record<string, unknown>;
  extractionSchemaPath: string;
  extractionToolName: string;
  nodeEnv: string;
  port: number;
  publicBaseUrl: string;
  realtimeApiKey: string;
  realtimeBetaHeader: string;
  realtimeInputAudioFormat: string;
  realtimeTranscriptionModel: string;
  realtimeWsUrl: string;
  streamPath: string;
}

function loadJsonFile(path: string): Record<string, unknown> {
  const raw = readFileSync(resolve(process.cwd(), path), "utf8");
  const parsed = JSON.parse(raw) as unknown;

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Extraction schema must be a JSON object.");
  }

  return parsed as Record<string, unknown>;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = configSchema.parse(env);

  // Local defaults make demos easy, but production should never silently run
  // without an explicit realtime credential.
  if (parsed.NODE_ENV === "production" && !parsed.REALTIME_API_KEY) {
    throw new Error("REALTIME_API_KEY is required in production.");
  }

  return {
    downstreamSigningSecret: parsed.DOWNSTREAM_SIGNING_SECRET,
    downstreamWebhookUrl: parsed.DOWNSTREAM_WEBHOOK_URL,
    extractionSchema: loadJsonFile(parsed.EXTRACTION_SCHEMA_PATH),
    extractionSchemaPath: parsed.EXTRACTION_SCHEMA_PATH,
    extractionToolName: parsed.EXTRACTION_TOOL_NAME,
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    publicBaseUrl: parsed.PUBLIC_BASE_URL.replace(/\/+$/, ""),
    realtimeApiKey: parsed.REALTIME_API_KEY,
    realtimeBetaHeader: parsed.REALTIME_BETA_HEADER,
    realtimeInputAudioFormat: parsed.REALTIME_INPUT_AUDIO_FORMAT,
    realtimeTranscriptionModel: parsed.REALTIME_TRANSCRIPTION_MODEL,
    realtimeWsUrl: parsed.REALTIME_WS_URL,
    streamPath: parsed.STREAM_PATH.startsWith("/") ? parsed.STREAM_PATH : `/${parsed.STREAM_PATH}`
  };
}
