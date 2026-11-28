# Set up the Slack bot (optional)

About 10 minutes. Works with offline mode too. You need a Slack workspace where you can install apps (a free workspace you create is fine).

**Already running GTM Orbit's or Account Focus's bot?** Install Buying Group Intelligence as its own app. It has its own name, `/bgi` command and tokens, so it doesn't clash with `/orbit` or `/focus`. Don't reuse another app's tokens: two programs sharing one app-level token would each receive some of the other's commands.

## 1. Create the app from the manifest

[api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → **From a manifest** → pick your workspace → paste the contents of `app/slack-manifest.yml` → **Create**.

## 2. Install it

**Install App** (left menu) → **Install to Workspace** → **Allow**.

## 3. Open your .env

```bash
cd app && cp -n .env.example .env
```

## 4. Bot token

**OAuth & Permissions** → copy **Bot User OAuth Token** (starts with `xoxb-`) → paste after `SLACK_BOT_TOKEN=` in `app/.env`.

## 5. App-level token (for Socket Mode)

**Basic Information** → **App-Level Tokens** → **Generate Token and Scopes** → name it `socket`, add scope `connections:write` → **Generate** → copy (starts with `xapp-`) → paste after `SLACK_APP_TOKEN=`.

Paste tokens yourself and keep them out of chats and commits; `.env` is git-ignored. On a Mac you can paste straight from the clipboard without the token appearing on screen: `printf "SLACK_APP_TOKEN=%s\n" "$(pbpaste)" >> .env`.

## 6. Start and try it

```bash
npm run offline      # or npm start for live mode
```

The log says **Slack bot connected**. In Slack, open the bot's DM or invite it to a channel, then try:

| Command | What you get |
| --- | --- |
| `/bgi` | Today's picks and accepted accounts, with **Accept account** or **Open** |
| `/bgi keystone` | One account: why now, readiness, what is missing, and up to four people with **Select** and **Not now** |
| `/bgi help` | The commands |

**Not now** opens a form with five fixed reasons. **Send selected to Orbit** hands the selected people to GTM Orbit. Decisions made in Slack show up in the web cockpit and the audit trail, and the other way round.

## 7. Optional: limit who can decide

Set `BGI_SELLER_SLACK_IDS` to a comma-separated list of Slack member IDs (profile → ⋯ → **Copy member ID**). Others can view but not decide.
