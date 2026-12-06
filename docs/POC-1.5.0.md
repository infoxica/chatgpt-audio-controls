# 1.5.0 experiments: findings and limits

These experiments are research fixtures. They are excluded from the 1.5.0 store ZIP and userscript.

## Estimated highlighting

The current capture path retains native audio bytes/MediaSource chunks. It exposes
media time and, when available, duration; no verified sentence/word timing channel
is present in that interface. No claim is made that ChatGPT never exposes timing
in other interfaces.

The opt-in demonstration segments the associated rendered assistant response with
`Intl.Segmenter`, apportions its known duration by text length and creates CSS
Highlight ranges. It follows `currentTime`, so pause, seek and speed adjustments
use the audio timeline rather than an independent timer. Unknown duration or
unassociated response disables the highlight. Navigation/replacement clears the
in-memory association. Text nodes are not rewritten and scrolling is not forced.

Enabling this preference does not generate speech or start playback: use native
Read Aloud, or enable the separate new-response autoplay preference. The visual
work runs after native playback interception, caches sentence segmentation and
rebuilds ranges when response nodes are replaced. Unsupported or failing
highlight APIs disable only the visual effect; browser fixtures verify that
audio, pause/resume and Stop/replay continue.

This estimate cannot model pronunciation, repeated letters, markup omitted from
speech, code, pauses or sentence-specific pacing. It is not word alignment or an
accessibility transcript. Fixture tests verify timing math and safe absence of
metadata; native precision is deliberately not claimed.

## Listen to submitted user messages

**Feasibility remains unverified; no synthesis feature ships.** The existing
integration observes native assistant Read Aloud playback and retains its audio.
It does not expose a verified authenticated contract for speaking user-role
message content. Neither repository fixtures nor a response's generic audio MIME
type establish that such a request is supported.

No guessed internal synthesis request was added, no authentication credential was
read or persisted, and no hidden assistant reply or conversation edit was used.
No external TTS service was substituted. A follow-up requires a native speech
request observed with fictional submitted content and an explicit user action.
If that interface rejects user-role messages, stop at the denial; do not try
alternative access paths. Only a demonstrated, non-mutating supported request
could be routed into the existing retained-payload session later.

This investigation is outside the stable release gate and cannot be represented
as a working or conclusively unsupported product feature.
