import { env } from "../../../../infra/env.js";
import * as realClient from "./client.js";
import * as fakeClient from "./fake.js";

export function getGelatoClient() {
  if (env.NODE_ENV !== "production") {
    return fakeClient;
  }
  return realClient;
}



