// `apixa/contract`: checks of a client against its real backend. Only `verifyContract` is public; the loader, reader,
// generator and exporter of the private contract package are reached through the `apixa` command.
export { verifyContract } from "@apixa/contract/verify";
export type {
  LookupCheck,
  LookupOperation,
  VerifyContractOptions,
  VerifyContractResult,
  VerifyResourceOptions,
} from "@apixa/contract/verify";
