import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";

export const databaseUrl = z.url({ protocol: /^postgres(ql)?$/ });
export function connectDatabase(url: string) {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl.parse(url) }),
  });
}
