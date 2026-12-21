import { simulate } from "./simulation.ts";
self.onmessage = ({ data }: MessageEvent<Parameters<typeof simulate>>) =>
  self.postMessage(simulate(...data));
