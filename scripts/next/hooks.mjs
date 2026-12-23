import { withAccountStore } from "./store.mjs";
import { deliver, manage } from "./outbox.mjs";

try {
  const [op, ...rest] = process.argv.slice(2);
  if (rest.length) throw Error();
  const result =
    op === "drain"
      ? await deliver(withAccountStore, process.env)
      : withAccountStore((db) => manage(db, op, process.env));
  console.log(JSON.stringify(result));
  if (op === "drain" && (result.postponed || result.failed))
    process.exitCode = 2;
} catch {
  console.error(
    "Use hooks.mjs enable, pause, status, drain or retry. Check the site registration, queue and HTTPS delivery configuration.",
  );
  process.exitCode = 1;
}
