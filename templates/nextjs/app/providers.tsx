"use client";

import { ApixaProvider, QueryClient } from "apixa/react";
import { useState, type ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  // One client per browser session; never share a module-level client across server requests.
  const [client] = useState(() => new QueryClient({ staleTime: 60_000 }));
  return <ApixaProvider client={client}>{children}</ApixaProvider>;
}
