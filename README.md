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

## Tests

Run `bun test` to check the email sanitizer.
