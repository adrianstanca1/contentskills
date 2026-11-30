# Dashboard assistant (optional, read-only)

The master dashboard has an **Assistant** button. It answers questions about the
current video projects and never changes anything: it cannot render, approve,
publish, schedule, pay, or run shell commands. Storyboard and review text is
treated as untrusted data, and replies are inserted as text in the browser.

## Enable it

The assistant is **off** until both an API key and an explicit no-charge-plan
confirmation are present in the server environment:

| Variable | Meaning |
| --- | --- |
| `CONTENTSKILLS_AGENT_API_KEY` | Key for the OpenAI-compatible endpoint. `GOOGLE_API_KEY` is also accepted. Never put it in a config file or the browser. |
| `CONTENTSKILLS_AGENT_FREE_TIER_ONLY` | Set to `1` only while the account is on a no-charge/free tier. Without it, no request is sent. |
| `CONTENTSKILLS_AGENT_MODEL` | Optional model id (default `gemini-3.8-flash`). |
| `CONTENTSKILLS_AGENT_URL` | Optional HTTPS endpoint (default `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`). Plain HTTP is refused. |

For the systemd unit, add these as `Environment=` lines (or in a protected
environment file), then `sudo systemctl daemon-reload && sudo systemctl restart
contentskills-dashboard`. `GET /api/agent` reports `{provider, model, configured,
freeTierOnly, fallback}` without any secret; the button stays disabled and says
so until `configured` is true.

OpenAI-compatible model ids may contain `/` (for example `nous/welcome`), and
`provider` reports the endpoint hostname when it is not Google.

## Free-tier Nous token

`deploy/refresh-contentskills-agent-token` refreshes the free Nous guest token,
writes `~/.config/contentskills-dashboard.env` (`0600`) with the key, endpoint,
model and `CONTENTSKILLS_AGENT_FREE_TIER_ONLY=1`, and restarts the dashboard only
when the token changed or the service is down. `deploy/contentskills-agent-token.timer`
runs it every five minutes:

```sh
sudo install -m 644 deploy/contentskills-agent-token.service deploy/contentskills-agent-token.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now contentskills-agent-token.timer
```

The token itself is never written to this repository or to the dashboard config.
If a usable token cannot be obtained, the timer exits non-zero instead of writing
a stale credential, and the assistant fails closed.

## API and limits

- `GET /api/agent` — status, no secrets, no network call.
- `POST /api/agent` with `{message, project?, history?}` — returns
  `{reply, actions}`. `message` is limited to 2000 characters, history to 12
  turns, and at most two model turns may run at once.
- Same-origin and Host checks apply (the public nginx origin is
  `CONTENTSKILLS_PUBLIC_ORIGIN`). Each client gets **12 requests per minute**;
  further requests answer 429. Errors never echo the upstream response body.

The implementation is `dashboard/agent.mjs` (tool definitions and guardrails),
`dashboard/serve.mjs` (route and rate limit), and `dashboard/agent-ui.js` (panel).
