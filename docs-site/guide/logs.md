# Logs

When something fails, **Logs** in the menu (admins only) shows what happened. It has two views, with the same tools: filters, a search field, **Download** and **Clear**.

## Hub log

The hub's own log, live: the last 2000 lines since it started, filtered by level, Canvas and text. Warnings and errors stand out, and the structured data of a line folds under it. **Clear** empties what the page shows; `hub.log` in the data folder keeps everything.

## Service errors

Every failure of an outside service (Immich, a Canvas, SwitchBot, the AI image service, the weather source, Unsplash, Google Photos, the NASA or Wikimedia Commons picture of the day) from the last 30 days, with what the hub was doing, which Canvas or collection it was for, and the message in your language. The service's own answer (status, body) folds under **Technical detail**. The same failure repeated within a day shows once, with a count. These are kept in the hub's database, so they survive a restart. A Canvas that is asleep is not a failure, so it does not appear here.

## Reporting a problem

Press **Download** in each view and attach the files to the [issue](https://github.com/yayitazale/eink-hub/issues). They start with the hub's version, and service errors come out in English whatever language the page is in, with the filters you chose.
