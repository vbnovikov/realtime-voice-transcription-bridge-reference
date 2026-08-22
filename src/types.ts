export type BridgeEventType =
  | "call.started"
  | "transcript.final"
  | "field.delta"
  | "call.ended"
  | "bridge.error";

export interface CallContext {
  callId: string;
  caller: string;
  provider: "twilio" | "generic";
  streamId: string;
}

export interface BridgeEvent {
  callId: string;
  id: string;
  occurredAt: string;
  payload: Record<string, unknown>;
  sequence: number;
  type: BridgeEventType;
}

export interface TelephonyStartEvent {
  context: CallContext;
  event: "start";
}

export interface TelephonyMediaEvent {
  audioBase64: string;
  event: "media";
  sequenceNumber: number | null;
}

export interface TelephonyStopEvent {
  event: "stop";
  reason: string;
}

export type TelephonyEvent = TelephonyStartEvent | TelephonyMediaEvent | TelephonyStopEvent;

export interface TranscriptEvent {
  text: string;
  type: "transcript.final";
}

export interface StructuredDeltaEvent {
  delta: Record<string, unknown>;
  type: "structured.delta";
}

export interface ModelErrorEvent {
  message: string;
  type: "model.error";
}

export type RealtimeModelEvent = TranscriptEvent | StructuredDeltaEvent | ModelErrorEvent;

export interface RealtimeModelSession {
  appendAudio(audioBase64: string): void;
  close(): void;
  connect(): Promise<void>;
  onEvent(handler: (event: RealtimeModelEvent) => void | Promise<void>): void;
}

export interface RealtimeModelSessionFactory {
  create(context: CallContext): RealtimeModelSession;
}

export interface DownstreamEventSink {
  publish(event: BridgeEvent): Promise<void>;
}
