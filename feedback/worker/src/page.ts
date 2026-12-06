import { directionForLocale } from '../../../src/shared/i18n/direction';
import locales from './locales.generated.json';
import questions from '../../../site/feedback-questions.json';

export function feedbackLocale(url: URL): keyof typeof locales {
  const lang = url.searchParams.get('lang') ?? 'en';
  return Object.hasOwn(locales, lang) ? lang as keyof typeof locales : 'en';
}

type Shell = { header: string; footer: string; areas: Record<string, string> };
const escape = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
export function renderForm(url: URL, siteKey: string, nonce: string, shell: Shell): string {
  const p = url.searchParams, locale = feedbackLocale(url), c = locales[locale], q = questions[locale];
  const installed = p.get('source') === 'installed';
  const title = installed ? c.send : c.surveyTitle;
  const reasonKeys = installed ? { bug:c.feedbackBug, suggestion:c.feedbackSuggestion, other:c.reasonOther } :
    { broken:c.reasonBroken, intrusive:c.reasonIntrusive, slow:c.reasonSlow, difficult:c.reasonDifficult,
      missing:c.reasonMissing, language:c.reasonLanguage, unneeded:c.reasonUnneeded, other:c.reasonOther };
  const state = {
    source:installed ? 'installed' : 'uninstall', locale, version:/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(p.get('version') || '') ? p.get('version')! : 'unknown',
    browser:['Chrome','Edge','Chromium','Firefox','Safari'].includes(p.get('browser') || '') ? p.get('browser')! : 'Other',
    os:['Windows','macOS','Linux','ChromeOS','Android'].includes(p.get('os') || '') ? p.get('os')! : 'Other',
    send:c.send, sending:c.sending, error:c.feedbackError, choose:c.chooseReason, goodbye:c.goodbye,
    questions:q, siteKey, base:locale==='en'?'/':'/'+locale+'/',
  };
  const context = new URLSearchParams({source:state.source,version:state.version,browser:state.browser,os:state.os});
  if (installed && ["bug","suggestion"].includes(p.get("intent") || "")) context.set("intent", p.get("intent")!);
  const header = shell.header.replaceAll("__FEEDBACK_CONTEXT__", "&" + context.toString());
  return `<!doctype html><html lang="${locale}" dir="${directionForLocale(locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} · ChatGPT Audio Controls</title><link rel="icon" href="/assets/icon.png"><link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/contact.css"><script type="module" src="/assets/site.js"></script><script type="module" src="/assets/feedback.js"></script></head>
<body>${header}<main id="main" class="contact-main"><section id="survey"><h1>${escape(title)}</h1>
<form id="form"><fieldset><legend>${escape(installed ? c.feedbackIntro : c.surveyIntro)}</legend><div class="feedback-reasons">${Object.entries(reasonKeys).map(([key,label])=>`<label><input type="radio" name="reason" value="${key}" ${installed && key===p.get('intent')?'checked':''}><span>${escape(label)}</span></label>`).join('')}</div></fieldset>
<div id="follow-up" hidden><label for="area" id="area-label"></label><select id="area"><option value="">—</option><option data-bug value="stops-early">${escape(q.early)}</option><option data-bug value="no-start">${escape(q.start)}</option>${Object.entries(shell.areas).map(([value,label])=>`<option value="${escape(value)}">${escape(label)}</option>`).join('')}</select></div>
<label for="note">${escape(c.addNote)}</label><textarea id="note" rows="4" maxlength="1000" aria-describedby="note-hint"></textarea><small id="note-hint">${escape(c.noteHint)}</small>
<label hidden>Website<input id="website" tabindex="-1" autocomplete="off"></label>
<label class="contact-agreement"><input id="agreement" type="checkbox" required><span>${escape(q.agree)} <a href="${state.base}#privacy" target="_blank" rel="noreferrer">${escape(c.privacy)}</a>.</span></label>
<div id="challenge"></div><p id="error" role="alert"></p><div class="links"><button class="ui-button ui-button-primary" id="send" type="submit">${escape(c.send)}</button><button class="ui-button" type="button" id="skip">${escape(c.skip)}</button></div></form></section>
<section id="done" hidden tabindex="-1" role="status"></section></main><footer>${shell.footer}</footer>
<script type="application/json" nonce="${nonce}" id="feedback-state">${JSON.stringify(state).replaceAll('<','\\u003c')}</script></body></html>`;
}
