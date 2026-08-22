import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { WebSocketServer, type RawData } from "ws";
import type { AppConfig } from "../config/loadConfig.js";
import type { DownstreamEventSink, RealtimeModelSessionFactory, CallContext } from "../types.js";
import { VoiceBridgeSession } from "../bridge/bridgeSession.js";
import { buildTwilioVoiceResponse, parseTwilioMediaMessage, parseTwilioVoiceWebhook } from "../telephony/twilio.js";

export interface ServerDependencies {
  config: AppConfig;
  downstream: DownstreamEventSink;
  modelSessionFactory: RealtimeModelSessionFactory;
}

async function readRequestBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks).toString("utf8");
}

function sendJson(response: ServerResponse, status: number, body: Record<string, unknown>): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

function sendXml(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, { "Content-Type": "text/xml" });
  response.end(body);
}

function getUrl(request: IncomingMessage): URL {
  return new URL(request.url || "/", "http://localhost");
}

function contextFromStreamRequest(request: IncomingMessage): CallContext {
  const url = getUrl(request);

  return {
    callId: url.searchParams.get("callId") || "unknown",
    caller: url.searchParams.get("from") || "unknown",
    provider: "twilio",
    streamId: "pending"
  };
}

export function createBridgeServer(dependencies: ServerDependencies) {
  const server = createServer(async (request, response) => {
    const url = getUrl(request);

    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, {
        service: "realtime-voice-transcription-bridge-reference",
        status: "ok"
      });
      return;
    }

    if (request.method === "POST" && url.pathname === "/voice/twilio") {
      const body = await readRequestBody(request);
      const voice = parseTwilioVoiceWebhook(body);
      const twiml = buildTwilioVoiceResponse({
        callId: voice.callId,
        caller: voice.caller,
        publicBaseUrl: dependencies.config.publicBaseUrl,
        streamPath: dependencies.config.streamPath
      });

      // The voice webhook only returns routing instructions; secrets and
      // business state stay server-side instead of being embedded in TwiML.
      sendXml(response, 200, twiml);
      return;
    }

    sendJson(response, 404, { error: "not_found" });
  });
  const websocketServer = new WebSocketServer({ noServer: true });

  websocketServer.on("connection", (socket, request) => {
    const fallbackContext = contextFromStreamRequest(request);
    const modelSession = dependencies.modelSessionFactory.create(fallbackContext);
    const session = new VoiceBridgeSession({
      context: fallbackContext,
      downstream: dependencies.downstream,
      modelSession
    });

    socket.on("message", (raw: RawData) => {
      const event = parseTwilioMediaMessage(raw.toString(), fallbackContext);
      if (!event) return;

      void session.handleTelephonyEvent(event);
    });

    socket.on("close", () => {
      void session.handleTelephonyEvent({
        event: "stop",
        reason: "websocket_closed"
      });
    });
  });

  server.on("upgrade", (request, socket, head) => {
    const url = getUrl(request);

    // Keep WebSocket upgrades scoped to the media stream endpoint instead of
    // exposing every HTTP route as a long-lived socket entry point.
    if (url.pathname !== dependencies.config.streamPath) {
      socket.destroy();
      return;
    }

    websocketServer.handleUpgrade(request, socket, head, (websocket) => {
      websocketServer.emit("connection", websocket, request);
    });
  });

  return server;
}
