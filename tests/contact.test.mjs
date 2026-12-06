import { afterEach, expect, mock, spyOn, test } from "bun:test";
import worker from "../feedback/worker/src/index";
import schema from "../site/contact/schema.json";
import { wordCount } from "../site/contact/word-count";

const origin = "https://contact.example";
const body = {
  kind: "bug",
  acceptedTerms: true,
  email: "reply@example.test",
  message: "The audio stopped after a minute.",
  token: "single-use",
};
function fixture(
  verification = {
    success: true,
    hostname: "contact.example",
    action: "contact",
  },
) {
  const send = mock(async () => ({ messageId: "accepted" }));
  const verify = spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(verification),
  );
  const env = {
    ENVIRONMENT: "staging",
    TURNSTILE_SITE_KEY: "site-key",
    TURNSTILE_SECRET_KEY: "secret",
    CONTACT_FROM_EMAIL: "contact@mail.example.test",
    CONTACT_TO_EMAIL: "owner@example.test",
    CONTACT_EMAIL: { send },
    ASSETS: { fetch: async () => new Response('<header class="top"></header>') },
  };
  const post = (changes = {}, headers = {}) =>
    worker.fetch(
      new Request(origin + "/api/contact", {
        method: "POST",
        headers: { origin, "content-type": "application/json", ...headers },
        body: JSON.stringify({ ...body, ...changes }),
      }),
      env,
    );
  return { send, verify, env, post };
}
afterEach(() => mock.restore());

test("passes only a fixed destination, fixed subject and plain text after action-bound verification", async () => {
  const { send, verify, post, env } = fixture();
  const message = "<b>Plain text</b>\nsecond line";
  expect(await (await post({ message })).json()).toEqual({ sent: true });
  expect(send.mock.calls[0][0]).toEqual({
    from: env.CONTACT_FROM_EMAIL,
    to: env.CONTACT_TO_EMAIL,
    replyTo: body.email,
    subject: "ChatGPT Audio Controls · Bug report",
    text: message + "\n\nSender agreed to public credit by name or email.",
  });
  expect(verify).toHaveBeenCalledTimes(1);
  expect(verify.mock.calls[0][0]).toBe(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
  );
});

test("validates the schema, exact origin, media type and bounded body before contacting providers", async () => {
  const { send, verify, post } = fixture();
  for (const changes of [
    { to: "elsewhere@example.test" },
    { email: "hi@example.test\r\nBcc: other@example.test" },
    { kind: "bcc" },
    { acceptedTerms: undefined },
    { acceptedTerms: false },
    { acceptedTerms: "true" },
    { screenResolution: "1x0" },
    { kind: "message", screenResolution: "1920x1080" },
    { email: "x@bad..domain" },
    { message: " " },
    { token: "" },
    { message: "word ".repeat(2001) },
    { message: "a".repeat(schema.properties.message.maxLength + 1) },
  ]) {
    expect((await post(changes)).status).toBe(400);
  }
  expect((await post({}, { origin: "https://elsewhere.example" })).status).toBe(
    403,
  );
  expect((await post({}, { "content-type": "text/plain" })).status).toBe(415);
  expect((await post({ message: "a".repeat(200000) })).status).toBe(413);
  expect(verify).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

test("accepts short messages and the inclusive 2,000-word boundary", async () => {
  const { post, verify } = fixture();
  expect((await post({ message: "Hello" })).status).toBe(200);
  verify.mockResolvedValue(
    Response.json({
      success: true,
      hostname: "contact.example",
      action: "contact",
    }),
  );
  expect((await post({ message: "word ".repeat(2000) })).status).toBe(200);
  expect(wordCount("新的建議")).toBeGreaterThan(1);
});

for (const result of [
  { success: false },
  { success: true, action: "feedback", hostname: "contact.example" },
  { success: true, action: "contact", hostname: "another.example" },
]) {
  test(
    "rejects mismatched or failed Turnstile " + JSON.stringify(result),
    async () => {
      const { post, send } = fixture(result);
      expect((await post()).status).toBe(403);
      expect(send).not.toHaveBeenCalled();
    },
  );
}

test("service/config failures do not report submission success or reveal addresses", async () => {
  const { env, post, send, verify } = fixture();
  send.mockRejectedValueOnce(Error("provider details"));
  let response = await post();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "unavailable" });
  verify.mockRejectedValueOnce(Error("network"));
  expect((await post()).status).toBe(503);
  delete env.CONTACT_TO_EMAIL;
  expect((await post()).status).toBe(503);
  expect(send).toHaveBeenCalledTimes(1);
});

test("contact page is private, accessible and contains only the public widget key", async () => {
  const { env } = fixture();
  const response = await worker.fetch(new Request(origin + "/contact/"), env);
  const html = await response.text();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("content-security-policy")).toContain(
    "form-action 'self'",
  );
  for (const part of [
    "site-key",
    "contact-form.schema.json",
    'type="email"',
    'aria-live="polite"',
    "2,000 words",
  ])
    expect(html).toContain(part);
  expect(html).not.toContain(env.CONTACT_TO_EMAIL);
  expect(html).not.toContain(env.TURNSTILE_SECRET_KEY);
  expect(
    (await worker.fetch(new Request(origin + "/api/contact"), env)).status,
  ).toBe(405);
  expect(
    await (
      await worker.fetch(
        new Request(origin + "/contact", { method: "HEAD" }),
        env,
      )
    ).text(),
  ).toBe("");
  delete env.CONTACT_FROM_EMAIL;
  expect(
    await (await worker.fetch(new Request(origin + "/contact/"), env)).text(),
  ).toContain("temporarily unavailable");
});
