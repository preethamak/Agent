import "server-only";
import { resolve } from "node:path";
import { Registry } from "@agent/registry";

export const db = new Registry(
  resolve(process.cwd(), "../../.local/registry/socket"),
  process.env.AGENT_TEST_DB === "1" ? "agent_test" : "agent_dev",
);
export const workerOrigin: string | undefined = undefined;
