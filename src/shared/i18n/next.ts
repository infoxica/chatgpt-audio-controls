import { resolveLanguage } from './core';
import translations from './next.json';
export const nextEnglish = {
  previousReply: 'Previous reply', nextReply: 'Next reply',
  firstPlayHelp: 'Press Play or its shortcut to read the latest reply. To start with the reply nearest the middle of your screen, choose Reply in view in playback settings.',
  firstPlayReply: 'When starting Read Aloud', latestReply: 'Latest reply', replyInView: 'Reply in view',
  regenerate: 'Request fresh audio for this response',
  reloadAudio: 'Reload this chat for fresh audio? Finish any edits or uploads first.',
  stop: 'Stop audio', free: 'Free floating', autoplay: 'Automatically read new responses',
  dictation: 'Start / finish dictation', dictationUnavailable: 'Open a ChatGPT chat with its dictation microphone available, then try again.',
  dictationHelp: 'Where available, first configure dictation in ChatGPT settings. Assign the same compatible shortcut in your browser extension shortcuts and choose Global. The shortcut brings ChatGPT forward; finishing dictation does not send your message.',
  move: 'Use arrow keys to move; Shift moves 10 pixels. Enter saves; Escape cancels.',
  voiceQuestion: 'Why do some words sound unusual?',
  voiceAnswer: 'ChatGPT generates the voice and pronunciation; Audio Controls manages playback. Repeated letters, slang, and unusual spellings can sometimes sound unexpected. Try ChatGPT’s native Read Aloud for comparison. If the audio sounds different only with the extension enabled, please report it so we can investigate.',
};
export function nextCopy(language?: string): typeof nextEnglish {
  return { ...nextEnglish, ...(translations as Record<string, Partial<typeof nextEnglish>>)[resolveLanguage(language)] };
}
