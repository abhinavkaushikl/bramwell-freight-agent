import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/workspace.css";
import "./styles/monitor.css";
import "./styles/mail.css";

// Apply the saved theme before first paint to avoid a flash.
try {
  const saved = localStorage.getItem("bf.theme");
  document.documentElement.dataset.theme = saved ? JSON.parse(saved) : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
} catch { document.documentElement.dataset.theme = "dark"; }

createRoot(document.getElementById("root")!).render(<App />);
