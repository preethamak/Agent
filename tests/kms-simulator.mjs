import { KMSClient } from "@aws-sdk/client-kms";
import {
  constants,
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  privateEncrypt,
  randomBytes,
} from "node:crypto";
import { Readable } from "node:stream";
import { localFile } from "../packages/identity/development-files.mjs";
import { rotationMs } from "../apps/issuer/signing.mjs";

export const epoch = Date.UTC(2026, 0, 1);
const algorithm = "RSASSA_PKCS1_V1_5_SHA_256";

// In-memory AWS JSON transport. Temporary synthetic keys persist only inside
// a browser test's private directory so successive child processes see the
// same simulated KMS. No network, AWS profiles or operator keys are used.
export async function simulateKms(directory) {
  const keys = new Map();
  const plan = [];
  for (let i = 0; i < 3; i++) {
    const generate = () =>
      generateKeyPairSync("rsa", { modulusLength: 3072 }).privateKey.export({
        type: "pkcs8",
        format: "pem",
      });
    const key = createPrivateKey(
      directory
        ? await localFile(directory, "test-" + i + ".pem", generate)
        : generate(),
    );
    const der = createPublicKey(key).export({ type: "spki", format: "der" });
    const arn =
      "arn:aws:kms:us-east-1:000000000000:key/00000000-0000-4000-8000-00000000000" +
      i;
    keys.set(arn, { key, der });
    plan.push({
      arn,
      kid: createHash("sha256").update(der).digest("base64url"),
      activateAt: new Date(epoch + i * rotationMs).toISOString(),
    });
  }

  const state = { plan, requests: [], fault: null };
  const requestHandler = {
    async handle(request) {
      if (
        request.hostname !== "kms.us-east-1.amazonaws.com" ||
        request.method !== "POST"
      )
        throw new Error("Unexpected destination");
      const input = JSON.parse(new TextDecoder().decode(request.body));
      const operation = request.headers["x-amz-target"].split(".").at(-1);
      const pair = keys.get(input.KeyId);
      if (!pair) throw new Error("Unknown test key");
      state.requests.push({
        operation,
        arn: input.KeyId,
        bytes: input.Message ? Buffer.from(input.Message, "base64").length : 0,
      });
      let body = { KeyId: input.KeyId };
      if (operation === "GetPublicKey") {
        Object.assign(body, {
          KeySpec: "RSA_3072",
          KeyUsage: "SIGN_VERIFY",
          SigningAlgorithms: [algorithm],
          PublicKey: pair.der.toString("base64"),
        });
        if (state.fault === "usage") body.KeyUsage = "ENCRYPT_DECRYPT";
        if (state.fault === "metadata") body.KeyId = "unexpected";
        if (state.fault === "algorithm")
          body.SigningAlgorithms = ["RSASSA_PSS_SHA_256"];
      } else if (operation === "Sign") {
        if (state.fault === "offline")
          throw new Error("Simulated transport unavailable");
        const digest = Buffer.from(input.Message, "base64");
        if (
          input.MessageType !== "DIGEST" ||
          digest.length !== 32 ||
          input.SigningAlgorithm !== algorithm
        )
          throw new Error("Invalid test signing request");
        // RFC 8017 section 9.2, SHA-256 DigestInfo. KMS receives an already
        // hashed message, so this test double must not hash it a second time.
        const info = Buffer.from(
          "3031300d060960864801650304020105000420",
          "hex",
        );
        const signature = privateEncrypt(
          { key: pair.key, padding: constants.RSA_PKCS1_PADDING },
          Buffer.concat([info, digest]),
        );
        if (state.fault === "signature") signature[0] ^= 1;
        if (state.fault === "wrong-key") body.KeyId = "unexpected";
        body.SigningAlgorithm =
          state.fault === "wrong-algorithm" ? "RSASSA_PSS_SHA_256" : algorithm;
        body.Signature = signature.toString("base64");
      } else throw new Error("Unexpected KMS operation");
      return {
        response: {
          statusCode: 200,
          headers: { "content-type": "application/x-amz-json-1.1" },
          body: Readable.from([Buffer.from(JSON.stringify(body))]),
        },
      };
    },
  };
  state.createClient = (region) =>
    new KMSClient({
      region,
      endpoint: "https://kms.us-east-1.amazonaws.com",
      maxAttempts: 1,
      credentials: {
        accessKeyId: randomBytes(12).toString("hex"),
        secretAccessKey: randomBytes(32).toString("hex"),
      },
      requestHandler,
    });
  return state;
}
