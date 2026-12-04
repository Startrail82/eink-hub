# AI images

An **AI collection** fills itself with pictures drawn by an image generator: a cartoon about today's headline, or anything you can describe in a prompt. The Hub makes each picture shortly before a Canvas changes, so a new one is ready when the Canvas wakes up.

## 1. Connect a generator

Open **Settings > AI images** (admins only). One connection is used by the whole Hub.

Pick the **Service**:

| Service | What it needs |
| --- | --- |
| **Google Gemini** | An API key from [Google AI Studio](https://aistudio.google.com/apikey). |
| **OpenAI** | An API key from [platform.openai.com](https://platform.openai.com/api-keys). |
| **ComfyUI (self-hosted)** | Its address and a workflow, see below. |
| **Another OpenAI-compatible service** | Its address and a model, for anything else that implements `POST /v1/images/generations`, such as LocalAI. |

### Google Gemini and OpenAI

Paste your **API key** and press **Test connection**. The Hub reads the image models of your account, and the **Model** field becomes a list of them. A model is already chosen (`gemini-2.5-flash-image` for Gemini, `gpt-image-1` for OpenAI); pick another one if you prefer, or *Another model…* to type a name the list doesn't show.

The key is stored on the Hub and never shown again. Leave the field empty to keep the saved one. Each picture is charged to your account by Google or OpenAI.

### Another OpenAI-compatible service

| Field | What to enter |
| --- | --- |
| Address | The base address up to and including `/v1`, for example `http://192.168.1.30:8080/v1`. |
| API key | Only if the service asks for one. |
| Model | The model name. **Test connection** lists every model the service offers, as it can't tell which ones draw pictures. |

### Image size

Under **Advanced options**, for Gemini, OpenAI and other compatible services. Leave it empty and the Hub picks a size that matches the Canvas. Enter a size such as `1024x1536` to choose one, or `none` for a service that does not accept a size (xAI's image API is reported to reject it), and no size is sent.

### ComfyUI

| Field | What to enter |
| --- | --- |
| Address | Where ComfyUI runs, for example `http://192.168.1.30:8188`. |
| Username and password | Only when ComfyUI sits behind a login, for example an Authentik proxy. The Hub then signs in with HTTP Basic. With Authentik, use a service account and its app password. Leave empty for a plain ComfyUI. |
| Workflow | Your workflow in **API format** (see below). |

In ComfyUI, build a workflow you are happy with, then use **Save (API Format)** (enable *Dev mode options* in the settings if the entry is missing) and paste the JSON into the Hub. Then put placeholders where the Hub should fill something in. They are listed under the field: click one to add it where the cursor is (a number one gets its quotes when needed, so selecting `12345` in `"seed": 12345` gives `"seed": "{{seed}}"`).

| Placeholder | Replaced by |
| --- | --- |
| `{{prompt}}` | The prompt, inside any text value, for example the `text` of a `CLIPTextEncode` node. Required. |
| `{{negative}}` | The collection's *Negative prompt* (what the picture should not look like), inside any text value, for example the `text` of the second `CLIPTextEncode` node. Optional: without it, collections have no negative prompt. Empty when the collection has none. |
| `"{{seed}}"` | A random number. Write it as a string; the Hub turns it into a number. |
| `"{{width}}"`, `"{{height}}"` | The size for the Canvas, as numbers (the longest side is at most 1216 pixels). |

**Test connection** checks the address (and your key) without generating a picture.

**Remove configuration** forgets the service, its address and its key. AI collections and their pictures stay, but no new pictures are made until a service is set up again. Until one is, the **Sources** page doesn't offer **New AI collection**.

## 2. Create an AI collection

In **Sources**, on the **AI generated** tab, choose **New AI collection** and pick what to draw:

- **A fixed prompt.** The same description every time. The result still differs from picture to picture.
- **An RSS feed.** Each picture is made from the newest feed item that has not been drawn yet. When all items were drawn, it starts again with the newest. Leave the prompt empty for a cartoon of the headline, or write your own with `{title}` and `{description}`. RSS 2.0 and Atom feeds are supported.

### Placeholders

A prompt can contain placeholders. Each time a picture is made, the Hub replaces them with their current value. In the collection's settings they are listed under the prompt in fold-out groups (random choice, date and time, location and weather, and for RSS the feed item); click one to add it to the prompt where the cursor is.

| Placeholder | Replaced by | Example |
| --- | --- | --- |
| `{pick: a \| b \| c}` | One of the options, chosen at random for every picture. See below. | `{pick: mountains \| a rocky coast \| a pine forest}` |
| `{date}` | The day, in English | `Friday 27 November 2026` |
| `{time}` | The nearest full hour, in the Hub's time zone. A picture is made shortly before the Canvas changes, so this is about the time it goes on screen. | `14:00` |
| `{season}` | The season, in English. For now it follows the northern hemisphere. | `winter`, `spring`, `summer`, `autumn` |
| `{title}` | RSS only: the headline of the feed item | |
| `{description}` | RSS only: the summary of the feed item, up to 500 characters | |
| `{place}` | Where the Canvas is: its location from the place list, with region and country, in English | `Lasarte, Basque Country, Spain` |
| `{condition}` | The [weather](/guide/weather) at the Canvas when the picture is made, in English | `clear sky`, `partly cloudy sky`, `overcast sky`, `fog`, `drizzle`, `rain`, `heavy rain`, `snow`, `heavy snow`, `thunderstorm` |
| `{temperature}` | The temperature then, in degrees Celsius | `12°C` |
| `{daypart}` | The part of the day, from the sun at the Canvas: dawn and dusk are the 45 minutes either side of sunrise and sunset | `night`, `dawn`, `morning`, `afternoon`, `dusk`, `evening` |
| `{sunrise}` | Today's sunrise at the Canvas, local time | `08:02` |
| `{sunset}` | Today's sunset at the Canvas, local time | `17:44` |

The place and the weather are for the location of the first Canvas showing the collection, or the hub's location when that Canvas has none; the weather comes from the source chosen under **Settings > Weather**. Once the prompt uses a date, time or weather placeholder, **Picture for (hours ahead)** shows under the placeholders: 0 is the moment the picture is made, and up to 47 makes it for later, like the [weather on the photo](/guide/weather#on-the-photo). A picture made at 01:00 for the whole day can use 12 to be made for 13:00: `{date}`, `{time}`, `{season}` and every weather placeholder (`{daypart}`, `{sunrise}` and `{sunset}` included) are then those of 13:00 and of that day. `{place}` and the feed item do not change.

If the prompt uses `{place}` or a weather placeholder and there is no location, or the weather source does not answer, no picture is made and the collection shows why; the Hub tries again a few minutes later.

An unknown placeholder (a typo, say) is left out rather than sent to the generator as is. For example, `A watercolour of a quiet street on a {season} {date}, around {time}` becomes "A watercolour of a quiet street on a winter Friday 27 November 2026, around 14:00", and `A quiet harbour at {daypart}, {condition}, {temperature}` becomes "A quiet harbour at dusk, rain, 9°C".

**Random choices.** Write `{pick: one | two | three}` to let the Hub choose one of the options at random for every picture, for example `a vast landscape of {pick: mountains | a rocky coast | a pine forest | rolling hills}`. It works in every kind of collection, and you can use it several times in one prompt.

- An option can hold other placeholders, and other picks (the innermost is chosen first): `{pick: a {season} forest | {pick: a coast | a harbour}}`.
- An empty option means nothing: `a quiet lake {pick: | with a small boat}` is a plain lake half of the time.
- The options are chosen before the location and the weather are looked up, so `{pick: a harbour in {condition} weather | a forest}` needs a location only when the first option is chosen.
- A pick that cannot be read (no colon, never closed) is left out of the prompt, like an unknown placeholder.

Choose the **Screen type** and **orientation** the pictures are made for. They are generated at that screen's shape, so they fit without cropping. When you later use the collection on a Canvas with a different resolution or orientation, the Hub warns you that the pictures will be cropped or scaled.

Use **Generate now** in the collection to make a first picture and check the result. Failures (an unreachable service, a refused key) show up on the collection.

## 3. Show it on a Canvas

Use the collection in a schedule like any other. Each Canvas shows the newest picture it has not displayed yet.

The Hub starts generating ten minutes before a Canvas is due to change, whatever the mode (push or pull), and tries again every five minutes if it fails. If it keeps failing, the Canvas shows an older picture from the collection instead.

::: tip A fast generator helps
Generation has to finish before the Canvas wakes. A few minutes is fine. If your generator is slower, use a longer schedule interval.
:::

## Storage

Every generated picture is stored on the Hub. By default the Hub keeps the **20 newest** pictures of each AI collection and takes older ones out of it. Change this under the collection's **Settings** (*Pictures to keep*); `0` keeps everything.

- The picture a Canvas is showing right now (or is about to receive) stays until the Canvas changes to another one.
- A picture you also added to another collection (a favourite, say) stays in that collection. It is only deleted from the Hub when no collection has it any more.

This setting is about the Hub's storage. What a Canvas keeps in its own memory follows the Canvas's own settings.

## Good to know

- The Hub adds no caption of its own to AI pictures. The date caption of a schedule still applies if you switch it on there.
- Each picture costs what your generator charges. A schedule that changes every hour with OpenAI generates 24 pictures a day.

## Adding an image provider

The Hub draws its pictures through a small interface, so another service can be added without touching the rest, and a new provider can come as a separate pull request. Gemini, OpenAI and other OpenAI-compatible services share one implementation (`openaiLike`), and ComfyUI has its own.

A provider is an object (`ImageProvider`, in `apps/server/src/lib/ai/providers.ts`) with:

| Field | Meaning |
| --- | --- |
| `id`, `label`, `labelKey` | A stable name that is saved in the settings, and the name shown in Settings: `label` as it is (a brand name), or `labelKey` to translate it. |
| `fields` | The settings it needs (`url`, `apiKey`, `username`, `model`, `size` or `workflow`), each with a type (`text`, `password` or `textarea`), a label, a hint and a placeholder. `advanced: true` puts a field under *Advanced options*. Settings draws exactly these fields. |
| `defaultModel` | Optional. Put in the model field when the service is chosen, and used when it is left empty. |
| `listsModels` | Optional. Set it when `test` returns the models, so Settings offers them as a list. |
| `configured(cfg)` | Whether enough is filled in to try a generation. |
| `generate(cfg, prompt, opts, timeout)` | Draw one picture and return its bytes. Throw an `AiError` with a readable message on failure. |
| `test(cfg)` | Check the address and key without generating anything. Return `{ server }`, a short description of what answered, and `models`, the image models, when the service can list them. |

A hosted service that speaks the OpenAI images API only needs a few lines with `openaiLike`: its id and name, its fixed address, a default model and a test that tells its image models apart.

To add one:

1. Write the provider in `providers.ts` and add it to the `imageProviders` list. Settings, the connection test and the generation pick it up from there.
2. Add the labels and hints of any new field to every language in `apps/web/src/i18n`.
3. Add tests with a stubbed `fetch` (see `apps/server/test/ai.test.ts`); the tests must not call the real service.
4. **Test it against the real service** with a real key before you open the pull request, and say in the description that you did. Only add a service that was tried for real.
