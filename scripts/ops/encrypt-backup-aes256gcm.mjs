#!/usr/bin/env node

import { createCipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const [inputPath, outputPath, keyPath] = process.argv.slice(2);

if (!inputPath || !outputPath || !keyPath) {
  console.error("Usage: encrypt-backup-aes256gcm.mjs <input> <output> <key-file>");
  process.exit(2);
}

const magic = Buffer.from("SLBK1", "ascii");
const key = existsSync(keyPath)
  ? Buffer.from(readFileSync(keyPath, "utf8").trim(), "base64")
  : randomBytes(32);
if (key.length !== 32) throw new Error("The backup key must decode to 32 bytes.");
const nonce = randomBytes(12);
const plaintext = readFileSync(inputPath);
const cipher = createCipheriv("aes-256-gcm", key, nonce);
const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
const tag = cipher.getAuthTag();

// Wire format: magic(5) | nonce(12) | tag(16) | ciphertext(N).
writeFileSync(outputPath, Buffer.concat([magic, nonce, tag, ciphertext]));
if (!existsSync(keyPath)) {
  writeFileSync(keyPath, `${key.toString("base64")}\n`, { mode: 0o600 });
}

console.log(JSON.stringify({
  algorithm: "AES-256-GCM",
  inputBytes: plaintext.length,
  outputBytes: magic.length + nonce.length + tag.length + ciphertext.length,
}));
