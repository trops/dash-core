/** addressRule.test.js — http only at home, https everywhere else. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { checkAddress, isPrivateAddress } = require("./addressRule");

const HOSTS = {
  "homelab.lan": ["192.168.1.40"],
  "box.tail.test": ["100.101.1.2", "fd7a:115c:a1e0::1"],
  "mixed.test": ["192.168.1.40", "93.184.216.34"],
  "api.test": ["93.184.216.34"],
};
const lookup = async (host) => {
  if (!HOSTS[host]) throw new Error("ENOTFOUND");
  return HOSTS[host].map((address) => ({ address }));
};
const check = (text) => checkAddress(text, { lookup });

describe("addressRule", () => {
  for (const [typed, baseURL] of [
    ["http://localhost:11434", "http://localhost:11434"],
    ["http://127.0.0.1:1234/v1/", "http://127.0.0.1:1234/v1"],
    ["http://[::1]:11434", "http://[::1]:11434"],
    ["192.168.1.40:11434", "http://192.168.1.40:11434"],
    [" http://10.0.0.5 ", "http://10.0.0.5"],
    ["http://172.16.0.1", "http://172.16.0.1"],
    ["http://172.31.255.1", "http://172.31.255.1"],
    ["http://100.64.0.1", "http://100.64.0.1"],
    ["http://100.127.0.1", "http://100.127.0.1"],
    ["http://homelab.local:1234", "http://homelab.local:1234"],
    ["homelab.lan:11434", "http://homelab.lan:11434"],
    ["http://box.tail.test", "http://box.tail.test"],
  ]) {
    it(`takes ${typed.trim()} over http`, async () => {
      assert.deepEqual(await check(typed), {
        ok: true,
        baseURL,
        plainHttp: true,
      });
    });
  }

  for (const typed of [
    "http://api.test",
    "http://mixed.test",
    "http://93.184.216.34",
    "http://172.15.0.1",
    "http://172.32.0.1",
    "http://100.63.0.1",
    "http://100.128.0.1",
    "http://192.169.0.1",
    "http://169.254.169.254",
    "http://0.0.0.0",
    "http://[2606:2800:220:1::1]",
    "http://[::ffff:93.184.216.34]",
  ]) {
    it(`refuses ${typed}`, async () => {
      assert.equal((await check(typed)).code, "address-needs-https");
    });
  }

  it("isn't fooled by a public name that looks private", async () => {
    for (const host of ["localhost.evil.test", "x.local.evil.test"]) {
      HOSTS[host] = ["93.184.216.34"];
      const res = await check(`http://${host}`);
      assert.equal(res.code, "address-needs-https", host);
    }
  });

  it("takes any https address, and adds https to a public one", async () => {
    assert.equal((await check("https://api.test/v1")).plainHttp, false);
    assert.equal((await check("api.test/v1")).baseURL, "https://api.test/v1");
    assert.equal((await check("api.test:443")).baseURL, "https://api.test");
  });

  it("refuses what isn't a plain address", async () => {
    for (const [typed, code] of [
      ["", "address-missing"],
      [null, "address-missing"],
      ["http://", "address-invalid"],
      ["file:///etc/passwd", "address-invalid"],
      ["http://me:secret@localhost", "address-invalid"],
      ["http://localhost?key=1", "address-invalid"],
      ["http://nowhere.test", "address-not-found"],
    ]) {
      assert.equal((await check(typed)).code, code, String(typed));
    }
  });

  it("reads IPv4 inside IPv6, and says no to what it can't read", () => {
    assert.equal(isPrivateAddress("::ffff:192.168.1.4"), true);
    assert.equal(isPrivateAddress("fe80::1%en0"), false);
    assert.equal(isPrivateAddress("nonsense"), false);
  });
});
