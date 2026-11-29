import { gmailUrl, type GmailRequest } from "../shared/gmail";
import {
  checkGmailStatus,
  makeGmailBatch,
  parseGmailBatch,
} from "../shared/gmail-batch";

export function sendGmailRequests(
  requests: GmailRequest[],
  token: string,
): unknown[] {
  const options = {
    headers: { Authorization: "Bearer " + token },
    followRedirects: false,
    muteHttpExceptions: true,
  };

  function send({ path, body }: GmailRequest) {
    const response = UrlFetchApp.fetch(gmailUrl + path, {
      ...options,
      ...(body
        ? {
            method: "post" as const,
            contentType: "application/json",
            payload: JSON.stringify(body),
          }
        : { method: "get" as const }),
    });
    checkGmailStatus(response.getResponseCode());
    return JSON.parse(response.getContentText());
  }

  const batch = makeGmailBatch(requests);
  if (!batch) return requests.map(send);
  const response = UrlFetchApp.fetch(batch.url, {
    ...options,
    method: "post",
    contentType: batch.contentType,
    payload: batch.payload,
  });
  checkGmailStatus(response.getResponseCode());
  const contentType = Object.entries(response.getHeaders()).find(
    ([name]) => name.toLowerCase() === "content-type",
  )?.[1];
  return parseGmailBatch(
    String(contentType ?? ""),
    response.getContentText(),
    requests.length,
  );
}
