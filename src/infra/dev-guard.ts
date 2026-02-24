import { FastifyRequest, FastifyReply } from "fastify";
import { env } from "../infra/env.js";

export async function requireDevTools(_req: FastifyRequest, reply: FastifyReply) {
  const isProd = env.NODE_ENV === "production";
  const deny = () => {
    if (isProd) {
      _req.log?.warn({ event: "sim_access_denied", requestId: _req.id });
    }
    reply.code(404).send({ error: "Not Found" });
  };
  if (isProd) {
    return deny();
  }

  if (!env.DEV_TOOLS_ENABLED) {
    return deny();
  }

  const devSecret = env.ODYSSEY_DEV_SECRET;
  if (!devSecret) {
    return;
  }
  const header = _req.headers?.["x-odyssey-dev-secret"];
  if (!devSecret || header !== devSecret) {
    return deny();
  }
}
