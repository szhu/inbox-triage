import type { EncodedBody } from "../shared/gmail-data";
import type { ThreadRecord } from "../shared/mail";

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

export function decodeThread(record: ThreadRecord<EncodedBody>): ThreadRecord {
  return {
    ...record,
    messages: record.messages.map(({ body, ...message }) => {
      if (typeof body === "string")
        return { ...message, body: textAsHtml(body) };
      const text = decodeBody(body.data, body.charset);
      return { ...message, body: body.html ? text : textAsHtml(text) };
    }),
  };
}
