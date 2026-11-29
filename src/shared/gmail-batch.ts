import { gmailOrigin, gmailUserPath, type GmailRequest } from "./gmail";

const batchUrl = gmailOrigin + "/batch/gmail/v1";
const requestBoundary = "inbox_triage_gmail_batch";

export class GmailHttpError extends Error {
  constructor(readonly status: number) {
    super("Gmail returned HTTP " + status + ".");
  }
}

export function checkGmailStatus(status: number) {
  if (status < 200 || status >= 300) throw new GmailHttpError(status);
}

export function makeGmailBatch(requests: GmailRequest[]) {
  if (requests.length <= 1 || requests.some(({ body }) => body)) return null;
  if (requests.length > 50)
    throw new Error("Gmail batches support up to 50 reads.");
  const parts = requests.map(({ path }) =>
    [
      "--" + requestBoundary,
      "Content-Type: application/http",
      "",
      "GET " + gmailUserPath + path + " HTTP/1.1",
      "",
      "",
    ].join("\r\n"),
  );
  return {
    url: batchUrl,
    contentType: "multipart/mixed; boundary=" + requestBoundary,
    payload: parts.join("") + "--" + requestBoundary + "--\r\n",
  };
}

export function parseGmailBatch(
  contentType: string,
  text: string,
  count: number,
): unknown[] {
  const match =
    /^multipart\/mixed\b.*?;\s*boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(
      contentType,
    );
  const boundary = match?.[1] ?? match?.[2];
  if (!boundary) throw new Error("Gmail returned an invalid batch response.");

  const marker = "--" + boundary.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  const parts = text.split(
    new RegExp("^" + marker + "(?:--)?[\\t ]*\\r?$", "m"),
  );
  if (
    parts.length !== count + 2 ||
    !new RegExp("^" + marker + "--[\\t ]*\\r?$", "m").test(text)
  )
    throw new Error("Gmail returned an incomplete batch response.");

  // Gmail returns the parts in request order. Each part wraps an HTTP response.
  return parts.slice(1, -1).map((part) => {
    const headers =
      /^[\s\S]*?\r?\n\r?\nHTTP\/\d+(?:\.\d+)? (\d{3})[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n/.exec(
        part,
      );
    if (!headers) throw new Error("Gmail returned an invalid batch part.");
    checkGmailStatus(Number(headers[1]));
    return JSON.parse(part.slice(headers[0].length));
  });
}
