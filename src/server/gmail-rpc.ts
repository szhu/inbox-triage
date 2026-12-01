import type { GmailRequest } from "../shared/gmail";
import { sendGmailRequests } from "./gmail-http";

const segment = "(?:[a-z0-9_.~!()*'-]|%[0-9a-f]{2})+";
const readPath = new RegExp(
  "^(?:/threads\\?maxResults=50(?:&labelIds=INBOX)?(?:&pageToken=" +
    segment +
    ")?(?:&q=" +
    segment +
    ")?|/profile\\?fields=emailAddress|/threads/" +
    segment +
    "\\?format=full|/messages/" +
    segment +
    "/attachments/" +
    segment +
    ")$",
  "i",
);
const writePath = new RegExp("^/threads/" + segment + "/modify$", "i");

function allowedRequest(value: unknown): value is GmailRequest {
  if (typeof value !== "object" || !value) return false;
  const { path, body } = value as Partial<GmailRequest>;
  if (typeof path !== "string" || /[\r\n]/.test(path)) return false;
  const decodedPath = decodeURIComponent(path.split("?")[0]);
  if (/[\\/]\.{1,2}(?=[\\/]|$)/.test(decodedPath)) return false;
  if (body === undefined) return readPath.test(path);
  if (!writePath.test(path) || typeof body !== "object" || !body) return false;

  const entries = Object.entries(body);
  if (entries.length !== 1) return false;
  const [operation, labels] = entries[0];
  return (
    (operation === "addLabelIds" || operation === "removeLabelIds") &&
    Array.isArray(labels) &&
    labels.length === 1 &&
    ["INBOX", "STARRED", "UNREAD"].includes(labels[0])
  );
}

export function requestGmail(requests: unknown): unknown[] {
  if (!Array.isArray(requests) || !requests.every(allowedRequest))
    throw new Error("Invalid Gmail request.");
  return sendGmailRequests(requests, ScriptApp.getOAuthToken());
}
