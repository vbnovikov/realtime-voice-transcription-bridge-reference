# Architecture Notes

## Trust boundaries

The telephony webhook is public. It should return only stream instructions and should avoid embedding sensitive application state in the stream URL.

The media WebSocket is untrusted input from an external provider. The bridge accepts only known event types, validates media payload shape, and treats caller metadata as context rather than identity.

The realtime model session is an external dependency. The bridge sends audio and receives transcripts or structured deltas, but downstream systems should still treat emitted fields as unverified until reviewed or confirmed.

The downstream webhook is another trust boundary. HMAC signatures let receivers reject calls that did not come through the bridge or were replayed outside a short timestamp window.

## Operational tradeoffs

This reference streams Twilio `g711_ulaw` payloads directly to a realtime session configured for the same audio format. If your model provider expects PCM16, add a conversion adapter instead of mixing conversion logic into the bridge session.

The bridge emits incremental field deltas. That gives downstream workflows low latency, but receivers should be prepared for corrections later in the same call.

The bridge keeps state in memory per call. That is easy to reason about and works for a single process. Production deployments should add sticky routing, durable session state, or an event log when calls can move across instances.

The sample does not record raw audio. That keeps the privacy surface small. If you enable recording for debugging, add explicit retention, redaction, and access-control rules.
