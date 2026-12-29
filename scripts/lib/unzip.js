/**
 * unzip.js — the files in a small zip (a GitHub artifact), by name. Pure:
 * Node reads what's inside but not the zip itself, and not every computer
 * has an unzip.
 */
"use strict";

const zlib = require("zlib");

const END = 0x06054b50;
const ENTRY = 0x02014b50;

function filesInZip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== END) end--;
  if (end < 0) throw new Error("That isn't a zip.");
  const files = {};
  let at = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    if (buf.readUInt32LE(at) !== ENTRY) throw new Error("The zip is damaged.");
    const how = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString("utf8", at + 46, at + 46 + nameLen);
    // The file's own header repeats its name and has its own extras.
    const from =
      local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(from, from + size);
    if (how === 0) files[name] = data;
    else if (how === 8) files[name] = zlib.inflateRawSync(data);
    else throw new Error(`"${name}" is packed in a way this can't read.`);
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return files;
}

module.exports = { filesInZip };
