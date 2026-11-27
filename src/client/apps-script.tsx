import { createRoot } from "react-dom/client";
import type { GmailRequest } from "../shared/gmail";
import { Inbox } from "./client";
import { createGmailBackend } from "./gmail-client";

type Runner = {
  withSuccessHandler(callback: (value: unknown[]) => void): Runner;
  withFailureHandler(callback: (error: Error) => void): Runner;
  requestGmail(requests: GmailRequest[]): void;
};

declare const google: { script: { run: Runner } };
declare const PAGE_DATA: { appUrl: string };

const mail = createGmailBackend(
  () => (requests) =>
    new Promise((resolve, reject) => {
      google.script.run
        .withSuccessHandler(resolve)
        .withFailureHandler(reject)
        .requestGmail(requests);
    }),
);

createRoot(document.getElementById("app")!).render(
  <Inbox
    mail={mail}
    reload={() => {
      window.top!.location.href = PAGE_DATA.appUrl;
    }}
  />,
);
