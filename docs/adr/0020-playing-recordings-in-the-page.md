# 0020. Recordings play in the page, from their publisher

## Context

Meeting pages linked every recording out, so checking a transcript against what
was said meant leaving for YouTube. ADR 0013 rules out keeping copies of media.
Most recordings are on hosts that let another page play them.

## Decision

- A meeting page plays a recording straight from its publisher. The app never
  copies, proxies or caches the media, so ADR 0013 stands.
- How a recording plays comes from its address
  (`apps/web/shared/utils/recordings.ts`), not from the plugin that found it:
  - **YouTube**: YouTube's embedded player, from `youtube-nocookie.com`. The
    page controls it with messages to its frame and loads no Google script.
  - **Swagit**: a `<video>` element on the video's public `/download` address.
    That redirects to a file address that expires after an hour, so the player
    asks again when it stops working.
  - **Audio and video files** on HTTPS: the browser's own player.
  - **Anything else**, including Zoom: a link, as before. Zoom's share page
    can't be controlled from another page.
- Nothing loads from a publisher until the visitor asks to play. `/privacy` says
  what the publisher learns then.
- Transcript times play only the recording the transcript was made from, matched
  by YouTube ID.

## Consequences

- YouTube's
  [developer policies](https://developers.google.com/youtube/terms/developer-policies)
  and
  [required minimum functionality](https://developers.google.com/youtube/terms/required-minimum-functionality)
  apply: the player is at least 200 by 200 pixels with nothing over it, and
  there's no audio-only or background mode. A `Referrer-Policy` that hides this
  site from YouTube would break playback (error 153).
- YouTube's frame messages aren't a documented interface. If they change, videos
  still play, but transcript times may stop moving them.
- A new host needs a rule in `recordings.ts` and a check that it allows playing
  from other pages.
