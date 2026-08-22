import { signedWebhookHeaders } from "../security/signing.js";
import type { BridgeEvent, DownstreamEventSink } from "../types.js";

export interface WebhookEventSinkOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  signingSecret: string;
  url: string;
}

export class WebhookEventSink implements DownstreamEventSink {
  constructor(private readonly options: WebhookEventSinkOptions) {}

  async publish(event: BridgeEvent): Promise<void> {
    const body = JSON.stringify(event);
    const timestampSeconds = Math.floor((this.options.now || Date.now)() / 1000);
    const response = await (this.options.fetchImpl || fetch)(this.options.url, {
      body,
      headers: signedWebhookHeaders({
        body,
        secret: this.options.signingSecret,
        timestampSeconds
      }),
      method: "POST"
    });

    if (!response.ok) {
      throw new Error(`Downstream webhook rejected event ${event.id} with status ${response.status}.`);
    }
  }
}
