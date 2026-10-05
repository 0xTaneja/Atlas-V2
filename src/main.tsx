import React from "react";
import { createRoot } from "react-dom/client";
import Root from "./Root";
import "./trace.css";
import "./network.css";
import "./workspace.css";
import "./product.css";
import "./relationships.css";
import "./analytics.css";
import "./refinement.css";
import "./engagement.css";
import "./editorial.css";
import "./spaces.css";
import "./people.css";
import "./infinite-scroll.css";
import "./profile.css";
import "./map.css";
import "./controls.css";
import "./debates.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
