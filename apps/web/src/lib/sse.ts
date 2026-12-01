export interface SseMessage {
  event: string | null;
  data: string;
}

/**
 * Analyseur de flux SSE (Server-Sent Events) incrémental.
 * On lui donne des morceaux de texte ; il rend les messages complets.
 */
export class SseParser {
  private buffer = "";

  push(chunk: string): SseMessage[] {
    this.buffer += chunk;
    const messages: SseMessage[] = [];
    // Les messages sont séparés par une ligne vide (\n\n, \r\n\r\n ou \r\r).
    for (;;) {
      const match = /\r\n\r\n|\n\n|\r\r/.exec(this.buffer);
      if (match === null) {
        break;
      }
      const block = this.buffer.slice(0, match.index);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      const message = parseBlock(block);
      if (message !== null) {
        messages.push(message);
      }
    }
    return messages;
  }

  /** À appeler à la fin du flux : rend un éventuel dernier message sans ligne vide. */
  flush(): SseMessage[] {
    const rest = this.buffer;
    this.buffer = "";
    const message = parseBlock(rest);
    return message === null ? [] : [message];
  }
}

function parseBlock(block: string): SseMessage | null {
  let event: string | null = null;
  const dataLines: string[] = [];
  for (const line of block.split(/\r\n|\n|\r/)) {
    if (line === "" || line.startsWith(":")) {
      continue;
    }
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }
    if (field === "event") {
      event = value;
    } else if (field === "data") {
      dataLines.push(value);
    }
  }
  if (dataLines.length === 0) {
    return null;
  }
  return { event, data: dataLines.join("\n") };
}
