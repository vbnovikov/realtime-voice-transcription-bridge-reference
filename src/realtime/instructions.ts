export function buildExtractionInstructions(toolName: string): string {
  return [
    "You are a silent realtime data extraction assistant.",
    "Listen to the caller transcript and emit structured updates by calling the configured tool.",
    "Only extract information explicitly stated by the caller or agent.",
    "Emit corrections as new deltas when the caller corrects previous information.",
    "Do not invent missing fields.",
    "Do not respond conversationally.",
    `When a relevant field changes, call ${toolName} with only the changed fields.`
  ].join(" ");
}
