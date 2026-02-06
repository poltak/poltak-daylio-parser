import { readFile } from "node:fs/promises";
import { parseDaylioCsv } from "./parse.js";
import type { DaylioDataset, ParseOptions } from "./types.js";

export async function parseDaylioFile(path: string, options: ParseOptions = {}): Promise<DaylioDataset> {
  const file = await readFile(path);
  return parseDaylioCsv(file, options);
}
