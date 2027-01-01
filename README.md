# Custom Automations Dashboard

A simple website dashboard for your Discord bot.

## Bot deployment

For production hosting, prefer environment variables over storing secrets in `config.json`.

Example:

```bash
export DISCORD_TOKEN="your-bot-token"
npm start
```

The bot will read `DISCORD_TOKEN` first and fall back to `config.json` only if the environment variable is not set.

`/sections` is a temporary Components V2 demo with three example sections and buttons. Each button replies privately with the selected number. It uses the normal moderator command access; restart the bot or use `/synccommands` to register it.

## Appeal notifications

Bot admins can use `/appealnotification` to write a message, review the target count and ticket channels, and confirm or cancel before sending. It scans the bot's appeal-filter log and sends once per pending, open appeal thread; closed or resolved appeals and unlogged appeals are excluded. If the full channel list cannot fit in the confirmation, nothing is sent. No one is pinged, including mentions typed in the message. Scan and delivery failures are reported; check bot logs for details. The bot needs access to the log history and appeal threads. Restart or run `/synccommands` to register the command.

## Content channel

Use `/setcontentchannel` to select the text channel for creator links. HTTP(S) links containing `youtube` or `tiktok` anywhere in the URL (case-insensitive), as well as `youtu.be` links, trigger a fire reaction and the existing creator-role ping. This includes mobile and shortened link variations; plain-text platform names do not trigger it.

## Discord timestamps

Use `/timezone timezone:America/New_York` (or another IANA timezone or `UTC`) to save your personal timezone. `/time time:` accepts durations such as `9h`, `in 2 hours`, or `2h 30m`; clock times such as `9:00 PM` or `21:00`; dates in `MM/DD/YYYY`; and date/time combinations in either order. Durations are relative to now and do not require a timezone. Clock times and dates require a saved timezone; time-only inputs use the next occurrence, while date-only inputs use midnight. Times skipped or repeated during daylight-saving changes are rejected rather than guessed. Results are private and show inline syntax and previews for all seven Discord timestamp styles in an embed-like container. **New Time** opens a modal and updates the same result.

Both commands support server installs and user installs, including bot DMs, other DMs, and group DMs. To use them in private conversations or servers where the bot is not installed, enable User Install in Discord's Developer Portal and install the app to your own account. Responses remain private. The commands are available to everyone in servers by default, including when `/publicperms` roles are configured; `/manage` can change their access level. Timezone preferences are shared across servers and DMs and saved in `data/timezones.json`; retain it across deployments. Restart or run `/synccommands` to register the global commands; Discord may take time to display them.

## Roblox watchlist

Moderators permitted by the server's configured `/perms` can use the private **Add To Watchlist** / **Remove From Watchlist** toggle on `/info`. Normal additions include the note `User Was Reported Previously` and the current thread link when used in a thread. `/info` access requirements are unchanged. Bot admins see both the normal toggle and **Add To Custom Watchlist** / **Remove From Custom Watchlist**. Custom entries override normal entries, preserving their date and note, and cannot be removed by moderators; existing entries are treated as custom entries. The normal toggle is disabled for custom entries; admins must use the custom toggle to remove them. Membership remains one shared list.

Only bot admins can use `/watchlist` to view or remove any entry. Use its note dropdown to add or edit a context note (up to 800 characters); submit a blank note to clear it. Notes appear beneath the added date in new info embeds without changing that date. Watchlist membership is shared across servers and saved in `data/watchlist.json`; keep this file across deployments. Info embeds show the date added. Only custom entries require higher-up review: automatic info includes that instruction, and duplicate reports stay open, including during reconciliation or if made custom during a closure countdown. Normal entries do not show the instruction or prevent normal duplicate-report auto-closure. Automatic detection of custom entries appends `🚨` to the existing ticket name once; normal entries leave the ticket name unchanged. The bot needs Manage Threads permission. Names too long to append the marker are left unchanged and the error is logged. Existing messages and ticket names are not retroactively updated. Restart or run `/synccommands` to register `/watchlist`.

## Exploiter report status

Moderators with `/perms` access can use `/status` inside exploiter report threads to add **❗Owner Authority**, **💼 Head Authority**, or **🎮 DMCA Report**, or remove the status. The command replaces only a trailing status emoji and preserves the rest of the ticket title, including a trailing watchlist 🚨. The bot needs Manage Threads; names that would exceed Discord's 100-character limit are left unchanged. Restart or run `/synccommands` to register the command.

## Forum Automod

Forum Automod log messages mention role `1586255921212956764`. The role must be mentionable or the bot must have permission to mention all roles for Discord to notify its members.

The Automod rule list has **Previous** and **Next** buttons when there are more than 10 rules. Paging only changes the displayed list; it does not change saved rules.

In `/manage` select **Automod**, then **Forum Automod**. The new draft is disabled and defaults to `Selling, Robux, USD`; edit its comma-separated whole words with **Field** and review the role/user filters before enabling and saving it. To change it later, select the saved rule and choose **Edit Selected**. Only newly created post titles in CM Trading Forum (`1483292924673523815`) and TBD Trading Forum (`1586251870375247912`) are checked, case-insensitively; one matching whole word deletes the post and applies role `1483285097015673024` to restrict the author from creating posts. Existing rules allowing only the original forum also cover the new forum without rewriting their settings; use the ignored channels filter to exclude a forum. Other configured allowed and ignored channel filters apply normally. The role must be configured in Discord to deny posting in both forums. Administrators, bot admins and configured ignored roles/users are exempt. Existing posts and messages are not scanned. The bot needs Manage Threads, Manage Roles, and a role above the restriction role. A successful restriction is logged and a DM is attempted; a closed DM does not undo it. The default **Log Channel** is `1577552335507562586`; its embed shows the forum, post and restriction outcomes, server nickname and, if that nickname matches a Roblox username, its Roblox user ID. This is a username match, not proof of account ownership. Manually added moderators and bot admins can use **Revoke Action** on the log to remove the restriction role. The bot needs permission to send embeds in that channel. Failures are reported in the bot logs and the action embed.

## Game statistics

`/statistics game:<Timebomb Duels|Custom Minigames> type:<Visits|CCU|New Players|Favorites|Likes|Dislikes> [milestone:<goal>]` shows an ephemeral, non-updating snapshot of the selected game, visible only to the person running the command, with a link button to the game. Game and type are required; the optional milestone applies to the selected statistic. The command defaults to moderator access through the existing `/perms` roles; its access level can also be changed through `/manage`.

- Visits: current total, visits gained in the rolling past 24 hours and 7 days, and daily/weekly visit rates across all collected history. Rates need at least five minutes of history; the weekly rate is the daily rate multiplied by seven, not a completed week's total.
- CCU: current players online, time-weighted average CCU, and sampled peak CCU over the past 24 hours and 7 days. Peaks can miss spikes between samples. Incomplete time coverage is labeled, and samples are held for at most ten minutes so outages are not treated as observed activity.
- New Players: Roblox's rolling past-24-hour count of awards for the configured game badge, plus a past-7-day count calculated from badge-total snapshots. The badges are `Alpha` for Timebomb Duels and `Played Custom Minigames!` for Custom Minigames; badge awards are used as a proxy for new players.
- Favorites, Likes, and Dislikes: current totals plus net change in the rolling past 24 hours and 7 days. Net changes can be negative if players remove a favorite or vote.
- Milestone: an optional positive goal (commas accepted) shows the remaining count for the selected metric. Visits uses the saved all-history daily visit average. Favorites, Likes, Dislikes, and all-time badge awards use their own daily net growth across retained valid snapshots (up to eight days, with at least five minutes required). Dates are projections, not guarantees; zero/negative growth or missing data cannot produce a date. New Players shows separate rolling-24-hour and all-time badge-total milestones. CCU and rolling-24-hour goals show remaining counts without an estimated date because these values fluctuate rather than accumulate.
- Collection starts automatically on bot startup and repeats approximately every five minutes, without anyone running the command. Commands only read the latest saved snapshot (including its timestamp); they never trigger extra API requests. No Discord messages or routine collection logs are sent; only failures are logged. The bot saves each game's history separately: Timebomb Duels in `data/game-statistics.json` and Custom Minigames in `data/game-statistics-custom-minigames.json`. New metrics are appended to these existing files without resetting old visit/CCU snapshots or their averages. Keep these files across deploys and back them up. Run only one collector per data directory.
- Historical data cannot be backfilled from Roblox. Existing Visits/CCU history is preserved; new badge/favorite/vote history begins on the first successful collection after deployment, so their 24-hour and 7-day net changes fill in as history accumulates. Rolling visit totals remain unavailable until the relevant starting snapshot exists (within ten minutes of the window boundary); counts have approximately five-minute resolution. Visits use net growth between saved totals, including negative corrections. Recorded decreases no longer disable calculations or add a warning paragraph to the embed. These figures are net changes, not gross new visits; nonpositive growth cannot produce a milestone date. Existing history and persisted decrease flags are retained without resetting or rewriting them.
- The most recent eight days of raw snapshots are retained, plus the original baseline used for all-history visit rates. History survives restarts. API/storage failures are logged; invalid history is not silently overwritten.

Restart the bot to begin collection and register the new command. If needed, use `/synccommands` to refresh the server's commands.

Run the focused tests with `node --test tests/game-statistics.test.js`.

## GIF conversion

`/gif` and `?gif` show "Generating..." with the application's animated Loading emoji before downloading and converting an image or video, then replace that message with the GIF or an error. `/gif` preserves its ephemeral and spoiler options; `?gif video` uses the same loading behavior for video attachments.

## Transcript scan

`/transcriptscan count:<1–10000> list:<1–100>` ranks the people mentioned in the **Opened By** field of the newest `count` Ticket Closed transcript embeds in channel `964450455247794246`. Other mentions, including **Closed By** and **Claimed By**, are not counted; moderators are included if they opened a ticket. The command privately displays “Searching transcripts...” with the Loading emoji and the number of transcript embeds scanned out of the requested count; progress updates are throttled to avoid excessive Discord requests. It then replaces the message with the leaderboard or an error. The private leaderboard shows up to `list` people, 25 per page. It reports the number of transcript embeds scanned and how many had no recognizable opener. Fewer than `count` may be available; messages and embeds that are not Ticket Closed transcripts do not count toward the limit. The command uses the existing `/perms` moderator role access and requires the bot to be able to read the channel and its history. Restart the bot or run `/synccommands` to register it.

## Roblox blacklists

Evidence retries stop at the first successful download. Direct TikTok links ignore tracking parameters when deduplicating message text and embeds within a request. Completed fetches are not tracked: running fetch again for the same message or link downloads and posts a fresh copy. Only an active download is temporarily guarded against overlapping requests.

Both fetch commands show `Fetching...` with the same animated Loading emoji as `?gif`, then replace that message with the saved video or final status. The loading message stays in place during download retries.

Evidence videos are saved only on request, not automatically. Reply to a message containing TikTok, YouTube, Medal, Streamable or direct `transcode-*.8mb.video` MP4 links with `?fetch` to save its supported clips as MP4 attachment replies to that source message, or use `/fetch link:<video URL>` to save one clip as a public slash-command response. 8mb.video links are temporary and can expire or run out of downloads; the bot downloads them directly once without following redirects, and cannot recover unavailable clips. Both commands work in server channels and threads, and require a role selected through `/perms` or bot-admin access. The replied-to message must be in the same channel. Unconfigured role access does not make fetch public. Fetch has no video-age limit and does not require a verified upload date; old videos and videos without date metadata can be downloaded. Automatic five-day age-warning reactions for posted links remain unchanged and do not scan 8mb.video. `/repoststatus` has been removed; any existing `data/video-repost-state.json` is ignored and need not be deleted. Restart the bot or use `/synccommands` to register `/fetch`.

Install `yt-dlp` on the bot host and set `YT_DLP_PATH` to its executable if it is not on PATH. On Ubuntu, one isolated setup is `python3 -m venv /root/.local/share/evidence-downloader`, then `/root/.local/share/evidence-downloader/bin/pip install yt-dlp`; this may require the OS's `python3-venv` package. Set `YT_DLP_PATH=/root/.local/share/evidence-downloader/bin/yt-dlp` in the PM2 environment, then restart with `--update-env`. Reposting uses a single MP4 format with audio; formats requiring separate-stream merging are not supported. No cookies, authentication or restrictions bypass are configured. Downloads can still be blocked by a platform.

Files are limited to the smaller of 100 MiB and the guild upload limit, with a two-minute timeout per download attempt and a size monitor. Failed yt-dlp runs and download timeouts get up to three total attempts, separated by two seconds; unsuccessful attempts are logged and partial files are removed before retrying. A successful retry posts only the video, not an intermediate error message. Missing downloader tools, invalid files and size-limit failures are not retried; upload failures are not retried to avoid duplicate replies. There is one active download globally, including retry pauses; simultaneous requests receive a busy notice rather than an unbounded queue. Equivalent links in one message are deduplicated by the link scanner, but fetching separate messages can create separate copies. The bot needs Attach Files and Read Message History permissions. Final download/upload failures are reported and logged, and temporary download directories are cleaned up. Run `node --test tests/video-age.test.js tests/video-repost.test.js` for focused tests.

New messages in threads under exploiter report channel `964450684613328916` receive a warning reaction (⚠️) if any linked TikTok, YouTube, Medal.tv or Streamable video was uploaded more than five days before the message was sent (strictly over 120 hours). Standard and shortened TikTok links, plus YouTube watch, youtu.be, Shorts, live, embed and legacy /v/ or /e/ video links in message text and embed descriptions/fields are checked. YouTube mobile, music and privacy-enhanced embed hosts are supported; tracking parameters are ignored and equivalent YouTube links are checked once. Medal.tv supports `/games/<game>/clips/<id>`, `/clips/<id>` and singular `/clip/` variants on `medal.tv` and `www.medal.tv`; invite parameters are removed, and the matching clip's public structured upload metadata is used. Streamable supports `streamable.com/<id>` and `/e/<id>` embed links, including `www` and tracking parameters; the canonical page identity and public structured upload timestamp are checked. This does not apply in the parent channel, other channels or appeals, and does not backfill old messages. The bot reads public upload metadata, follows only approved platform HTTPS redirects, and needs permission to add reactions. When YouTube omits the exact timestamp but returns a publication date (for example, `Mar 4, 2024`), the bot conservatively uses the end of that day in UTC-12; warnings near the five-day boundary may be delayed rather than issued early. Private/deleted videos, blocked requests with no usable dates or unavailable dates are logged without guessing or reacting. The warning scan alone does not download videos; no YouTube API key is required. Run `node --test tests/video-age.test.js` for focused tests.

`/stats` and `/summary` rank moderators by monthly Roblox blacklist bans, without quota percentages or status emojis. Saved logs and monthly overrides are unchanged.

Bot admins can use `/adminperformance moderator:<user>` to privately view the same performance panel and monthly bans for a selected moderator. Restart or run `/synccommands` to register the command.

Performance comparisons are grouped by week and month, showing the previous period first and the current period second. The Bans and Average ratings use the same period counts but different rating tiers; the separately displayed averages remain all-time averages.

The moderator's Bans All Time count starts at midnight Eastern on January 1, 2027 and continues across subsequent years. The start countdown is omitted when the panel is opened after that time; older logs remain unchanged.

The daily, weekly, and monthly averages include live countdowns to the next Eastern calendar period; recorded bans can change an average before then.

The private `/performance` display (formerly `/modpanel` and `/quota`) shows the moderator's current-month and previous-month bans, all moderators' current-month bans, and their daily, weekly, and monthly averages since their first recorded ban. Weekly and Monthly Bans performance compare the current period so far with the entire previous period using tiers from Heavily Underperforming through Perfect Performance; values between listed ranges use the nearest range, with ties going to the less extreme label, and increases above 2000% remain Perfect Performance. Weekly and Monthly Average performance apply separate continuous tiers to the same previous-period comparisons: zero bans is No Performance, decreases of at least 10% are Decreased Performance, smaller decreases are Slightly Decreased Performance, no change is Neutral Performance, increases below 10% are Slight Increased Performance, increases from 10% to below 100% are Increased Performance, and increases of 100% or more are Great Performance. Average tiers use the precise percentage before display rounding. With zero bans in the previous period, zero in the current period is Neutral Performance and a positive count has no previous-period comparison. The separately displayed all-time averages include inactive calendar periods and are displayed rounded to whole numbers; weeks start Monday and dates use Eastern time. Totals deduplicate the same user and blacklist within each month, like `/stats`, but do not include manual stats overrides. Saved overrides and other commands are unchanged. The **Goals** button currently responds privately with `Coming Soon`. The month-named **Bans** button shows the user's logged Trello blacklist bans for the current Eastern calendar month, newest first, with timestamps, Roblox IDs and usernames in a private paginated embed. Logged usernames are shown when available; missing names are looked up from Roblox for the displayed page. Unavailable names are marked, and lookup failures are logged and noted in the footer. It lists actual logged actions, including repeat bans, so it can differ from the deduplicated totals. The prefix performance display uses the same statistics. Restart or run `/synccommands` to register the renamed command.

For automatically scanned exploit-report tickets, the bot sends the normal info embed for every Roblox user who passes the ticket filters. A user found in either Trello blacklist list gets a **Status** section with `⚠️Already Banned` and no **Ban** button (the **Unban** button remains). Automatic duplicate closure is considered only when exactly one user passes the filters and has an info embed; tickets with multiple eligible info embeds remain open so moderators can review each report. Every 15 minutes, while automatic ticket scanning is enabled, the bot rechecks active exploit-report tickets against Trello so older open reports can be handled after a later ban. Reconciliation reads existing bot info embeds across the ticket's message history and fetches both Trello blacklist lists once per sweep. It never requests Roblox profiles, usernames, inventory or badges, and never reposts info embeds. Tickets without an existing info embed remain open; use `/scaninfo` to inspect them manually. If a single-embed report's account is listed, the bot identifies the first non-bot user added by the Reports bot, attempts to DM them, and posts a notice with a live 30-second countdown and a red **Don't Close** button. Anyone in the thread may press it during the countdown to cancel closure and leave the ticket open for more evidence; the button is removed when pressed or when time expires. Previously notified tickets, including cancelled countdowns, are skipped by future sweeps even after a restart. Otherwise the bot locks and archives the thread after 30 seconds. If the opener, owner credentials, or Trello lookup cannot be verified, it logs the issue and leaves the ticket open. If DMs are disabled, the in-thread notice still goes out. The bot needs thread send/manage permissions.

`/dupescan` immediately runs this duplicate check across open exploit-report tickets without waiting for the 15-minute schedule. It uses the same role access configured for other moderator commands and can run even when automatic ticket scanning is disabled.

Automatic info scans also run for exploit-report questionnaire threads in the mixed-purpose channel `1406849874925719583`. Appeals questionnaires are not treated as exploit reports. These threads receive the regular Roblox info embed and already-banned status when applicable, but are never DM'd, notified, locked, archived, or automatically closed by duplicate-report handling; appeals remain a manual process.

Automatic info scans run when new tickets or questionnaire messages arrive, not as a periodic Roblox backfill of all older tickets. This prevents background scans from exhausting Roblox rate limits needed by moderator commands. Run the focused sweep tests with `node --test tests/ticket-reconciliation.test.js`.

`/info user:<username or ID>` requires a user and retains its existing profile lookup. `/search displayname:<Display Name> [item:<asset ID>]` replaces `/displayname` and searches for exact Roblox display-name matches (case-insensitive). The optional item is a positive Roblox catalog asset ID, not a bundle ID. Both commands retain manual-moderator access and the existing moderator permission policy; saved `/displayname` access and global registration settings carry over to `/search`. Results are ephemeral and numbered as username - ID, with profile links, 15 per page and up to ten pages. Back/Next buttons expire after five minutes. The command combines the existing user search with Roblox's people-search endpoint (for names of at least three characters), checking at most ten pages and 150 matches per source. It alternates between sources, removes duplicates, and checks/displays at most 150 combined matches. Both searches may omit accounts; the people-search endpoint is undocumented and may differ from signed-in website results. A failed or skipped people search is shown in the footer. Empty matches and API failures are reported explicitly. Restart to register the changed commands, or use `/synccommands`.

Search results use the same inventory badge-ownership lookup and badge IDs as normal `/info`: Timebomb Duels badge `2142457718` and Custom Minigames badge `2124646244`. Checks use at most four concurrent requests and a shared 30-second timeout. Without an item, badge-confirmed players appear first under **Top Results**, followed by **Other Results**. When an item is supplied, confirmed owners with a game badge appear first, followed by other confirmed owners, badge-confirmed players, and other results, preserving search order within each group. A played badge is evidence of prior play, not current presence or proof of wrongdoing. Private inventories, failed checks and rate limits can make ownership unknown; unavailable checks are counted in visible warnings and are not treated as confirmed ownership. Roblox may restrict access to the item-ownership endpoint. Rate limiting stops additional checks. The animated Loading emoji appears while checking; page navigation reuses the cached ranking.

Run the display-name tests with `node --test tests/info.test.js`.

Each Top Results entry includes **Played Timebomb Duels**, **Played Custom Minigames**, or **Played Both Games**, based on confirmed badge ownership. Other Results entries do not receive a played label.

In `/info`, click Ban to choose Blacklist or TB Duels Blacklist (the existing two-week duration), or the green **1 Week** button. The one-week path opens a required Trello-comment modal, then shows the two list choices. Selecting a list creates a card with a due date seven days from creation and posts the context as a Trello comment using your registered credentials. Existing cards are not duplicated or modified. Moderator access and ban-stat logging are unchanged.

The green **Farmers** button offers the same game choices to manually added moderators. It creates a card or updates an existing card only in the selected game's list, sets its due date to 180 days from the action, and posts `API Ban Awaiting (Banned For Win Farming)`. It adds the Roblox user to the custom watchlist with `Win Farmer`, appending to any existing note without changing the original watchlist date. If the note would exceed the 800-character limit, the existing entry is left unchanged and the failure is reported. The button does not itself perform an API ban.

Farmers uses the same delayed due-date verification and correction as 1 Week. Failures to set or confirm the date, post the comment, or save the watchlist are reported individually so moderators can correct partial results. Repeated use can add another Trello comment and resets the 180-day date.

The one-week path explicitly updates the due date after card creation and posts the comment, then checks the saved date every five seconds for up to 30 seconds, reapplying it if the board's automation overwrites it. Checks stop after two consecutive matching lookups; a mismatch resets the confirmation count. It does not report success based only on the immediate update response. Failed updates or verification produce a warning identifying whether the comment was saved. Automation running after confirmation can still change the date; adjust the board's default two-week rule to exclude one-week cards for a permanent guarantee.

The comment draft is private to the submitting moderator and server, expires after ten minutes, and is lost on restart. If card creation succeeds but the comment fails, the bot explicitly tells you to check the date and add the comment manually. This sets a Trello due date; it does not introduce automatic card archiving.

During one-week due-date verification, the bot shows "Changing due date..." with the animated Loading emoji, then replaces it with the refreshed info embed or an error.

Run the focused tests with `node --test tests/info-blacklist.test.js`.

## Moderator summary

`/summary month:Last month` regenerates the previous calendar month's summary from saved moderation logs and month-specific Roblox-ban overrides. Omitting `month` (or selecting Current month) summarizes the current month. Months follow America/New_York time, including year transitions. `last_month:Yes` shows counts for the month before the selected month; `half` only changes the title. Restart or run `/synccommands` to update the `/stats` options.

Optional `server_stats` uses Discord moderation logs within the selected calendar month, excluding Trello Roblox bans. Rolling 7-day/30-day/all-time Discord-stat overrides are not included because they cannot be assigned to a calendar month; `/modstats` retains its existing behavior. Trainees and moderator membership are based on current configuration and server roles, not archived role membership. No summary snapshot is automatically archived, and selecting a month does not reset or modify saved logs.

## Pumpkin mask

Alternatively, send `?pumpkinmask` with an image attached to the same message. It processes the first attachment, using the same loading message, mask fitting, limits, and public command permissions as the slash command.

Use `?pumpkinmask @user` or `?pumpkinmask USER_ID` to mask a current server member's server avatar (falling back to their normal avatar if no server avatar is set). A provided user ID/mention takes priority over an attached image. Invalid targets receive an error; avatar downloads have the same size, timeout, and pixel limits as uploads.

`/pumpkinmask image:<attachment>` shows "Generating..." with the application's animated Halloween emoji while processing, then replaces it with a public, downloadable PNG. The output keeps the uploaded image's dimensions and aspect ratio (after correcting camera orientation). It automatically selects the proportionally closest mask: `assets/pumpkin-mask.png` for wide images, or `assets/pumpkin-mask-square.png` for square and portrait images. The selected mask is scaled proportionally to fit inside that canvas, centered on top, with solid black filling any space outside it. Transparent input pixels are also black-backed. The image is not stretched or cropped, and the command does not detect or reposition faces.

The command defaults to public access and respects the existing `/publicperms` settings and `/manage` access overrides. PNG, JPG, WebP, GIF, and AVIF are supported up to 10 MB and 25 megapixels; animated uploads use the first frame. Restart the bot to register the command, or use `/synccommands` if necessary. Include both mask assets when deploying.

Run the focused tests with `node --test tests/pumpkin-mask.test.js`.

## Run locally

1. Install the new dependency:

```bash
npm install
```

2. Start the dashboard server:

```bash
npm run dashboard
```

3. Open `http://localhost:3000` in your browser.

## What it includes

- `dashboard.js` — an Express server serving a static dashboard.
- `public/index.html` — the dashboard page.
- `public/style.css` — styling for the page.

## Deploying to your domain

Your domain needs to point to a server running this code.

- If you host on a VPS, set the domain's A record to the server IP.
- If you use a hosting provider, deploy the project there and map the domain.
- For HTTPS, use a reverse proxy like Nginx or a platform that handles certificates.

## Next steps

If you want, I can also add:

- Discord OAuth login for the dashboard
- live command control buttons
- a real bot status endpoint using your existing bot process
