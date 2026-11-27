import { createRoot } from "react-dom/client";
import type { MailBackend, MailThread, MailView } from "../shared/mail";
import { Inbox } from "./client";

type AppsScriptMail = Omit<MailBackend, "listThreads"> & {
  listThreads(view: MailView, start: number): Promise<MailThread[]>;
};

type Runner = {
  withSuccessHandler(callback: (value: unknown) => void): Runner;
  withFailureHandler(callback: (error: Error) => void): Runner;
} & { [Name in keyof AppsScriptMail]: (...args: unknown[]) => void };

declare const google: { script: { run: Runner } };
declare const PAGE_DATA: { appUrl: string };

function call<Name extends keyof AppsScriptMail>(
  method: Name,
  ...args: Parameters<AppsScriptMail[Name]>
): ReturnType<AppsScriptMail[Name]> {
  return new Promise<unknown>((resolve, reject) => {
    google.script.run
      .withSuccessHandler(resolve)
      .withFailureHandler(reject)
      [method](...args);
  }) as ReturnType<AppsScriptMail[Name]>;
}

// Keep the AbortSignal in the browser. Apps Script calls run to completion,
// and the inbox discards thread-list responses from aborted requests.
const mail: MailBackend = {
  async listThreads(view, cursor) {
    const start = cursor === null ? 0 : Number(cursor);
    const threads = await call("listThreads", view, start);
    return {
      threads,
      nextPage: threads.length < 50 ? null : String(start + threads.length),
    };
  },
  getThreadMessages: (id) => call("getThreadMessages", id),
  setThreadArchived: (id, archived) => call("setThreadArchived", id, archived),
  setThreadStarred: (id, starred) => call("setThreadStarred", id, starred),
  archiveThreads: (ids) => call("archiveThreads", ids),
  markThreadRead: (id, read) => call("markThreadRead", id, read),
};

createRoot(document.getElementById("app")!).render(
  <Inbox
    mail={mail}
    reload={() => {
      window.top!.location.href = PAGE_DATA.appUrl;
    }}
  />,
);
