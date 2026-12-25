import { STRAPI } from "../../api/presets.js";
import type { ApixaPlugin } from "../capabilities.js";

/** The `"strapi"` pagination preset. */
export const strapi: ApixaPlugin = {
  name: "strapi",
  capabilities: { presets: { strapi: STRAPI } },
};
