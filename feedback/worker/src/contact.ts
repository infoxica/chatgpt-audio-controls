import schema from "../../../site/contact/schema.json";
import { wordCount } from "../../../site/contact/word-count";
import { json, readInput } from "./http";
import { verifyChallenge } from "./turnstile";

export type ContactEnv = Env & {
  CONTACT_TO_EMAIL?: string;
  CONTACT_FROM_EMAIL?: string;
};
const fields = schema.properties;
const emailPattern = new RegExp(fields.email.pattern);
const subjects: Record<string, string> = {
  message: "Message",
  suggestion: "Suggestion",
  bug: "Bug report",
};

function mailbox(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= fields.email.maxLength &&
    emailPattern.test(value) &&
    value === value.trim()
  );
}

export function contactConfigured(env: ContactEnv): env is ContactEnv & {CONTACT_TO_EMAIL: string; CONTACT_FROM_EMAIL: string} {
  return Boolean(
    env.CONTACT_EMAIL &&
      mailbox(env.CONTACT_TO_EMAIL) &&
      mailbox(env.CONTACT_FROM_EMAIL) &&
      env.TURNSTILE_SITE_KEY &&
      env.TURNSTILE_SECRET_KEY,
  );
}

export async function submitContact(request: Request, env: ContactEnv) {
  const url = new URL(request.url);
  if (request.method !== "POST")
    return new Response(null, {
      status: 405,
      headers: { Allow: "POST", "Cache-Control": "no-store" },
    });
  if (request.headers.get("origin") !== url.origin)
    return json({ error: "origin" }, 403);
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return json({ error: "media_type" }, 415);
  if (!contactConfigured(env)) return json({ error: "unavailable" }, 503);
  let input: Record<string, unknown>;
  try {
    input = await readInput(request, 160 * 1024);
  } catch (e) {
    return json(
      { error: "invalid" },
      e instanceof Error && e.message === "large" ? 413 : 400,
    );
  }
  const { kind, email, message, token, acceptedTerms, screenResolution } = input;
  if (
    Object.keys(input).some((key) => !Object.hasOwn(fields, key)) ||
    typeof kind !== "string" ||
    !fields.kind.enum.includes(kind) ||
    acceptedTerms !== true ||
    (screenResolution !== undefined && (kind === "message" || typeof screenResolution !== "string" || !new RegExp(fields.screenResolution.pattern).test(screenResolution))) ||
    !mailbox(email) ||
    typeof message !== "string" ||
    message.length > fields.message.maxLength ||
    typeof token !== "string" ||
    !token.trim() ||
    token.length > fields.token.maxLength
  )
    return json({ error: "invalid" }, 400);
  const words = wordCount(message, fields.message["x-maxWords"] + 1);
  if (!words || words > fields.message["x-maxWords"])
    return json({ error: "message" }, 400);
  try {
    const challenge = await verifyChallenge(
      env,
      url.hostname,
      "contact",
      token,
    );
    if (challenge !== 200) return json({ error: "challenge" }, challenge);
    const sent = await env.CONTACT_EMAIL.send({
      to: env.CONTACT_TO_EMAIL,
      from: env.CONTACT_FROM_EMAIL,
      replyTo: email,
      subject: "ChatGPT Audio Controls · " + subjects[kind],
      text: [message.trim(), screenResolution && `Screen size: ${screenResolution} CSS pixels`, "Sender agreed to public credit by name or email."].filter(Boolean).join("\n\n"),
    });
    if (!sent?.messageId)
      throw new Error("Email service did not acknowledge submission");
    return json({ sent: true });
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
