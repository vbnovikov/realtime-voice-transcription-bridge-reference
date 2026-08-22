import { describe, expect, it } from "vitest";
import { buildExtractionInstructions } from "../src/realtime/instructions.js";
import { mapOpenAIRealtimeEvent } from "../src/realtime/openaiCompatibleSession.js";

describe("OpenAI-compatible realtime event mapping", () => {
  it("maps final transcription events into generic transcript events", () => {
    expect(
      mapOpenAIRealtimeEvent(
        {
          transcript: " I need help scheduling a callback. ",
          type: "conversation.item.input_audio_transcription.completed"
        },
        "emit_structured_update"
      )
    ).toEqual({
      text: "I need help scheduling a callback.",
      type: "transcript.final"
    });
  });

  it("maps configured tool calls into structured deltas", () => {
    expect(
      mapOpenAIRealtimeEvent(
        {
          arguments: JSON.stringify({ intent: "scheduling", urgency: "normal" }),
          name: "emit_structured_update",
          type: "response.function_call_arguments.done"
        },
        "emit_structured_update"
      )
    ).toEqual({
      delta: { intent: "scheduling", urgency: "normal" },
      type: "structured.delta"
    });
  });

  it("ignores unrelated tool calls and keeps instructions generic", () => {
    expect(
      mapOpenAIRealtimeEvent(
        {
          arguments: "{}",
          name: "domain_specific_tool",
          type: "response.function_call_arguments.done"
        },
        "emit_structured_update"
      )
    ).toBeNull();
    expect(buildExtractionInstructions("emit_structured_update")).toContain("Do not invent missing fields.");
  });
});
