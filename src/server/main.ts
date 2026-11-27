export { requestGmail } from "./gmail-rpc";

declare const __PAGE_HTML__: string;

export function doGet(e: GoogleAppsScript.Events.DoGet) {
  const isPwa = e.parameter.pwa === "1";
  const appUrl = ScriptApp.getService().getUrl() + (isPwa ? "?pwa=1" : "");
  const html = __PAGE_HTML__
    .replace("__BODY_CLASS__", isPwa ? "pwa" : "")
    .replace(
      "__BOOTSTRAP__",
      () =>
        "const PAGE_DATA = " +
        JSON.stringify({ appUrl }).replace(/</g, "\\u003c") +
        ";",
    );
  return HtmlService.createHtmlOutput(html)
    .setTitle("📨 Inbox Triage")
    .addMetaTag(
      "viewport",
      "width=device-width, initial-scale=1, viewport-fit=cover",
    )
    .addMetaTag("apple-mobile-web-app-capable", "yes");
}
