import { StateAccumulator } from "./stateAccumulator.js";
import { createEventId } from "../security/signing.js";
import type {
  BridgeEvent,
  CallContext,
  DownstreamEventSink,
  RealtimeModelEvent,
  RealtimeModelSession,
  TelephonyEvent
} from "../types.js";

export interface BridgeSessionOptions {
  context: CallContext;
  downstream: DownstreamEventSink;
  modelSession: RealtimeModelSession;
  now?: () => number;
}

export class VoiceBridgeSession {
  private readonly accumulator = new StateAccumulator();
  private context: CallContext;
  private sequence = 0;
  private started = false;

  constructor(private readonly options: BridgeSessionOptions) {
    this.context = options.context;
    this.options.modelSession.onEvent((event) => this.handleModelEvent(event));
  }

  async start(): Promise<void> {
    if (this.started) return;

    this.started = true;
    await this.options.modelSession.connect();
    await this.publish("call.started", {
      caller: this.context.caller,
      provider: this.context.provider,
      streamId: this.context.streamId
    });
  }

  async handleTelephonyEvent(event: TelephonyEvent): Promise<void> {
    if (event.event === "start") {
      this.context = event.context;
      await this.start();
      return;
    }

    if (event.event === "stop") {
      // Probe connections and empty socket closes should not create model
      // sessions or downstream lifecycle events.
      if (!this.started) return;

      this.options.modelSession.close();
      await this.publish("call.ended", {
        reason: event.reason,
        state: this.accumulator.snapshot()
      });
      return;
    }

    if (!this.started) {
      await this.start();
    }

    if (event.event === "media") {
      this.options.modelSession.appendAudio(event.audioBase64);
    }
  }

  async handleModelEvent(event: RealtimeModelEvent): Promise<void> {
    if (event.type === "transcript.final") {
      await this.publish("transcript.final", {
        text: event.text
      });
      return;
    }

    if (event.type === "structured.delta") {
      // Consumers get both the low-latency delta and the accumulated state so
      // they can render corrections without rebuilding state from event history.
      const result = this.accumulator.apply(event.delta);

      if (Object.keys(result.changed).length === 0) return;

      await this.publish("field.delta", {
        delta: result.changed,
        state: result.state
      });
      return;
    }

    await this.publish("bridge.error", {
      message: event.message
    });
  }

  private async publish(type: BridgeEvent["type"], payload: Record<string, unknown>): Promise<void> {
    this.sequence += 1;

    await this.options.downstream.publish({
      callId: this.context.callId,
      id: createEventId(),
      occurredAt: new Date((this.options.now || Date.now)()).toISOString(),
      payload,
      sequence: this.sequence,
      type
    });
  }
}
