import { discover } from "../../discovery";
import { ArrowRight } from "lucide-react";
import { Playground } from "./playground";
import "./playground.css";

export const metadata = {
  title: "Sign-in playground",
  ...discover(
    "/playground",
    "Sign-in playground \u00b7 Agent",
    "Try the Continue with Agent sign-in flow. Review the website and requested access, then approve or decline a sample sign-in.",
  ),
};

export default function PlaygroundPage() {
  return (
    <div className="bound lab">
      <h1>Sign-in playground</h1>
      <p>
        Try Atlas on two sites. This simulation runs in your tab and creates no
        accounts.
      </p>
      <Playground />
      <a className="read" href="/docs#examples">
        Run a real sign-in locally <ArrowRight size={17} />
      </a>
    </div>
  );
}
