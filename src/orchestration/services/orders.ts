import { prisma } from "../../infra/prisma.js";
import { enqueueTextGenerationJob } from "../queues/textJobs.js";
import { Prisma } from "@prisma/client";
import { normalizeSeasonId } from "../../domain/catalogs/season.js";
import crypto from "node:crypto";
import { assignOrderNumber } from "../../services/orderNumberService.js";
import { attachVolume, computeChildFingerprint, getOrCreateSeries } from "../../services/seriesService.js";
import { sendOrderEmailOnce } from "../../services/transactionalEmail.js";
import { buildClaimUrl, ensureClaimToken } from "./claim.js";
import { env } from "../../infra/env.js";
import { safeError } from "../../utils/logSanitizer.js";
import { computeVariationSeed } from "../../domain/variation/seed.js";
import { extractNarrativeAnchorsFromParentOptions } from "../../domain/story/refuge.js";

function randomToken() {
  return crypto.randomBytes(24).toString("hex");
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(",")}}`;
}

async function createGenerationRunTx(
  tx: Prisma.TransactionClient,
  params: {
    orderId: string;
    productType: "BOOK" | "WORKBOOK" | "PACK";
    inputFormJson: Record<string, unknown>;
    identityJson?: Record<string, unknown> | null;
    seasonId?: string | null;
  }
): Promise<{ runId: string; runIndex: number }> {
  const last = await tx.generationRun.findFirst({
    where: { orderId: params.orderId },
    orderBy: { runIndex: "desc" }
  });
  const runIndex = (last?.runIndex ?? 0) + 1;
  const run = await tx.generationRun.create({
    data: {
      orderId: params.orderId,
      productType: params.productType,
      runIndex,
      inputFormJson: params.inputFormJson as Prisma.InputJsonValue,
      identityJson: params.identityJson
        ? (params.identityJson as Prisma.InputJsonValue)
        : undefined,
      seasonId: params.seasonId ?? null
    }
  });
  return { runId: run.id, runIndex: run.runIndex };
}

function extractEnvelopeForm(parentOptions: unknown): Record<string, unknown> {
  if (
    parentOptions &&
    typeof parentOptions === "object" &&
    (parentOptions as any).schemaVersion === 1 &&
    (parentOptions as any).form &&
    typeof (parentOptions as any).form === "object"
  ) {
    return (parentOptions as any).form as Record<string, unknown>;
  }
  return (parentOptions && typeof parentOptions === "object"
    ? (parentOptions as Record<string, unknown>)
    : {}) as Record<string, unknown>;
}

function extractChildName(parentOptions: unknown): string | null {
  const form = extractEnvelopeForm(parentOptions);
  const raw = (form as any).childName ?? (form as any).CHILD_NAME ?? null;
  if (!raw) return null;
  const value = String(raw).trim();
  return value.length ? value : null;
}

function extractChildAge(parentOptions: unknown): number | null {
  const form = extractEnvelopeForm(parentOptions);
  const raw = (form as any).childAge ?? (form as any).CHILD_AGE ?? null;
  if (raw === null || raw === undefined || raw === "") return null;
  const ageNum = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(ageNum)) return null;
  return Math.trunc(ageNum);
}

function extractVolumeNumber(parentOptions: unknown): number {
  const form = extractEnvelopeForm(parentOptions);
  const raw = (form as any).volumeNumber ?? (form as any).VOLUME_NUMBER ?? 1;
  const value = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(value)) return 1;
  return Math.min(6, Math.max(1, Math.trunc(value)));
}

function extractLanguagePrimary(parentOptions: unknown): string {
  const form = extractEnvelopeForm(parentOptions);
  const raw =
    (form as any)?.languages?.primary ??
    (form as any)?.languagePrimary ??
    (form as any)?.LANGUAGE_PRIMARY ??
    "fr";
  const value = String(raw ?? "fr").trim().toLowerCase();
  return value || "fr";
}

function buildNarrativeAnchorsMetadata(
  parentOptions: unknown
): Record<string, unknown> | null {
  const locale = extractLanguagePrimary(parentOptions);
  const anchors = extractNarrativeAnchorsFromParentOptions(parentOptions, locale);
  if (!anchors.parentName && !anchors.doudouName && !anchors.animalName && !anchors.refugePhrase) {
    return null;
  }
  return {
    narrativeAnchors: anchors,
    parent: {
      displayName: anchors.parentName ?? anchors.parentDisplayName ?? null,
      refugePhrase: anchors.refugePhrase,
      locale: anchors.locale
    }
  };
}

async function buildSessionPhotoRefsMetadata(sessionId: string): Promise<Record<string, unknown> | null> {
  const assets = await prisma.asset.findMany({
    where: {
      sessionId,
      kind: {
        in: ["child_photo", "parent_photo", "comfort_object_photo", "pet_photo"]
      }
    },
    select: {
      id: true,
      kind: true,
      url: true,
      storageKey: true
    }
  });
  if (!assets.length) return null;

  const byKind: Record<string, Array<Record<string, unknown>>> = {};
  for (const asset of assets) {
    const row: Record<string, unknown> = { assetId: asset.id };
    if (typeof asset.url === "string" && asset.url.trim()) {
      row.url = asset.url.trim();
    }
    if (typeof asset.storageKey === "string" && asset.storageKey.trim()) {
      row.storageKey = asset.storageKey.trim();
    }
    if (!byKind[asset.kind]) byKind[asset.kind] = [];
    byKind[asset.kind].push(row);
  }

  return {
    sessionPhotoRefsV1: {
      capturedAt: new Date().toISOString(),
      byKind
    }
  };
}

export async function createOrder(
  sessionId: string,
  parentOptions?: unknown,
  productType: "BOOK" | "WORKBOOK" | "PACK" = "BOOK",
  opts?: { parentUserId?: string | null; parentEmail?: string | null }
) {
  const session = await prisma.onboardingSession.findUnique({ where: { id: sessionId } });
  if (!session) {
    throw new Error("Onboarding session not found");
  }
  if (!session.consentAt) {
    throw new Error("Parent consent required");
  }
  const windowStart = new Date(Date.now() - 5 * 60 * 1000);
  const recent = await prisma.order.findMany({
    where: {
      onboardingSessionId: sessionId,
      productType,
      createdAt: { gte: windowStart }
    },
    orderBy: { createdAt: "desc" },
    take: 5
  });
  const payloadSig = stableStringify(parentOptions ?? null);
  const existing = recent.find(
    (item) => stableStringify(item.parentOptions ?? null) === payloadSig
  );
  const parentRefugeMetadata = buildNarrativeAnchorsMetadata(parentOptions);
  if (existing) {
    const existingAny = existing as any;
    let refreshed: typeof existing | null = null;
    if (!existingAny.orderNumber) {
      await assignOrderNumber(existing.id);
      refreshed = await prisma.order.findUnique({ where: { id: existing.id } });
    }
    if (!existingAny.variationSeed) {
      const variationSeed = computeVariationSeed(
        existing.id,
        existing.createdAt,
        env.SEED_SALT ?? "dev"
      );
      await prisma.order.update({
        where: { id: existing.id },
        data: { variationSeed } as Prisma.OrderUncheckedUpdateInput
      });
      refreshed = await prisma.order.findUnique({ where: { id: existing.id } });
    }
    if (parentRefugeMetadata) {
      const currentMetadata =
        existing.metadata && typeof existing.metadata === "object"
          ? (existing.metadata as Record<string, unknown>)
          : {};
      const hasParentMetadata = currentMetadata.parent && typeof currentMetadata.parent === "object";
      const hasNarrativeAnchors =
        currentMetadata.narrativeAnchors && typeof currentMetadata.narrativeAnchors === "object";
      if (!hasParentMetadata || !hasNarrativeAnchors) {
        await prisma.order.update({
          where: { id: existing.id },
          data: {
            metadata: {
              ...currentMetadata,
              ...parentRefugeMetadata
            } as Prisma.InputJsonValue
          }
        });
        refreshed = await prisma.order.findUnique({ where: { id: existing.id } });
      }
    }
    const childName = extractChildName(parentOptions);
    const childAge = extractChildAge(parentOptions);
    if (childName && childAge !== null) {
      const fingerprint = computeChildFingerprint({
        childName,
        childAge,
        parentUserId: opts?.parentUserId ?? null,
        parentEmail: opts?.parentEmail ?? null
      });
      const series = await getOrCreateSeries({
        parentUserId: opts?.parentUserId ?? null,
        childFingerprint: fingerprint
      });
      await attachVolume({
        orderId: existing.id,
        seriesId: series.id,
        volumeNumber: extractVolumeNumber(parentOptions)
      });
    }
    return refreshed ?? existing;
  }
  const data: Prisma.OrderUncheckedCreateInput & { languagePrimary?: string } = {
    onboardingSessionId: sessionId,
    productType,
    orderToken: randomToken(),
    languagePrimary: extractLanguagePrimary(parentOptions),
    progressSteps: {
      text: "pending",
      images: productType === "WORKBOOK" ? "skipped" : "pending",
      layout: "pending",
      print: "skipped"
    } as Prisma.InputJsonValue
  };
  if (session.derivedProfile !== null && session.derivedProfile !== undefined) {
    data.derivedProfile = session.derivedProfile as Prisma.InputJsonValue;
  }
  if (parentOptions !== undefined) {
    data.parentOptions = parentOptions as Prisma.InputJsonValue;
  }
  if (parentRefugeMetadata) {
    data.metadata = parentRefugeMetadata as Prisma.InputJsonValue;
  }
  const created = await prisma.order.create({ data });
  if (!(created as any).variationSeed) {
    const variationSeed = computeVariationSeed(
      created.id,
      created.createdAt,
      env.SEED_SALT ?? "dev"
    );
    await prisma.order.update({
      where: { id: created.id },
      data: { variationSeed } as Prisma.OrderUncheckedUpdateInput
    });
  }
  await assignOrderNumber(created.id);
  const childName = extractChildName(parentOptions);
  const childAge = extractChildAge(parentOptions);
  if (childName && childAge !== null) {
    const fingerprint = computeChildFingerprint({
      childName,
      childAge,
      parentUserId: opts?.parentUserId ?? null,
      parentEmail: opts?.parentEmail ?? null
    });
    const series = await getOrCreateSeries({
      parentUserId: opts?.parentUserId ?? null,
      childFingerprint: fingerprint
    });
    await attachVolume({
      orderId: created.id,
      seriesId: series.id,
      volumeNumber: extractVolumeNumber(parentOptions)
    });
  }
  const refreshed = await prisma.order.findUnique({ where: { id: created.id } });
  return refreshed ?? created;
}

export async function markOrderPaid(
  orderId: string,
  opts?: { payerEmail?: string | null }
) {
  const existing = await prisma.order.findUnique({ where: { id: orderId } });
  if (!existing) {
    throw new Error("Order not found");
  }
  if (!(existing as any).orderNumber) {
    await assignOrderNumber(existing.id);
  }
  if (!(existing as any).variationSeed) {
    const variationSeed = computeVariationSeed(
      existing.id,
      existing.createdAt,
      env.SEED_SALT ?? "dev"
    );
    await prisma.order.update({
      where: { id: existing.id },
      data: { variationSeed } as Prisma.OrderUncheckedUpdateInput
    });
  }
  if (existing.status !== "PENDING") {
    console.info(
      JSON.stringify({
        event: "job.skipped_already_enqueued",
        orderId: existing.id,
        status: existing.status
      })
    );
    return existing;
  }
  const parentOptions = (existing.parentOptions ?? {}) as Record<string, any>;
  const envelope =
    parentOptions &&
    typeof parentOptions === "object" &&
    parentOptions.schemaVersion === 1 &&
    parentOptions.form
      ? parentOptions
      : {
          schemaVersion: 1,
          productType: existing.productType,
          form: parentOptions ?? {}
        };
  const inputFormJson = envelope as Record<string, unknown>;
  const identityJson = (envelope.form as any)?.identity ?? null;
  const seasonId = normalizeSeasonId((envelope.form as any)?.season?.seasonId ?? null);

  const incomingEmail =
    opts?.payerEmail && typeof opts.payerEmail === "string"
      ? opts.payerEmail.toLowerCase()
      : null;
  const parentRefugeMetadata = buildNarrativeAnchorsMetadata(existing.parentOptions);
  const metadataJson =
    existing.metadata && typeof existing.metadata === "object"
      ? ({ ...(existing.metadata as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  if (parentRefugeMetadata?.parent) {
    metadataJson.parent = parentRefugeMetadata.parent;
  }
  if (parentRefugeMetadata?.narrativeAnchors) {
    metadataJson.narrativeAnchors = parentRefugeMetadata.narrativeAnchors;
  }
  const sessionPhotoRefsMetadata = await buildSessionPhotoRefsMetadata(existing.onboardingSessionId);
  if (sessionPhotoRefsMetadata) {
    Object.assign(metadataJson, sessionPhotoRefsMetadata);
  }

  const photoRefs = (metadataJson as any)?.sessionPhotoRefsV1?.byKind ?? {};
  const hasChildPhoto = Array.isArray(photoRefs.child_photo) && photoRefs.child_photo.length > 0;
  const hasParentPhoto = Array.isArray(photoRefs.parent_photo) && photoRefs.parent_photo.length > 0;
  const identityRequired = hasChildPhoto || hasParentPhoto;
  const configuredSceneryProvider = env.IMAGE_SCENERY_PROVIDER ?? env.IMAGE_PROVIDER;
  const effectiveTextProvider = env.LLM_PROVIDER;
  const effectiveSceneryProvider =
    env.ODYSSEY_SIM_MODE || env.AI_SIM_MODE
      ? "mock"
      : process.env.SKIP_IMAGE_GENERATION === "true"
      ? "placeholder"
      : configuredSceneryProvider;
  const effectiveIdentityProvider =
    env.ODYSSEY_SIM_MODE || env.AI_SIM_MODE
      ? "mock"
      : identityRequired && process.env.IMAGE_IDENTITY_REPLICATE_ENABLED !== "false"
      ? "replicate"
      : "disabled";
  const plannedStages = [
    "text",
    ...(existing.productType === "WORKBOOK" ? [] : ["image"]),
    ...(existing.printIncluded && env.PRINT_ENABLED ? ["print"] : [])
  ];
  console.log(
    JSON.stringify({
      event: "order_boot",
      orderId: existing.id,
      orderNumber: (existing as any).orderNumber ?? null,
      providers: {
        text: effectiveTextProvider,
        scenery: effectiveSceneryProvider,
        identity: effectiveIdentityProvider
      },
      flags: {
        NODE_ENV: env.NODE_ENV,
        ODYSSEY_SIM_MODE: env.ODYSSEY_SIM_MODE,
        AI_SIM_MODE: env.AI_SIM_MODE,
        PROMPT_MODE: String(process.env.PROMPT_MODE ?? "dev")
      },
      enqueue: plannedStages
    })
  );
  const { paid, run } = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        status: "PAID",
        errorCode: null,
        errorMessage: null,
        ...(incomingEmail && !existing.payerEmail ? { payerEmail: incomingEmail } : {}),
        orderToken: existing.orderToken ?? randomToken(),
        metadata: metadataJson as Prisma.InputJsonValue,
        progressSteps: {
          text: "pending",
          images: existing.productType === "WORKBOOK" ? "skipped" : "pending",
          layout: "pending",
          print: existing.printIncluded ? "pending" : "skipped"
        } as Prisma.InputJsonValue
      }
    });
    const createdRun = await createGenerationRunTx(tx, {
      orderId: updated.id,
      productType: updated.productType,
      inputFormJson,
      identityJson,
      seasonId
    });
    return { paid: updated, run: createdRun };
  });

  const enqueue = await enqueueTextGenerationJob({
    orderId: paid.id,
    sessionId: paid.onboardingSessionId,
    runId: run.runId,
    stage: "text"
  });
  const enqueued = enqueue.enqueued;
  if (!enqueued && enqueue.reason === "queue_unavailable") {
    console.warn(
      JSON.stringify({
        event: "job.queue_unavailable",
        orderId: paid.id,
        jobId: enqueue.jobId
      })
    );
    const canAutoCompleteLocal =
      env.NODE_ENV !== "production" && (env.ODYSSEY_SIM_MODE || env.DEV_TOOLS_ENABLED);
    if (!canAutoCompleteLocal) {
      return paid;
    }
    const simLinks: Record<string, string> = {
      status: "simulated_done",
      note: "queue_unavailable_local_autocomplete"
    };
    const assetsJson: Prisma.InputJsonValue =
      paid.productType === "WORKBOOK"
        ? ({ workbookPdfKey: "sim/workbook.pdf" } as Prisma.InputJsonValue)
        : paid.productType === "PACK"
        ? ({
            bookPdfKey: "sim/book.pdf",
            workbookPdfKey: "sim/workbook.pdf"
          } as Prisma.InputJsonValue)
        : ({ bookPdfKey: "sim/book.pdf" } as Prisma.InputJsonValue);
    const done = await prisma.order.update({
      where: { id: paid.id },
      data: {
        status: "DONE",
        finishedAt: new Date(),
        errorCode: null,
        errorMessage: null,
        links: simLinks as Prisma.InputJsonValue,
        assetsJson,
        progressSteps: {
          text: "done",
          images: paid.productType === "WORKBOOK" ? "skipped" : "done",
          layout: "done",
          print: paid.printIncluded ? "pending" : "skipped"
        } as Prisma.InputJsonValue
      }
    });
    console.info(JSON.stringify({ tag: "[ORDER]", orderId: done.id, status: "DONE", mode: "local_fallback" }));
    return done;
  }
  if (enqueued) {
    console.info(
      JSON.stringify({ event: "job.enqueued", orderId: paid.id, jobId: enqueue.jobId })
    );
  } else {
    console.info(
      JSON.stringify({
        event: "job.skipped_already_enqueued",
        orderId: paid.id,
        jobId: enqueue.jobId
      })
    );
  }

  const queued = await prisma.order.update({
    where: { id: paid.id },
    data: { status: "QUEUED", errorCode: null, errorMessage: null }
  });
  console.info(JSON.stringify({ tag: "[ORDER]", orderId: queued.id, status: "QUEUED" }));
  if (!env.EMAIL_SOLO_MODE && queued.payerEmail) {
    try {
      const claimToken = await ensureClaimToken(queued.id);
      const accessUrl = buildClaimUrl(claimToken);
      await sendOrderEmailOnce({
        order: queued,
        to: queued.payerEmail,
        templateId: "ORDER_CONFIRMED",
        flagKey: "orderConfirmed",
        variables: {
          orderNumber: (queued as any).orderNumber ?? undefined,
          accessUrl
        }
      });
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "email.order_confirmed_failed",
          orderId: queued.id,
          error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
        })
      );
    }
  }
  return queued;
}

export async function setOrderDone(orderId: string, links: Record<string, string>) {
  return prisma.order.update({
    where: { id: orderId },
    data: {
      status: "DONE",
      links,
      finishedAt: new Date(),
      errorCode: null,
      errorMessage: null,
      bookPdfUrl: links.pdf ?? undefined
    }
  });
}
