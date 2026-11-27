# Inbox Triage

## Apps Script

Builds write to `dist/` by default. Use `--out-dir PATH` to keep multiple builds side by side.

```sh
bun run build --target apps-script
```

To upload to Apps Script, copy `.clasp.example.json` to `.clasp.json` and enter the Apps Script project's ID. Enable the Gmail API for that project. If Apps Script manages the default Google Cloud project, add **Gmail API** under **Services** in the script editor to enable it. For a standard Google Cloud project, enable the API in Google Cloud Console.

```sh
bun run push --target apps-script
```

To publish a new version, open **Deploy → Manage deployments**, edit the web app deployment, select **New version**, and click **Deploy**. The deployment runs as the signed-in user. Authorize the Gmail and external-request scopes when prompted.

## Local demo

```sh
bun run build --target demo --out-dir .build/demo
```

Open `.build/demo/index.html` to try the inbox with fictional mail. Reload the page to reset its state.

## Tests

Run `bun test` to check the email sanitizer.

## Web deployment

```sh
bun run build --target web
```

The web build emits static files. The browser signs in with Google and calls Gmail directly.

Vercel takes the build command and output directory from `vercel.json`. For ChatGPT Sites, build the `web` target and set `static.directory` to `dist` in the Site's hosting manifest.

Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com), set up [Google Auth](https://console.cloud.google.com/auth/overview), and create a [Web application OAuth client](https://console.cloud.google.com/auth/clients). Add the deployed site's origin under **Authorized JavaScript origins**. If the consent screen is in testing, add your account as a test user.

Set `GOOGLE_OAUTH_CLIENT_ID` in the build environment, or enter the public client ID on the **Connect Gmail** screen. The browser reuses an unexpired access token when you reload the same tab.
