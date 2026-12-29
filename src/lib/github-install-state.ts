import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const STATE_TTL_MS = 10 * 60 * 1000;
const RETURN_PATH_PATTERN = /^\/dashboard\/[^/]+\/integrations\/?$/;

type GitHubInstallStatePayload = {
  userId: string;
  returnPath: string;
  issuedAt: number;
  nonce: string;
};

function getSigningKey() {
  const key = process.env.CLERK_SECRET_KEY;
  if (!key) throw new Error("CLERK_SECRET_KEY is required to sign GitHub installation state");
  return key;
}

export function createGitHubInstallState(userId: string, requestedReturnPath: string) {
  const payload: GitHubInstallStatePayload = {
    userId,
    returnPath: RETURN_PATH_PATTERN.test(requestedReturnPath) ? requestedReturnPath : "/dashboard",
    issuedAt: Date.now(),
    nonce: randomBytes(24).toString("base64url"),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", getSigningKey())
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}.${signature}`;
}

export function verifyGitHubInstallState(state: string): GitHubInstallStatePayload | null {
  const [encodedPayload, signature, extra] = state.split(".");
  if (!encodedPayload || !signature || extra !== undefined) return null;

  let expectedSignature: Buffer;
  try {
    expectedSignature = createHmac("sha256", getSigningKey())
      .update(encodedPayload)
      .digest();
  } catch {
    return null;
  }

  let actualSignature: Buffer;
  try {
    actualSignature = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<GitHubInstallStatePayload>;
    const age = Date.now() - Number(payload.issuedAt);
    if (
      typeof payload.userId !== "string" ||
      typeof payload.returnPath !== "string" ||
      !RETURN_PATH_PATTERN.test(payload.returnPath) && payload.returnPath !== "/dashboard" ||
      typeof payload.nonce !== "string" ||
      !Number.isFinite(age) ||
      age < -60_000 ||
      age > STATE_TTL_MS
    ) {
      return null;
    }

    return payload as GitHubInstallStatePayload;
  } catch {
    return null;
  }
}
