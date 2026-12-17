// Strings and names that a YAML 1.1 loader reads differently from YAML 1.2 (`yes`, `no`, `on`, `014`, a date, `1e3`,
// `null`). The exported YAML must give the same data under PyYAML (1.1), ruamel.yaml and the JSON twin (G-4).
import { defineApi } from "apixa";
import { z } from "zod";

const Flag = z.object({
  id: z.string().max(40),
  yes: z.string().max(10),
  no: z.string().max(10),
  on: z.string().max(10),
  off: z.string().max(10),
  "014": z.string().max(10),
  level: z.enum([
    "yes",
    "no",
    "on",
    "off",
    "014",
    "2020-01-01",
    "1e3",
    "null",
    "~",
    "0x1F",
    "Y",
    "n",
  ]),
});

export default defineApi({
  baseURL: "https://api.example.com/v1",
  resources: {
    flags: {
      path: "/flags",
      schema: { response: Flag, error: { 404: z.object({ no: z.string().max(40) }) } },
      operations: { getAll: true, getById: true },
    },
  },
});
