import { randomBytes } from "crypto";
import { prisma } from "../../infra/prisma.js";
import { env } from "../../infra/env.js";

function baseUrl() {
  return env.PUBLIC_BASE_URL ?? env.APP_BASE_URL ?? `http://localhost:${env.PORT}`;
}

export function buildDashboardUrl(token: string) {
  return `${baseUrl().replace(/\/$/, "")}/d/${token}`;
}

export async function ensureDashboardToken(orderId: string): Promise<string> {
  const existingLink = await prisma.dashboardLink.findUnique({ where: { orderId } });
  if (existingLink?.token) return existingLink.token;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { dashboardToken: true }
  });
  if (order?.dashboardToken) {
    await prisma.dashboardLink.create({
      data: { orderId, token: order.dashboardToken }
    });
    return order.dashboardToken;
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const token = randomBytes(24).toString("base64url");
    try {
      await prisma.dashboardLink.create({
        data: { orderId, token }
      });
      await prisma.order.update({
        where: { id: orderId },
        data: { dashboardToken: token }
      });
      return token;
    } catch (err: any) {
      if (String(err?.code ?? "").includes("P2002")) {
        continue;
      }
      throw err;
    }
  }
  throw new Error("Failed to allocate dashboard token");
}



