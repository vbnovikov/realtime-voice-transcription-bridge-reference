import { OpenAICompatibleRealtimeSession } from "./openaiCompatibleSession.js";
import type { AppConfig } from "../config/loadConfig.js";
import type { CallContext, RealtimeModelSession, RealtimeModelSessionFactory } from "../types.js";

export class OpenAICompatibleSessionFactory implements RealtimeModelSessionFactory {
  constructor(private readonly config: AppConfig) {}

  create(context: CallContext): RealtimeModelSession {
    return new OpenAICompatibleRealtimeSession(
      {
        apiKey: this.config.realtimeApiKey,
        betaHeader: this.config.realtimeBetaHeader,
        inputAudioFormat: this.config.realtimeInputAudioFormat,
        realtimeUrl: this.config.realtimeWsUrl,
        schema: this.config.extractionSchema,
        toolName: this.config.extractionToolName,
        transcriptionModel: this.config.realtimeTranscriptionModel
      },
      context
    );
  }
}
