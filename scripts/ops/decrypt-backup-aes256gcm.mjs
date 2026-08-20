#!/usr/bin/env node

import { createDecipheriv } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [inputPath, outputPath, keyPath] = process.argv.slice(2);

if (!inputPath || !outputPath || !keyPath) {
  console.error("Usage: decrypt-backup-aes256gcm.mjs <input> <output> <key-file>");
  process.exit(2);
}

const payload = readFileSync(inputPath);
const magic = payload.subarray(0, 5).toString("ascii");
if (magic !== "SLBK1") throw new Error("Unsupported or corrupt backup envelope.");

const nonce = payload.subarray(5, 17);
const tag = payload.subarray(17, 33);
const ciphertext = payload.subarray(33);
const key = Buffer.from(readFileSync(keyPath, "utf8").trim(), "base64");
if (key.length !== 32) throw new Error("The backup key must decode to 32 bytes.");

const decipher = createDecipheriv("aes-256-gcm", key, nonce);
decipher.setAuthTag(tag);
const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
writeFileSync(outputPath, plaintext);
console.log(JSON.stringify({ algorithm: "AES-256-GCM", outputBytes: plaintext.length }));
