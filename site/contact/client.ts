import schema from "./schema.json";
import { wordCount } from "./word-count";

interface Widget {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
}
declare global {
  interface Window {
    turnstile?: Widget;
  }
}
const form = document.querySelector<HTMLFormElement>("#contact-form")!;
const message = form.querySelector("textarea")!;
const email = form.querySelector<HTMLInputElement>('input[name="email"]')!;
const emailError = document.querySelector<HTMLElement>("#email-error")!;
const emailPattern = new RegExp(schema.properties.email.pattern);
function reportScreen() {
  const size = `${screen.width}x${screen.height}`;
  return form.querySelector<HTMLInputElement>('input[name="kind"]:checked')?.value !== "message" && new RegExp(schema.properties.screenResolution.pattern).test(size) ? size : undefined;
}
const button = form.querySelector("button")!;
const status = document.querySelector<HTMLElement>("#form-status")!;
const counter = document.querySelector<HTMLElement>("#word-count")!;
const limit = schema.properties.message["x-maxWords"];
let token = "",
  busy = false,
  widgetId: string | undefined;


function validateMessage() {
  const count = wordCount(message.value);
  counter.textContent =
    count.toLocaleString("en-US") +
    " / " +
    limit.toLocaleString("en-US") +
    " words";
  const error =
    count > limit
      ? `Please shorten your message to ${limit.toLocaleString("en-US")} words.`
      : message.value && !count
        ? "Please enter a message with at least one word."
        : "";
  message.setCustomValidity(error);
  message.setAttribute("aria-invalid", String(Boolean(error)));
}
function validateEmail() {
  const valid = emailPattern.test(email.value.trim());
  const error = valid ? "" : "Enter a complete email address, such as name@example.com.";
  email.setCustomValidity(error);
  email.setAttribute("aria-invalid", String(!valid));
  emailError.textContent = error;
}
email.addEventListener("blur", validateEmail);
email.addEventListener("invalid", validateEmail);
email.addEventListener("input", () => {
  if (email.hasAttribute("aria-invalid")) validateEmail();
});
message.addEventListener("input", validateMessage);
function challenge(value: string) {
  token = value;
  button.disabled = !token || busy;
}
if (form.dataset.sitekey) {
  const script = document.createElement("script");
  script.src =
    "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  script.onload = () => {
    widgetId = window.turnstile?.render(
      document.querySelector("#verification")!,
      {
        sitekey: form.dataset.sitekey,
        action: "contact",
        size: "flexible",
        callback: (value: string) => {
          challenge(value);
          if (status.dataset.challenge) {
            status.textContent = "";
            delete status.dataset.challenge;
          }
        },
        "expired-callback": () => challenge(""),
        "error-callback": () => {
          challenge("");
          status.dataset.challenge = "true";
          status.textContent =
            "Verification could not finish. Please retry the verification.";
        },
      },
    );
  };
  script.onerror = () => {
    status.textContent =
      "Verification could not load. Allow Cloudflare Turnstile and reload this page.";
  };
  document.head.append(script);
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  validateEmail();
  validateMessage();
  if (busy || !token || !form.reportValidity()) return;
  busy = true;
  button.disabled = true;
  button.textContent = "Sending…";
  const data = new FormData(form);
  // Freeze the draft while sending so a successful reset cannot erase new edits.
  const controls = Array.from(
    form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input,textarea',
    ),
  );
  controls.forEach((el) => (el.disabled = true));
  try {
    const response = await fetch("/api/contact", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: data.get("kind"),
        email: String(data.get("email")).trim(),
        message: message.value,
        acceptedTerms: data.get("acceptedTerms") === "on",
        screenResolution: reportScreen(),
        token,
      }),
    });
    const result = await response.json();
    if (response.ok && result.sent === true) {
      form.reset();
      location.assign("/#support");
    } else {
      status.textContent =
        result.error === "challenge"
          ? "Please verify again and resend your message."
          : response.status === 400
            ? "Check your email address and message, then try again."
            : "Delivery could not be confirmed. Your draft is still here.";
    }
  } catch {
    status.textContent =
      "Delivery could not be confirmed. Your draft is still here.";
  } finally {
    controls.forEach((el) => (el.disabled = false));
    busy = false;
    button.textContent = "Send message";
    challenge("");
    if (widgetId !== undefined) window.turnstile?.reset(widgetId);
  }
});
