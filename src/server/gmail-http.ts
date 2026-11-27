import { gmailUrl, type GmailRequest } from "../shared/gmail";

function readResponse(
  response: GoogleAppsScript.URL_Fetch.HTTPResponse,
): unknown {
  const status = response.getResponseCode();
  if (status < 200 || status >= 300)
    throw new Error("Gmail returned HTTP " + status + ".");
  return JSON.parse(response.getContentText());
}

export function sendGmailRequests(
  requests: GmailRequest[],
  token: string,
): unknown[] {
  const options = {
    headers: { Authorization: "Bearer " + token },
    followRedirects: false,
    muteHttpExceptions: true,
  };

  if (requests.length <= 1 || requests.some(({ body }) => body)) {
    return requests.map(({ path, body }) =>
      readResponse(
        UrlFetchApp.fetch(gmailUrl + path, {
          ...options,
          ...(body
            ? {
                method: "post" as const,
                contentType: "application/json",
                payload: JSON.stringify(body),
              }
            : { method: "get" as const }),
        }),
      ),
    );
  }

  return UrlFetchApp.fetchAll(
    requests.map(({ path }) => ({ url: gmailUrl + path, ...options })),
  ).map(readResponse);
}
