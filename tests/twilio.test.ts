import { describe, expect, it } from "vitest";
import { buildTwilioVoiceResponse, parseTwilioMediaMessage, parseTwilioVoiceWebhook } from "../src/telephony/twilio.js";

function phone(): string {
  return "+15550100";
}

describe("Twilio adapter", () => {
  it("builds TwiML with a provider stream URL and escaped query values", () => {
    const twiml = buildTwilioVoiceResponse({
      callId: "call-1",
      caller: phone(),
      publicBaseUrl: "https://voice-bridge.example.com",
      streamPath: "/streams/twilio"
    });

    expect(twiml).toContain("<Response>");
    expect(twiml).toContain("track=\"inbound_track\"");
    expect(twiml).toContain("wss://voice-bridge.example.com/streams/twilio?callId=call-1&amp;from=%2B15550100");
  });

  it("parses voice webhook form fields without requiring proprietary payloads", () => {
    expect(parseTwilioVoiceWebhook("CallSid=call-123&From=%2B15550100")).toEqual({
      callId: "call-123",
      caller: phone()
    });
  });

  it("maps media stream start, media, and stop messages into generic telephony events", () => {
    const start = parseTwilioMediaMessage(
      JSON.stringify({
        event: "start",
        start: {
          callSid: "call-1",
          customParameters: { from: phone() },
          streamSid: "stream-1"
        }
      })
    );
    const media = parseTwilioMediaMessage(
      JSON.stringify({
        event: "media",
        media: { payload: Buffer.from("audio").toString("base64") },
        sequenceNumber: "2"
      })
    );
    const stop = parseTwilioMediaMessage(JSON.stringify({ event: "stop" }));

    expect(start).toMatchObject({
      context: {
        callId: "call-1",
        caller: phone(),
        provider: "twilio",
        streamId: "stream-1"
      },
      event: "start"
    });
    expect(media).toMatchObject({
      event: "media",
      sequenceNumber: 2
    });
    expect(stop).toEqual({
      event: "stop",
      reason: "provider_stop"
    });
  });
});
