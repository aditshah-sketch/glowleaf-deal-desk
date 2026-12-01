// GitHub Actions worker: drains leftover queue items and runs timers.
// Logs IDs, counts and states only (Action logs of a public repo are public).
import { tick } from "../lib/engine";
import { drain } from "../lib/queue";
import { pollInbox } from "../lib/inbound";

async function main() {
  if (!process.env.DATABASE_URL) {
    console.log("engine: DATABASE_URL not set, nothing to do");
    return;
  }
  const t0 = Date.now();
  const inbox = await pollInbox();
  const d = await drain(50);
  const t = await tick({ useAi: true });
  console.log(
    `engine: inbox_processed=${inbox.processed} drained=${d.processed} failed=${d.failed} reminders=${t.reminders} no_response=${t.no_response} deadline_closed=${t.deadline_closed} summaries=${t.summaries} retried=${t.retried} ms=${Date.now() - t0}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(`engine: failed ${(e as Error)?.name}`);
    process.exit(1);
  });
