// The fixed words (../words.json), read once. Read with fs, so it works on every Node from 18 on.
import { readFileSync } from "node:fs";

export const WORDS = JSON.parse(readFileSync(new URL("../words.json", import.meta.url), "utf8"));
