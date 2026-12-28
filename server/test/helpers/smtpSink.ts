import { SMTPServer } from 'smtp-server';
import { simpleParser, ParsedMail } from 'mailparser';
import type { AddressInfo } from 'net';

export interface CapturedMail {
  envelopeTo: string[];
  parsed: ParsedMail;
  raw: string;
}

/** A local SMTP server that accepts every message and keeps it in memory. */
export async function startSmtpSink() {
  const messages: CapturedMail[] = [];
  const server = new SMTPServer({
    authOptional: true,
    allowInsecureAuth: true,
    disabledCommands: ['STARTTLS'],
    logger: false,
    closeTimeout: 200, // pooled Nodemailer connections stay open; don't wait 30 s for them on close
    onAuth(_auth, _session, cb) { cb(null, { user: 'test' }); },
    onData(stream, session, cb) {
      const chunks: Buffer[] = [];
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('end', async () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = await simpleParser(raw);
        messages.push({ envelopeTo: session.envelope.rcptTo.map((r) => r.address), parsed, raw });
        cb();
      });
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.server.address() as AddressInfo).port;
  return {
    port,
    messages,
    clear: () => { messages.length = 0; },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** The raw value of a header line, unparsed (mailparser turns some headers into objects). */
export function rawHeader(mail: ParsedMail, name: string): string | undefined {
  const line = mail.headerLines.find((h) => h.key === name.toLowerCase());
  return line?.line.slice(line.line.indexOf(':') + 1).replace(/\r?\n\s+/g, ' ').trim();
}
