// Test adapter only. Run each call in a fresh interpreter or JVM. The site
// owns transactions and sessions. Sensitive request data stays on private pipes.
import { pilotEnv, testTrust } from "./pilot-env.mjs";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function nativeClient(
  id,
  language,
  home = process.env.AGENT_TEST_HOME,
  origins = pilotEnv(),
) {
  if (!["java", "python"].includes(language) || !home)
    throw new Error("Choose a native client and a private test directory");
  const [executable, ...args] =
    language === "java"
      ? [
          "java",
          ...(pilotEnv().AGENT_PILOT_ISSUER
            ? [
                "-Djavax.net.ssl.trustStore=" +
                  process.env.AGENT_TEST_SOCKET +
                  "/test-trust.p12",
                "-Djavax.net.ssl.trustStoreType=PKCS12",
                "-Djavax.net.ssl.trustStorePassword=changeit",
              ]
            : []),
          "-cp",
          resolve(".local/sdk/java") +
            ":" +
            (await readFile(".local/sdk/java/cp.txt", "utf8")),
          "Site",
        ]
      : [
          resolve(".local/python-website/bin/python"),
          "-I",
          resolve("tests/consumers/site.py"),
        ];
  function request(op, data = {}) {
    return new Promise((accept, reject) => {
      const child = execFile(
        executable,
        args,
        {
          cwd: home,
          timeout: 12000,
          maxBuffer: 65536,
          env: {
            PATH: process.env.PATH,
            AGENT_TEST_HOME: home,
            AGENT_TEST_DB: "1",
            ...origins,
            ...(language === "python" && testTrust().SSL_CERT_FILE
              ? { SSL_CERT_FILE: testTrust().SSL_CERT_FILE }
              : {}),
          },
        },
        (error, stdout, stderr) => {
          if (error) {
            const category = /^[a-zA-Z]{1,48}$/.test(stderr.trim())
              ? stderr.trim()
              : "process error";
            return reject(
              new Error(language + " " + op + " failed (" + category + ")"),
            );
          }
          try {
            accept(JSON.parse(stdout));
          } catch {
            reject(new Error("Invalid client reply"));
          }
        },
      );
      child.stdin.on("error", () => reject(new Error("Consumer unavailable")));
      child.stdin.end(JSON.stringify({ id, op, ...data }));
    });
  }
  const { callback } = await request("config");
  return {
    callback,
    start: () => request("start"),
    finish: (url, transaction) =>
      request("finish", { current: url.href, transaction }),
  };
}
