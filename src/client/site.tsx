import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Inbox, InboxFrame } from "./client";
import {
  connect,
  currentAccess,
  disconnect,
  loadGoogleSignIn,
} from "./gmail-auth";
import { gmail } from "./gmail-web";

declare const GOOGLE_OAUTH_CLIENT_ID: string;
const configuredId = GOOGLE_OAUTH_CLIENT_ID;

function reload() {
  window.location.reload();
}

function Site() {
  const [clientId, setClientId] = useState(
    () => configuredId || currentAccess()?.clientId || "",
  );
  const [connected, setConnected] = useState(() => {
    const access = currentAccess();
    return !!access && (!configuredId || access.clientId === configuredId);
  });
  const [ready, setReady] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (connected) return;
    void loadGoogleSignIn().then(
      () => setReady(true),
      (reason: Error) => setError(reason.message),
    );
  }, [connected]);

  useEffect(() => {
    const onDisconnect = () => setConnected(false);
    window.addEventListener("inbox-triage:disconnected", onDisconnect);
    return () =>
      window.removeEventListener("inbox-triage:disconnected", onDisconnect);
  }, []);

  if (connected) {
    return (
      <Inbox
        mail={gmail}
        reload={reload}
        senderFooter={
          <button className="toggle-btn" onClick={disconnect}>
            Disconnect
          </button>
        }
      />
    );
  }

  return (
    <InboxFrame reload={reload}>
      <main id="main" className="gmail-connection">
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!ready || connecting) return;
            setConnecting(true);
            setError("");
            try {
              await connect(clientId.trim());
              setConnected(true);
            } catch (reason) {
              setError(
                reason instanceof Error ? reason.message : String(reason),
              );
            } finally {
              setConnecting(false);
            }
          }}
        >
          {configuredId ? null : (
            <>
              <label>
                Google OAuth client ID
                <br />
                <input
                  required
                  value={clientId}
                  autoCapitalize="off"
                  spellCheck={false}
                  onChange={(event) => setClientId(event.target.value)}
                />
              </label>
              <details>
                <summary>Set up a Google client ID</summary>
                <ol>
                  <li>
                    <a
                      href="https://console.cloud.google.com/apis/library/gmail.googleapis.com"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Enable the Gmail API
                    </a>{" "}
                    in your Google Cloud project.
                  </li>
                  <li>
                    <a
                      href="https://console.cloud.google.com/auth/overview"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Set up Google Auth
                    </a>{" "}
                    and add your account as a test user if the app is in
                    testing.
                  </li>
                  <li>
                    <a
                      href="https://console.cloud.google.com/auth/clients"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Create a Web application client
                    </a>
                    , add <code>{window.location.origin}</code> under Authorized
                    JavaScript origins, and paste the client ID here.
                  </li>
                </ol>
              </details>
            </>
          )}
          <button className="toggle-btn" disabled={!ready || connecting}>
            {connecting ? "Waiting for Google…" : "Connect Gmail"}
          </button>
        </form>
        {error ? <p role="alert">{error}</p> : null}
      </main>
    </InboxFrame>
  );
}

createRoot(document.getElementById("app")!).render(<Site />);
