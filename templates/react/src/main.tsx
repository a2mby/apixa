import { ApixaProvider, QueryClient } from "apixa/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

const client = new QueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ApixaProvider client={client}>
      <App />
    </ApixaProvider>
  </StrictMode>,
);
