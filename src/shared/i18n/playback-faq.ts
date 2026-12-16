import { resolveLanguage } from './core';
import { featureCopy } from './features';
import { nextCopy } from './next';
import translations from './playback-faq.json';

/** Shared by the website Help section and the extension dashboard. */
export function playbackFaq(language?: string): [string, string][] {
  const locale = resolveLanguage(language);
  const faq = translations[locale] || translations.en;
  const player = nextCopy(locale);
  const layout = featureCopy(locale);
  return [
    [player.firstPlayReply, player.firstPlayHelp],
    [faq.autoplayQuestion, faq.autoplayAnswer],
    [faq.stopQuestion, faq.stopAnswer],
    [faq.dictationQuestion, player.dictationHelp],
    [faq.freeQuestion, [layout.layout, layout.desktop, layout.placement, player.free].join(' › ') + '. ' + faq.freeMove + ' ' + player.move],
    [player.voiceQuestion, player.voiceAnswer],
  ];
}
