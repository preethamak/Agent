# Continue with Agent for React

Install the local archive into a React 19 project. Import the stylesheet once in your application entry point.

```tsx
import { ContinueWithAgent } from "@agent/react";
import "@agent/react/button.css";

export function AgentLogin() {
  return <ContinueWithAgent theme="light" />;
}
```

The component renders a regular link to `/auth/agent/start`. Mount that route and the registered callback on your site's server using the Node, Python or Java package. Keep the personal login available. The default theme is dark. Use `className` for layout. No client provider, session token or secret is needed.
