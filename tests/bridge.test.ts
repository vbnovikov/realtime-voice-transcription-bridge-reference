import { describe, expect, it } from "vitest";
import { StateAccumulator } from "../src/bridge/stateAccumulator.js";
import { VoiceBridgeSession } from "../src/bridge/bridgeSession.js";
import type {
  BridgeEvent,
  DownstreamEventSink,
  RealtimeModelEvent,
  RealtimeModelSession
} from "../src/types.js";

class FakeModelSession implements RealtimeModelSession {
  appendedAudio: string[] = [];
  closed = false;
  connected = false;
  private handlers: Array<(event: RealtimeModelEvent) => void | Promise<void>> = [];

  appendAudio(audioBase64: string): void {
    this.appendedAudio.push(audioBase64);
  }

  close(): void {
    this.closed = true;
  }

  async connect(): Promise<void> {
    this.connected = true;
  }

  onEvent(handler: (event: RealtimeModelEvent) => void | Promise<void>): void {
    this.handlers.push(handler);
  }

  async emit(event: RealtimeModelEvent): Promise<void> {
    await Promise.all(this.handlers.map((handler) => handler(event)));
  }
}

class MemorySink implements DownstreamEventSink {
  events: BridgeEvent[] = [];

  async publish(event: BridgeEvent): Promise<void> {
    this.events.push(event);
  }
}

describe("bridge session orchestration", () => {
  it("accumulates only changed structured fields", () => {
    const accumulator = new StateAccumulator();

    expect(accumulator.apply({ intent: "support", notes: "" })).toEqual({
      changed: { intent: "support" },
      state: { intent: "support" }
    });
    expect(accumulator.apply({ intent: "support", urgency: "high" })).toEqual({
      changed: { urgency: "high" },
      state: { intent: "support", urgency: "high" }
    });
  });

  it("connects model sessions, streams audio, emits deltas, and closes cleanly", async () => {
    const model = new FakeModelSession();
    const sink = new MemorySink();
    const session = new VoiceBridgeSession({
      context: {
        callId: "call-1",
        caller: "+15550100",
        provider: "twilio",
        streamId: "pending"
      },
      downstream: sink,
      modelSession: model,
      now: () => Date.parse("2026-08-21T12:00:00.000Z")
    });

    await session.handleTelephonyEvent({
      context: {
        callId: "call-1",
        caller: "+15550100",
        provider: "twilio",
        streamId: "stream-1"
      },
      event: "start"
    });
    await session.handleTelephonyEvent({
      audioBase64: Buffer.from("audio").toString("base64"),
      event: "media",
      sequenceNumber: 2
    });
    await model.emit({ text: "I need a callback tomorrow.", type: "transcript.final" });
    await model.emit({ delta: { preferred_contact_time: "tomorrow" }, type: "structured.delta" });
    await model.emit({ delta: { preferred_contact_time: "tomorrow" }, type: "structured.delta" });
    await session.handleTelephonyEvent({ event: "stop", reason: "provider_stop" });

    expect(model.connected).toBe(true);
    expect(model.appendedAudio).toHaveLength(1);
    expect(model.closed).toBe(true);
    expect(sink.events.map((event) => event.type)).toEqual([
      "call.started",
      "transcript.final",
      "field.delta",
      "call.ended"
    ]);
    expect(sink.events[0]?.payload).toMatchObject({ streamId: "stream-1" });
    expect(sink.events[2]?.payload).toEqual({
      delta: { preferred_contact_time: "tomorrow" },
      state: { preferred_contact_time: "tomorrow" }
    });
  });

  it("does not open a model session when an empty provider socket closes", async () => {
    const model = new FakeModelSession();
    const sink = new MemorySink();
    const session = new VoiceBridgeSession({
      context: {
        callId: "call-empty",
        caller: "unknown",
        provider: "twilio",
        streamId: "pending"
      },
      downstream: sink,
      modelSession: model
    });

    await session.handleTelephonyEvent({ event: "stop", reason: "websocket_closed" });

    expect(model.connected).toBe(false);
    expect(model.closed).toBe(false);
    expect(sink.events).toHaveLength(0);
  });
});
