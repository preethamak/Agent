import { markdown, parseSelection } from "../apps/web/app/onboarding.ts";

const [path, target, ...extra] = process.argv.slice(2);
const selected = parseSelection(path, target);
if (extra.length || (path !== undefined && !selected)) {
  console.error(
    "Usage: npm run --silent onboarding -- [website [node|python|java] | runtime [codex|claude|opencode|opencode-v2|openclaw] | trial]",
  );
  process.exitCode = 2;
} else {
  process.stdout.write(markdown(selected?.path, selected?.target));
}
