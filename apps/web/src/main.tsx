import { Studio } from "./ui/Studio";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(new URLSearchParams(location.search).has("studio") ? <Studio /> : <App />);
