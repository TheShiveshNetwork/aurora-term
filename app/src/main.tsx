import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { Notifications } from "./components/ui/Notifications";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { initCloud } from "./lib/cloud";
import "./styles/globals.css";
import "./styles/editor.css";
import "@xterm/xterm/css/xterm.css";

// Listen for the `aurora://auth/callback` deep link the web companion uses to
// hand off a Supabase session after GitHub sign-in.
initCloud();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <Notifications />
  </React.StrictMode>,
);

