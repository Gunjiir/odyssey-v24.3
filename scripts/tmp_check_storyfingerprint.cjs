const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const tables = await prisma.$queryRawUnsafe(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name ILIKE '%story%';"
  );
  console.log("tables", tables);

  const count = await prisma.storyFingerprint.count();
  console.log("storyFingerprint.count", count);
}

main()
  .catch((err) => {
    console.error("ERR", err?.code, err?.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
