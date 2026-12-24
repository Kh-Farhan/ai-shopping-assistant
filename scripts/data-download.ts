// Downloads WANDS at a pinned commit into data/raw and verifies checksums.
// Safe to re-run: files that already match are skipped.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RAW_DIR } from "./lib/paths.ts";

const COMMIT = "3b74dcf4ba29ab8ff3e6a50b5b09fc627cb882b5";
const FILES = [
  ["LICENSE", "e3ce14610132897db9f64e21d7871a7a60c0bc04364ec61e4faa99643c5072d6"],
  ["dataset/product.csv", "d993926254572e6eba96c8fd87cc549a17fb91ad3748308036eee4cf92b10ac6"],
  ["dataset/query.csv", "63b61660560fecc33ec490804c7e2b81402ee3e7c31a9cbb5e03736639f68e95"],
  ["dataset/label.csv", "c11fe81ad62f17f56f316b0ec9630ebe8fbe1393578cb0ca4f05c17253a180ef"],
] as const;

const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

async function download(path: string, checksum: string): Promise<void> {
  const name = path.split("/").at(-1)!;
  const target = join(RAW_DIR, name);
  const existing = await readFile(target).catch(() => null);
  if (existing && sha256(existing) === checksum) {
    console.log(`${name}: already downloaded`);
    return;
  }
  const url = `https://raw.githubusercontent.com/wayfair/WANDS/${COMMIT}/${path}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const data = new Uint8Array(await response.arrayBuffer());
  if (sha256(data) !== checksum) throw new Error(`${name}: checksum mismatch, file not saved`);
  // Write then rename, so an interrupted run never leaves a half-written file behind.
  await writeFile(`${target}.part`, data);
  await rename(`${target}.part`, target);
  console.log(`${name}: ${(data.length / 1e6).toFixed(1)} MB`);
}

await mkdir(RAW_DIR, { recursive: true });
await Promise.all(FILES.map(([path, checksum]) => download(path, checksum)));
