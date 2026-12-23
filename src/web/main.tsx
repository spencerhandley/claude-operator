import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod/v4";
import { App } from "./App";
import "./styles.css";

// Zod compiles validators with eval by default, which the hosted site's content security policy blocks.
z.config({ jitless: true });

const root = document.getElementById("root");
if (!root) throw new Error("No #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
