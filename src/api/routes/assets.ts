import { FastifyInstance } from "fastify";
import multipart from "@fastify/multipart";
import { prisma } from "../../infra/prisma.js";
import { assetKindSchema } from "../../providers/assets/assetTypes.js";
import { saveAsset } from "../../providers/assets/storage.js";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

export async function assetRoutes(app: FastifyInstance) {
  await app.register(multipart, {
    limits: {
      fileSize: MAX_FILE_SIZE
    }
  });

  app.post("/api/providers/storage/assets/upload", async (req, reply) => {
    const file = await (req as any).file();
    if (!file) {
      reply.code(400).send({ error: "file is required" });
      return;
    }

    const kindRaw = (file.fields?.kind?.value ?? file.fields?.kind) as string | undefined;
    const sessionId = (file.fields?.sessionId?.value ?? file.fields?.sessionId) as string | undefined;
    const uploadToken = (file.fields?.uploadToken?.value ?? file.fields?.uploadToken) as
      | string
      | undefined;

    const kindParsed = assetKindSchema.safeParse(kindRaw);
    if (!kindParsed.success) {
      reply.code(400).send({ error: "invalid kind" });
      return;
    }
    if (kindParsed.data === "generated_image" || kindParsed.data === "qr_code") {
      reply.code(400).send({ error: "invalid kind" });
      return;
    }
    if (!sessionId || typeof sessionId !== "string") {
      reply.code(400).send({ error: "sessionId required" });
      return;
    }

    const session = await prisma.onboardingSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      reply.code(404).send({ error: "Session not found" });
      return;
    }
    if (!uploadToken || uploadToken !== session.uploadToken) {
      reply.code(401).send({ error: "Upload not authorized" });
      return;
    }
    if (session.uploadTokenExpiresAt && session.uploadTokenExpiresAt.getTime() < Date.now()) {
      reply.code(401).send({ error: "Upload token expired" });
      return;
    }

    const mime = file.mimetype ?? "";
    if (!mime.startsWith("image/")) {
      reply.code(415).send({ error: "Only image uploads are allowed" });
      return;
    }

    let buffer: Buffer;
    try {
      buffer = await file.toBuffer();
    } catch (err) {
      reply.code(400).send({ error: "Failed to read upload" });
      return;
    }

    const saved = await saveAsset({
      buffer,
      kind: kindParsed.data,
      sessionId,
      filename: file.filename,
      mimeType: file.mimetype
    });
    if (kindParsed.data === "child_photo") {
      await prisma.onboardingSession.update({
        where: { id: sessionId },
        data: { childPhotoKey: saved.storageKey }
      });
    }
    if (kindParsed.data === "parent_photo") {
      await prisma.onboardingSession.update({
        where: { id: sessionId },
        data: { parentPhotoKey: saved.storageKey }
      });
    }

    return { assetId: saved.assetId };
  });
}

