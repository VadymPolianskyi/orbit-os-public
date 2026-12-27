// One-time-ish upload addresses for clients that can't hand a file to a tool (an agent with a
// shell, a script): finance_project_upload_link gives POST /upload/<ticket>, good for 15 minutes
// and 10 files, tied to the person and to where the files go. Kept in memory as hashes only: a
// restart just ends them.
const crypto = require('crypto');

const MINUTES = 15;
const MAX_FILES = 10;
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

function createTickets({ now = () => Date.now() } = {}) {
  const tickets = new Map();
  return {
    create(info) {
      for (const [k, t] of tickets) if (t.expiresAt <= now()) tickets.delete(k);
      const token = crypto.randomBytes(24).toString('base64url');
      tickets.set(hash(token), { ...info, left: MAX_FILES, expiresAt: now() + MINUTES * 60_000 });
      return token;
    },
    valid(token) {
      const t = tickets.get(hash(token));
      return t && t.expiresAt > now() && t.left > 0 ? t : null;
    },
    /** Takes one of the ticket's files; null when it is over. */
    use(token) {
      const t = this.valid(token);
      if (t) t.left--;
      return t;
    },
  };
}

module.exports = { createTickets, MINUTES, MAX_FILES };
