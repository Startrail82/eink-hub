# Sources

A **source** is where the pictures of your collections come from. Each one is set up once, by an admin, under **Settings → Photo sources**, and then used in **Collections**.

## The sources

| Source | What it does | Set up | [Collections](/guide/schedules#collections) |
| --- | --- | --- | --- |
| [Uploads](/guide/uploads) | Photos you upload to the hub yourself. | Nothing: on by default. | Hand-picked |
| [Immich](/guide/immich) | Albums, people, favourites, memories and smart searches from your [Immich](https://immich.app) server. | Your Immich address and an API key. | Hand-picked and automatic |
| [AI images](/guide/ai-images) | Pictures drawn by an image generator from a prompt or an RSS feed. | A generator: Gemini, OpenAI, ComfyUI or another OpenAI-compatible service. | Automatic |
| [NASA picture of the day](/guide/apod) | NASA's astronomy picture of each day, with its title and explanation. | Nothing; an API key of its own is optional. | Automatic |
| [Wikimedia Commons picture of the day](/guide/commons) | The photo the Commons community picks each day, with its description, author and licence. | Nothing. | Automatic |
| [Weather report](/guide/weather-report) | A picture of the forecast, drawn shortly before a Canvas changes. | A [location](/guide/locations) and a [weather source](/guide/locations#weather). | Automatic |

A source that is not set up shows as **Not set up** in **New collection**, and one that is switched off as **Turned off**. Only admins can set them up; other users see *an administrator has to set it up*.

## Send a photo by hand

Besides [schedules](/guide/schedules#schedules), you can put any picture on a Canvas right away. Open a collection (or browse a source), tap a photo and press **Send**, then pick the Canvas. The preview is exactly what the frame will receive. Choose the fit (smart crop, crop by hand, border or blurred background) and, if you like, a [label](/guide/schedules#label-on-the-photo).

If the frame is asleep, the photo is queued and shown the next time it wakes. A schedule changes the picture again at its next time.

To show a photo again, open the frame's **History** tab and tap it: the send dialog opens with that frame already picked.

Want another source? See [Adding a source](/development/sources).
