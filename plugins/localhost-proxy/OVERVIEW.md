# Localhost proxy

Adds a compact **Services** dropdown to each workspace header. It automatically lists running Paseo scripts that have an allocated HTTP port. Selecting a service row performs the configured default action; two icons on the right offer the other actions. No route configuration, hosts-file edits, or script changes are required.

URLs look like `http://frontend--<hash>.localhost:6768`. The plugin generates hostnames from the script name and workspace ID on both Paseo 0.18 and 0.19+, independently of Paseo's own service URLs. They use a single subdomain label and a fixed port, so an OAuth provider can allow `http://*.localhost:6768/<callback-path>`. Use the same callback path in your application's OAuth configuration. Hostnames stay the same when a script restarts, its allocated port changes, or Paseo upgrades. Separate workspaces have separate hostnames. Updating from an older plugin changes the previous Paseo-generated hostnames; restart scripts to refresh their URL environment variables.

## Install

Requires Paseo 0.18.2+ on the daemon and app, with `paseo` available on the daemon's PATH (or `PASEO_CLI` pointing to it).

```sh
paseo plugin install github:covered-health/paseo-plugins:plugins/localhost-proxy
```

For development, install this directory with its absolute path instead.

In **Settings → Plugins → Localhost proxy → Service URLs**, set **Default action** to **Open in browser** (default), **Open in Paseo**, or **Copy URL**. Existing Browser/Paseo preferences migrate to the matching default action. Set **Proxy port** and click **Save port** to use another fixed port (1–65535); the default is 6768. Changes apply immediately and close connections on the old port. Update the OAuth provider’s redirect URLs to use the chosen port. Browser uses Paseo's external URL opener. Paseo opens a browser tab in the current workspace. On other clients, choosing Open in Paseo shows an explanatory message; choose Open in browser or Copy URL there. The default action is a host preference shared across clients. On narrow screens the Services button appears in the workspace overflow menu.

## Script environment

New Paseo script/service terminals, worktree terminals, and setup/teardown commands receive:

- `PROXY_URL`: the current service’s proxy URL (services only).
- `PROXY_SERVICE_<NAME>_URL`: each configured service’s proxy URL, including services that have not started. Names follow Paseo’s convention: uppercase with punctuation replaced by underscores; `api-server` becomes `API_SERVER`.

These values use the same hostname and configured proxy port as the Services menu. The **Environment variable prefix** setting selects **PROXY** (default, preserving all Paseo variables) or **PASEO** (replacing `PASEO_URL` and `PASEO_SERVICE_<NAME>_URL` with proxy URLs). Port variables and unrelated environment values remain untouched in both modes. Point your frontend’s public origin/OAuth configuration at `PROXY_URL` when you want this proxy. Duplicate normalized names fail launch instead of silently choosing a peer.

Restart scripts after enabling the plugin or changing its port or environment prefix so they receive current URLs. Already-running processes, reused/adopted terminals, and commands launched outside these Paseo hooks cannot have their environment updated retroactively. Stopped peer URLs are predictable but return 404 until that service starts.

## Behavior and limits

- The listener binds only to `127.0.0.1` on the saved port. Port conflicts are reported when loading script URLs; the plugin never silently changes the port. If a new port is occupied, the previous listener stays available and the menu reports the conflict; choose a free port to recover.
- HTTP requests and WebSocket upgrades use a dedicated listener, independent of the daemon's WebSocket server. Request Host and Origin, paths, cookies, bodies, and upgrade bytes are preserved. HMR can use this proxy.
- The supported CLI reads current script status from the daemon's home. A one-second cache coalesces lookups; the open menu refreshes every three seconds. A stopped script returns 404; a failed lookup or unavailable upstream returns 502. Ports refresh on subsequent requests. No background polling runs with the menu closed. After reload, an unknown hostname triggers discovery across active workspaces, including background workspaces; subsequent requests refresh only that workspace.
- Scripts must be Paseo-managed services/scripts with an allocated port. The plugin does not discover arbitrary shell processes. Their HTTP servers must listen on IPv4 or IPv6 loopback. Dev servers that restrict Host headers need to permit the generated `.localhost` names. Apps should derive their public URL from the incoming request or use the copied URL; the plugin only replaces Paseo URL variables when the PASEO prefix is selected and does not rewrite absolute redirects, HTML, or cookie domains.
- `.localhost` refers to the machine running the browser. For a remote daemon, forward the configured proxy port to your desktop; mobile and other machines cannot reach the daemon through their own localhost.
- OAuth login against your provider and framework-specific HMR behavior still need verification in your app.

## Development

Node.js 22.18+:

```sh
npm ci
npm run typecheck
npm test
```

Tests exercise dropdown row/alternate actions, action errors, settings migration, HTTP, OAuth headers/cookies, changed/stopped ports, WebSocket upgrades and byte forwarding, shutdown, hostname generation on Paseo 0.18 and 0.19+, port settings and conflict recovery, and CLI discovery/cache/validation. There are no runtime npm dependencies.
