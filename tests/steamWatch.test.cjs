const { test } = require("node:test")
const assert = require("node:assert/strict")
const { SteamWatch, parseRunningAppId } = require("../dist/app/steamWatch")
const tracking = { phase: "tracking", observed: 1105510, pollMs: 250 }

test("registry reads distinguish idle, active, missing and malformed", () => {
    assert.equal(parseRunningAppId("    RunningAppID    REG_DWORD    0x0\r\n"),0)
    assert.equal(parseRunningAppId("RunningAppID REG_DWORD 0x1B"),27)
    assert.equal(parseRunningAppId("RunningAppID REG_SZ 0"),undefined)
    assert.equal(parseRunningAppId(""),undefined)
})

test("only three consecutive readings of the same different ID trigger recovery", () => {
    const w = new SteamWatch(0)
    for (const value of [0,0,undefined,0,0,1,1,42,0,0]) assert.equal(w.sample(value,42),false)
    assert.equal(w.sample(0,42),true)
    for (const value of [33,33]) assert.equal(w.sample(value,42),false)
    assert.equal(w.sample(33,42),true)
})

test("poll timeout honors real progress, slow polls and resume", () => {
    const w = new SteamWatch(0)
    w.receive(tracking,0)
    assert.equal(w.timedOut(10000),false)
    w.receive(tracking,11000)
    assert.equal(w.timedOut(21000),false)
    assert.equal(w.timedOut(31000),true)
    w.receive({...tracking,pollMs:10000},32000)
    for (const ms of [42000,52000,62000,900000]) assert.equal(w.timedOut(ms),false)
    w.receive(tracking,900001)
    assert.equal(w.timedOut(905000),false)
})

test("startup and initialization get two minutes, not an indefinite exemption", () => {
    for (const phase of [undefined,"initializing"]) {
        const w = new SteamWatch(0)
        if (phase) w.receive({...tracking,phase},0)
        for (let ms=5000; ms<120000; ms+=5000) assert.equal(w.timedOut(ms),false)
        assert.equal(w.timedOut(120000),true)
    }
})
