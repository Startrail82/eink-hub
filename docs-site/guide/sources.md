# Sources

A **source** is where the pictures of your collections come from. Each one is set up once, by an admin, under **Settings → Photo sources**, and then used in **Collections**.

## The sources

| Source | What it does | Set up |
| --- | --- | --- |
| [Uploads](/guide/uploads) | Photos you upload to the hub yourself. | Nothing: on by default. |
| [Immich](/guide/immich) | Albums, people, favourites, memories and smart searches from your [Immich](https://immich.app) server. | Your Immich address and an API key. |
| [AI images](/guide/ai-images) | Pictures drawn by an image generator from a prompt or an RSS feed. | A generator: Gemini, OpenAI, ComfyUI or another OpenAI-compatible service. |

A source that is not set up shows as **Not set up** in **New collection**, and one that is switched off as **Turned off**. Only admins can set them up; other users see *an administrator has to set it up*.

## How sources fill collections

A collection is one of two kinds (more in [Collections & schedules](/guide/schedules#collections)):

### Hand-picked

Single pictures from any source, mixed freely. In the collection, press **Upload** or **Add more** and pick from Uploads, Immich or any of your other collections (AI ones included).

### Automatic

Filled by exactly **one** source with its own settings, such as an Immich album or an AI prompt, and kept in sync by itself. Uploads can only fill hand-picked collections.

Want another source? See [Adding a source](/development/sources).
