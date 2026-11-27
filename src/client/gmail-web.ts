import { gmailUrl } from "../shared/gmail";
import {
  checkGmailStatus,
  GmailHttpError,
  makeGmailBatch,
  parseGmailBatch,
} from "../shared/gmail-batch";
import { currentAccess, disconnect } from "./gmail-auth";
import { createGmailBackend } from "./gmail-client";

export const gmail = createGmailBackend(() => {
  const access = currentAccess();
  if (!access) {
    disconnect();
    throw new Error("Reconnect Gmail to continue.");
  }
  const { token } = access;

  return async (requests, signal) => {
    function checkConnection() {
      if (currentAccess() !== access)
        throw new Error("The Gmail connection changed.");
    }

    async function send(url: string, contentType?: string, payload?: string) {
      checkConnection();
      const response = await fetch(url, {
        method: payload === undefined ? "GET" : "POST",
        headers: {
          Authorization: "Bearer " + token,
          ...(contentType ? { "Content-Type": contentType } : {}),
        },
        body: payload,
        cache: "no-store",
        redirect: "error",
        signal,
      });
      checkConnection();
      checkGmailStatus(response.status);
      return response;
    }

    try {
      const batch = makeGmailBatch(requests);
      if (batch) {
        const response = await send(
          batch.url,
          batch.contentType,
          batch.payload,
        );
        const text = await response.text();
        checkConnection();
        return parseGmailBatch(
          response.headers.get("Content-Type") ?? "",
          text,
          requests.length,
        );
      }

      const results: unknown[] = [];
      for (const { path, body } of requests) {
        const response = await send(
          gmailUrl + path,
          body ? "application/json" : undefined,
          body ? JSON.stringify(body) : undefined,
        );
        results.push(await response.json());
      }
      checkConnection();
      return results;
    } catch (error) {
      if (error instanceof GmailHttpError && error.status === 401) {
        disconnect();
        throw new Error(
          "Google authorization expired. Reconnect Gmail to continue.",
        );
      }
      throw error;
    }
  };
});
