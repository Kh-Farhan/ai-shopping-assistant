import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");

export const RAW_DIR = join(root, "data", "raw");
export const PROCESSED_DIR = join(root, "data", "processed");
export const MIGRATIONS_DIR = join(root, "db", "migrations");
export const SPLIT_FILE = join(root, "evals", "splits", "living_room.json");
