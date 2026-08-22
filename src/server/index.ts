import { loadConfig } from "../config/loadConfig.js";
import { WebhookEventSink } from "../downstream/webhookSink.js";
import { OpenAICompatibleSessionFactory } from "../realtime/sessionFactory.js";
import { createBridgeServer } from "./httpServer.js";

const config = loadConfig();
const server = createBridgeServer({
  config,
  downstream: new WebhookEventSink({
    signingSecret: config.downstreamSigningSecret,
    url: config.downstreamWebhookUrl
  }),
  modelSessionFactory: new OpenAICompatibleSessionFactory(config)
});

server.listen(config.port, () => {
  console.log(`realtime voice bridge listening on :${config.port}`);
});
