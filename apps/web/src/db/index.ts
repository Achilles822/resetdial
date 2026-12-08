import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL?.trim();

export const hasDatabase = Boolean(databaseUrl);

export const db = databaseUrl
  ? drizzle(neon(databaseUrl), { schema })
  : null;
