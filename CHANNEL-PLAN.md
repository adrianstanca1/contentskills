# Historicaldudes channel plan

Two formats, one topic engine. Research checked 2026-11-30.

## The two videos built

| Format | File | Length | Role |
| --- | --- | --- | --- |
| Short (9:16) | `projects/alexandria-myth/out/cut.mp4` | 35.6s | Discovery. Hook first, payoff fast, "follow for more". |
| Long (16:9) | `projects/alexandria-long/out/long-cut.mp4` | 3:51 | Depth, watch time, monetization. Nine chapters, full sourcing. |

The Short ends with an open loop; the long-form video closes it. Pin a comment linking the long video under the Short when it is public.

## Research summary

- **Shorts:** 22-45s is the sweet spot; ranking leans on swipe-away, completion and rewatches. Hook on the first word. Titles ~55-60 chars, keyword first. Native, watermark-free uploads.
- **Long-form:** the first 60 seconds are the cliff. Open with stakes, not a logo. Engineer re-engagement beats around the 1/3 and 2/3 marks. Thumbnail and title must match the first 10 seconds. Chapters help search and retention.
- **Mix:** 25-40% Shorts by upload count is the reported sweet spot for education channels (roughly 1-2 Shorts per week alongside long-form). Shorts feed discovery; long-form builds subscriber value and RPM.
- **Monetization:** AI-assisted content is allowed when it is original and authentic. Mass-produced templated output and AI personas giving advice on sensitive topics are not. Disclosure of realistic synthetic content is required, but the label alone does not affect earnings.
- **Fact-check:** the Alexandria script matches the scholarly consensus. Caesar's 48 BCE fire was real; one total destruction was not. The Museum continued; the caliph story is much later fiction.

## Publishing cadence

- Start: 1 long-form + 1-2 Shorts per week.
- Each Short should be a distinct entry point, not a clone of the last one.
- Run the Short first to test the hook, then publish the long-form as the destination.
- Pull retention graphs weekly; mark cliffs, plateaus and rewatch spikes.

## Local tooling installed to improve performance

- **System:** zram swap enabled (15.7 GiB, lz4, priority 100); `vm.swappiness=100`, `vm.vfs_cache_pressure=50`; `htop`, `iotop`, `sysstat` installed.
- **Rendering:** no usable GPU on this host (virtio GPU only), so hardware encoders are unavailable. CPU path uses `libx264 -preset veryfast -threads 16`.
- **Narration:** Kokoro remains the default with word timings. Piper 1.8.0 installed with `en_US-lessac-medium` (61 MB, MIT-licensed model) as an alternative: `projects/alexandria-long/narrate-piper.sh`.
- **Visuals:** ImageMagick installed; `fetch-pd-images.sh` pulls openly licensed Wikimedia stills with a credits file. Check licenses before publishing.

## Workflows

Short: `build-storyboard.mjs` -> `npm run check` -> `npm run voice` -> `npm run stills` -> pick -> storyboard page -> approve -> `npm run make`.

Long: `build-project.mjs` -> `npm run voice alexandria-long` -> `render-stills.mjs` -> `assemble.mjs` -> metadata. Chrome needs `CHROME_PATH=/home/administrator/contentskills/.cache/chrome-nosandbox` on this host.

## Implemented tools

- `fast-encode.sh` — CPU-fast FFmpeg encode (`libx264 -preset veryfast -threads 16`).
- `scripts/narrate-piper.mjs` — Piper narration plus local Whisper word timings; output is a drop-in `voice.json`. Verified on a test project.
- `scripts/publish-blotato.mjs` — uploads a local video to Blotato media, then creates a **private** YouTube post with title/description parsed from `publish-metadata.md`. Public uploads require `--public --confirm PUBLISH`.
- `projects/alexandria-long/visuals-pd.json` + `render-stills.mjs --pd` + `assemble.mjs --pd` — long-form variant using five openly licensed Wikimedia images, credited in `projects/alexandria-long/assets/public-domain/credits.md`: `projects/alexandria-long/out/pd/long-cut.mp4`.

Publishing for both goes through Blotato. The API key must be saved to `/home/administrator/.config/opencode/secrets/blotato-api-key` (chmod 600); config references it via `{file:...}`. The uploader fails clearly until the key exists. Nothing publishes publicly without explicit approval of the specific video, title, description and time.
