import WebSocket from "ws";
import { buildExtractionInstructions } from "./instructions.js";
import type { CallContext, RealtimeModelEvent, RealtimeModelSession } from "../types.js";

export interface OpenAICompatibleSessionOptions {
  apiKey: string;
  betaHeader: string;
  inputAudioFormat: string;
  realtimeUrl: string;
  schema: Record<string, unknown>;
  toolName: string;
  transcriptionModel: string;
}

function parseJson(value: WebSocket.RawData): Record<string, unknown> | null {
  try {
    return JSON.parse(value.toString()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseFunctionArguments(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  return null;
}

export function mapOpenAIRealtimeEvent(data: Record<string, unknown>, toolName: string): RealtimeModelEvent | null {
  if (data.type === "conversation.item.input_audio_transcription.completed") {
    const text = String(data.transcript || "").trim();
    return text ? { text, type: "transcript.final" } : null;
  }

  if (data.type === "response.function_call_arguments.done") {
    const name = String(data.name || "");
    const delta = name === toolName ? parseFunctionArguments(data.arguments) : null;
    return delta ? { delta, type: "structured.delta" } : null;
  }

  if (data.type === "error") {
    const error = data.error && typeof data.error === "object" ? (data.error as Record<string, unknown>) : {};
    return {
      message: String(error.message || "Realtime model session error."),
      type: "model.error"
    };
  }

  return null;
}

export class OpenAICompatibleRealtimeSession implements RealtimeModelSession {
  private handlers: Array<(event: RealtimeModelEvent) => void | Promise<void>> = [];
  private socket: WebSocket | null = null;

  constructor(
    private readonly options: OpenAICompatibleSessionOptions,
    private readonly context: CallContext
  ) {}

  onEvent(handler: (event: RealtimeModelEvent) => void | Promise<void>): void {
    this.handlers.push(handler);
  }

  async connect(): Promise<void> {
    this.socket = new WebSocket(this.options.realtimeUrl, {
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        "OpenAI-Beta": this.options.betaHeader
      }
    });

    await new Promise<void>((resolve, reject) => {
      if (!this.socket) return reject(new Error("Realtime socket was not initialized."));

      this.socket.once("open", () => {
        this.sendSessionUpdate();
        resolve();
      });
      this.socket.once("error", reject);
      this.socket.on("message", (raw) => {
        const parsed = parseJson(raw);
        if (!parsed) return;

        const event = mapOpenAIRealtimeEvent(parsed, this.options.toolName);
        if (event) void this.emit(event);
      });
    });
  }

  appendAudio(audioBase64: string): void {
    // Audio conversion belongs in the telephony adapter; this model boundary
    // expects the configured realtime input format.
    this.send({
      audio: audioBase64,
      type: "input_audio_buffer.append"
    });
  }

  close(): void {
    this.socket?.close();
  }

  private sendSessionUpdate(): void {
    // The tool schema is configuration, not product code, so the bridge can be
    // reused for different intake workflows without changing the model client.
    this.send({
      session: {
        input_audio_format: this.options.inputAudioFormat,
        input_audio_transcription: {
          model: this.options.transcriptionModel
        },
        instructions: buildExtractionInstructions(this.options.toolName),
        modalities: ["text"],
        tools: [
          {
            description: "Emit only newly observed or corrected structured fields from the live call.",
            name: this.options.toolName,
            parameters: this.options.schema,
            type: "function"
          }
        ],
        turn_detection: {
          silence_duration_ms: 500,
          threshold: 0.5,
          type: "server_vad"
        }
      },
      type: "session.update"
    });
    this.send({
      item: {
        content: [
          {
            text: `Start realtime extraction for call ${this.context.callId}.`,
            type: "input_text"
          }
        ],
        role: "user",
        type: "message"
      },
      type: "conversation.item.create"
    });
  }

  private send(payload: Record<string, unknown>): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
    }
  }

  private async emit(event: RealtimeModelEvent): Promise<void> {
    await Promise.all(this.handlers.map((handler) => handler(event)));
  }
}
