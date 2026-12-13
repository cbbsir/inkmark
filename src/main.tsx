import React from "react";
import ReactDOM from "react-dom/client";

import "@milkdown/kit/prose/view/style/prosemirror.css";
import "@milkdown/kit/prose/tables/style/tables.css";
import "@milkdown/kit/prose/gapcursor/style/gapcursor.css";

import "./styles/themes/github.css";
import "./styles/themes/night.css";
import "./styles/themes/newsprint.css";
import "./styles/base.css";

import { App } from "./App";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
