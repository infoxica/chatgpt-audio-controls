import {json, readInput} from './http';
import {submitContact} from './contact';
import {contactPage} from './contact-page';
import {verifyChallenge} from './turnstile';
import releaseLocales from './locales.generated.json';
import { feedbackLocale, renderForm } from './page';
import { refreshStats, serveStats } from './extension-stats';
import { servePublic } from './public-site';

const uninstallReasons = ['broken', 'intrusive', 'slow', 'difficult', 'missing', 'language', 'unneeded', 'other'];
const browsers = ['Chrome', 'Chromium', 'Edge', 'Firefox', 'Safari', 'Other'];
const systems = ['Windows', 'macOS', 'Linux', 'ChromeOS', 'Android', 'Other'];
export default {
  async scheduled(event: ScheduledController, env: Env) {
    await refreshStats(env, event.scheduledTime);
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/contact' || url.pathname === '/contact/') return contactPage(request, env);
    if (url.pathname === '/api/contact') return submitContact(request, env);
    if (url.pathname === '/api/extension-stats') return serveStats(request, env);
    if (request.method === 'GET' && url.pathname === '/health') {
      try { await env.DB.prepare('SELECT 1 FROM feedback LIMIT 1').first(); return json({ ok: true }); }
      catch { return json({ ok: false }, 503); }
    }
    if (request.method === 'GET' && url.pathname === '/feedback') {
      if (!env.TURNSTILE_SITE_KEY || (env.ENVIRONMENT !== 'local' && env.TURNSTILE_SITE_KEY.startsWith('1x000'))) return new Response('Feedback is temporarily unavailable.', { status: 503 });
      const nonce = crypto.randomUUID().replaceAll('-', '');
      const shell = await env.ASSETS.fetch(new URL("/assets/feedback/" + feedbackLocale(url) + ".json", url));
      if (!shell.ok) return new Response("Feedback is temporarily unavailable.", {status:503});
      return new Response(renderForm(url, env.TURNSTILE_SITE_KEY, nonce, await shell.json()), { headers: {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': `default-src 'none'; script-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com; style-src 'self' 'nonce-${nonce}'; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
      } });
    }
    if (url.pathname !== '/api/feedback') {
      if (/^\/(?:feedback|health|api)(?:\/|$)/.test(url.pathname)) return new Response('Not found', {status:404});
      return servePublic(request, env.ASSETS);
    }
    if (request.method !== 'POST') return json({ saved: false, error: 'method' }, 405);
    if (request.headers.get('origin') !== url.origin) return json({ saved: false, error: 'origin' }, 403);
    let input: Record<string, unknown>;
    try { input = await readInput(request); } catch (error) { return json({ saved: false, error: 'invalid' }, error instanceof Error && error.message === 'large' ? 413 : 400); }
    const { id, source, reason, comment, locale, version, browser, os, token, screenResolution, acceptedTerms, area } = input;
    const reasons = source === 'uninstall' ? uninstallReasons : source === 'installed' ? ['bug', 'suggestion', 'other'] : [];
    if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
      || typeof reason !== 'string' || !reasons.includes(reason)
      || typeof comment !== 'string' || comment.length > 1000
      || typeof locale !== 'string' || !Object.hasOwn(releaseLocales, locale)
      || typeof version !== 'string' || !/^(?:unknown|\d{1,5}\.\d{1,5}\.\d{1,5})$/.test(version)
      || typeof browser !== 'string' || !browsers.includes(browser)
      || typeof os !== 'string' || !systems.includes(os)
      || (area !== undefined && (!['bug','broken','missing','suggestion'].includes(reason) || typeof area !== 'string' || !['playback','seek','controls','download','shortcuts','voice','other','stops-early','no-start'].includes(area) || (['stops-early','no-start'].includes(area) && !['bug','broken'].includes(reason))))
      || (screenResolution !== undefined && (typeof screenResolution !== 'string' || !/^[1-9][0-9]{0,4}x[1-9][0-9]{0,4}$/.test(screenResolution)))
      || typeof token !== 'string' || token.length > 2048 || input.website) return json({ saved: false, error: 'invalid' }, 400);
    // Preserve the hash of submissions made before screen size was included.
    const fields = [source, reason, comment, locale, version, browser, os, 1];
    if (typeof screenResolution === 'string') fields.push(screenResolution);
    if (acceptedTerms === true) fields.push('consent-v2', typeof area === 'string' ? area : '');
    const payload = JSON.stringify(fields);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))), b => b.toString(16).padStart(2, '0')).join('');
    try {
      const existing = await env.DB.prepare('SELECT payload_hash FROM feedback WHERE id = ?').bind(id).first<{ payload_hash: string }>();
      if (existing) return existing.payload_hash === hash ? json({ saved: true, id }) : json({ saved: false, error: 'conflict' }, 409);
      if (acceptedTerms !== true) return json({saved:false,error:'consent'},400);
      const challenge = await verifyChallenge(env, url.hostname, 'feedback', token);
      if (challenge !== 200) return json({saved: false, error: 'challenge'}, challenge);
      // A unique primary key closes the race between simultaneous submissions.
      await env.DB.prepare('INSERT INTO feedback (id, source, reason, comment, locale, extension_version, browser, os, form_version, payload_hash, screen_resolution, issue_area) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
        .bind(id, source, reason, comment, locale, version, browser, os, hash, screenResolution ?? null, area ?? null).run();
      const saved = await env.DB.prepare('SELECT payload_hash FROM feedback WHERE id = ?').bind(id).first<{ payload_hash: string }>();
      if (saved?.payload_hash !== hash) return json({ saved: false, error: 'conflict' }, 409);
      console.log(JSON.stringify({ event: 'feedback_saved', source }));
      return json({ saved: true, id });
    } catch {
      console.error(JSON.stringify({ event: 'feedback_failed' }));
      return json({ saved: false, error: 'unavailable' }, 503);
    }
  },
} satisfies ExportedHandler<Env>;
