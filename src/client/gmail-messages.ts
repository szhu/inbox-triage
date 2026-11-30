import type { EncodedThreadPage } from "../shared/gmail";
import type { EncodedMailMessage } from "../shared/gmail-data";
import type { MailMessage, ThreadPage } from "../shared/mail";

function decodeBody(data: string, charset: string) {
  const binary = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

function textAsHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r?\n/g, "<br>");
}

export function decodeMessages(messages: EncodedMailMessage[]): MailMessage[] {
  return messages.map((message) => {
    const { body } = message;
    if (typeof body === "string") return { ...message, body: textAsHtml(body) };
    const text = decodeBody(body.data, body.charset);
    return { ...message, body: body.html ? text : textAsHtml(text) };
  });
}

export function decodeThreadPage(page: EncodedThreadPage): ThreadPage {
  return {
    nextPage: page.nextPage,
    accountEmail: page.accountEmail,
    threads: page.threads.map((thread) => ({
      ...thread,
      messages: decodeMessages(thread.messages),
    })),
  };
}
