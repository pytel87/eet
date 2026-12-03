import { randomBytes } from "node:crypto";

// Integration tests run against TEST_DATABASE_URL (never the dev/prod DATABASE_URL).
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.CERT_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EET_ENV ??= "playground";
