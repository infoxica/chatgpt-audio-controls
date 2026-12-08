import schema from "../../../site/contact/schema.json";
import { contactConfigured, type ContactEnv } from "./contact";

export async function contactPage(request: Request, env: ContactEnv) {
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex",
    "Content-Security-Policy":
      "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; img-src 'self' data:; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  };
  if (!["GET", "HEAD"].includes(request.method))
    return new Response(null, {
      status: 405,
      headers: { ...headers, Allow: "GET, HEAD" },
    });
  if (request.method === "HEAD") return new Response(null, { headers });
  const asset = await env.ASSETS.fetch(new URL("/assets/contact-header.txt", request.url));
  if (!asset.ok) return new Response("Contact is temporarily unavailable.", { status: 503, headers });
  const header = await asset.text();
  const key =
    contactConfigured(env) && /^[\w-]+$/.test(env.TURNSTILE_SITE_KEY)
      ? env.TURNSTILE_SITE_KEY
      : "";
  const props = schema.properties;
  const topics: Record<string, string> = {
    message: "Message",
    suggestion: "Suggestion",
    bug: "Bug report",
  };
  const form = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Contact · ChatGPT Audio Controls</title><link rel="icon" href="/assets/icon.png"><link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/contact.css"><link rel="describedby" type="application/schema+json" href="/assets/contact-form.schema.json"><script type="module" src="/assets/site.js"></script><script type="module" src="/assets/contact.js"></script></head>
<body class="contact-page">${header}
<main class="contact-main"><h1>Contact the developer</h1><p>Share a suggestion, report a bug, or tell me about your experience with ChatGPT Audio Controls.</p>
<form id="contact-form" action="/api/contact" method="post" data-sitekey="${key}">
<fieldset><legend>What would you like to send?</legend><div class="topics">${props.kind.enum.map((kind, i) => `<label><input type="radio" name="kind" value="${kind}" ${i === 0 ? "checked" : ""} required><span>${topics[kind]}</span></label>`).join("")}</div></fieldset>
<label for="contact-email">Your email</label><input id="contact-email" name="email" type="email" autocomplete="email" required maxlength="${props.email.maxLength}" aria-describedby="email-note email-error"><small id="email-note">Use an address where you can receive a reply.</small><small id="email-error" aria-live="polite"></small>
<label for="contact-message">Your message</label><textarea id="contact-message" name="message" rows="9" required maxlength="${props.message.maxLength}" aria-describedby="message-note word-count"></textarea>
<div class="message-meta"><small id="message-note">Please leave out private chats, passwords, and account details.</small><small id="word-count">0 / ${props.message["x-maxWords"].toLocaleString("en-US")} words</small></div>
<label class="contact-agreement"><input type="checkbox" name="acceptedTerms" required><span>I agree to public credit by name or email and share no other private details.</span></label>
<div id="verification"></div><noscript>This form needs JavaScript for Cloudflare verification.</noscript>
<p id="form-status" role="status" aria-live="polite">${key ? "" : "The contact form is temporarily unavailable."}</p>
<button type="submit" disabled>Send message</button></form></main><footer><nav class="links" aria-label="Footer"><a href="/">Home</a><a href="/contact/" aria-current="page">Contact</a><a href="/#privacy">Privacy</a></nav></footer></body></html>`;
  return new Response(form, { headers });
}
