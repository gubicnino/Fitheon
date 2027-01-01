import { randomUUID } from 'node:crypto';
import { loginWithEmail, playerWithEmail, stack } from './helpers';

const TIMEOUT_MS = 60_000;
const RETRY_MS = 1_000;

/**
 * Waits until Auth sends our email templates. It loads them through the gateway when it starts; if
 * the gateway is not up yet it sends its default emails, which have a link and no code, and tries
 * again only after 10 s. Tests started right after the stack would fail on those.
 */
export default async function waitForEmailTemplates(): Promise<void> {
  stack();   // a stack that is not running fails here at once
  const deadline = Date.now() + TIMEOUT_MS;
  for (;;) {
    const email = `setup-${randomUUID()}@example.com`;
    try {
      await playerWithEmail(email);   // the email_change template
      await loginWithEmail(email);    // the magic_link template
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise(resolve => setTimeout(resolve, RETRY_MS));
    }
  }
}
