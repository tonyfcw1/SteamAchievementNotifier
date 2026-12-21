// Run after tsc with node --test tests/webhook.test.cjs
const test = require("node:test")
const assert = require("node:assert/strict")
const http = require("node:http")
const fs = require("node:fs")
const path = require("node:path")
const os = require("node:os")
const { once } = require("node:events")
const { WebhookQueue, wantsScreenshot } = require("../dist/app/webhookQueue")
const { postWebhook } = require("../dist/app/webhookUpload")

test("only eligible overlay notifications wait, independently of Steam", () => {
    for (const type of ["main","semi","rare","plat","set"]) {
        const config = {
            webhooks: true, webhookscreenshot: true, screenshots: "overlay",
            ["webhook" + type]: true, customisation: { [type]: { ssenabled: true } }
        }
        for (const ssaddtosteam of [false,true]) {
            assert.equal(wantsScreenshot({ ...config, ssaddtosteam },{ type }),true)
        }
        for (const override of [{ webhooks: false },{ webhookscreenshot: false },{ soundonly: true },
            { ["webhook" + type]: false },{ screenshots: "ssonly" },{ screenshots: "off" },
            { screenshots: "notifyimg" },{ webhookspoilers: true }]) {
            assert.equal(wantsScreenshot({ ...config, ...override },{ type, hidden: true }),false)
        }
        assert.equal(wantsScreenshot(config,{ type, istestnotification: true }),false)
        config.customisation[type].ssenabled = false
        assert.equal(wantsScreenshot(config,{ type }),false)
    }
})

test("out-of-order captures, early results, cleanup, timeout and late events", t => {
    t.mock.timers.enable({ apis: ["setTimeout"] })
    const queue = new WebhookQueue(() => {})
    const sent = []
    for (let id = 1; id <= 6; id++) {
        queue.start(id)
        queue.beginCapture(id)
    }
    queue.finish(2,"two")
    queue.finish(2)
    for (let id = 1; id <= 5; id++) queue.request(id,file => sent.push([id,file]))
    queue.finish(3,"three")
    queue.finish(1,"one")
    queue.finish(1)
    queue.finish(4)
    queue.finish(6,"expired")
    t.mock.timers.tick(29999)
    queue.beginCapture(5) // A duplicate ready event must not extend the deadline.
    assert.deepEqual(sent,[[2,"two"],[3,"three"],[1,"one"],[4,undefined]])
    t.mock.timers.tick(1)
    queue.finish(5,"late")
    queue.request(6,file => sent.push([6,file]))
    assert.deepEqual(sent.slice(4),[[5,undefined],[6,undefined]])
})

test("two rare unlocks and 100% retain their own screenshots through the notification backlog", t => {
    t.mock.timers.enable({ apis: ["setTimeout"] })
    const queue = new WebhookQueue(() => {})
    const sent = []
    const unlock = id => {
        queue.start(id)
        queue.request(id,file => sent.push([id,file]))
    }
    // Relative seconds from the Yakuza 4 log: unlock 0/1/3, display 0/16/33, save 6/20/36.
    unlock(1)
    queue.beginCapture(1)
    t.mock.timers.tick(1000)
    unlock(2)
    t.mock.timers.tick(2000)
    unlock(3)
    t.mock.timers.tick(3000)
    assert.deepEqual(sent,[])
    queue.finish(1,"rare-a.png")
    t.mock.timers.tick(10000)
    queue.beginCapture(2)
    t.mock.timers.tick(4000)
    queue.finish(2,"rare-b.png")
    t.mock.timers.tick(13000)
    assert.deepEqual(sent,[[1,"rare-a.png"],[2,"rare-b.png"]])
    queue.beginCapture(3)
    t.mock.timers.tick(3000)
    queue.finish(3,"100.png")
    t.mock.timers.tick(600000)
    assert.deepEqual(sent,[[1,"rare-a.png"],[2,"rare-b.png"],[3,"100.png"]])
})

test("early failures send immediately and abandoned jobs fall back once", t => {
    t.mock.timers.enable({ apis: ["setTimeout"] })
    const queue = new WebhookQueue(() => {})
    const sent = []
    for (const id of [1,2]) {
        queue.start(id)
        queue.request(id,file => sent.push([id,file]))
    }
    queue.finish(1)
    queue.beginCapture(1)
    t.mock.timers.tick(599999)
    assert.deepEqual(sent,[[1,undefined]])
    t.mock.timers.tick(1)
    queue.beginCapture(2)
    queue.finish(2,"late.png")
    t.mock.timers.tick(30000)
    assert.deepEqual(sent,[[1,undefined],[2,undefined]])
})

test("local multipart uploads and fallback",async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),"san-webhook-"))
    const png = path.join(__dirname,"../img/achicon.png")
    const icon = path.join(__dirname,"../img/ribbon.jpg")
    const shot = path.join(dir,"screenshot.jpg")
    fs.copyFileSync(png,shot)
    t.after(() => fs.rmSync(dir,{ recursive: true }))
    const received = []
    const server = http.createServer(async (req,res) => {
        const form = await new Response(req,{ headers: req.headers }).formData()
        received.push(form)
        if (req.url === "/drop") return res.destroy()
        if (form.has("files[1]") && req.url !== "/ok") {
            return res.writeHead(Number(req.url.slice(1))).end(JSON.stringify({ code: 40005 }))
        }
        res.writeHead(204).end()
    })
    server.listen(0,"127.0.0.1")
    await once(server,"listening")
    t.after(() => server.close())
    const embed = { title: "Achievement", thumbnail: { url: "attachment://ribbon.jpg" } }
    const send = (route,file) => {
        received.length = 0
        return postWebhook("http://127.0.0.1:" + server.address().port + "/" + route,embed,icon,file,() => {})
    }
    const payload = form => JSON.parse(form.get("payload_json")).embeds
    const single = form => {
        assert.deepEqual([...form.keys()],["payload_json","file"])
        assert.equal(form.get("file").name,"ribbon.jpg")
        assert.deepEqual(payload(form),[embed])
    }
    await t.test("single card references both files with actual image types",async () => {
        assert.equal((await send("ok",shot)).status,204)
        assert.equal(received.length,1)
        const [form] = received
        assert.deepEqual([...form.keys()],["payload_json","files[0]","files[1]"])
        assert.equal(payload(form).length,1)
        for (const [key,part,type] of [["thumbnail","files[0]","image/jpeg"],["image","files[1]","image/png"]]) {
            const file = form.get(part)
            assert.equal(file.type,type)
            assert.equal(payload(form)[0][key].url,"attachment://" + file.name)
        }
        assert.deepEqual(Buffer.from(await form.get("files[1]").arrayBuffer()),fs.readFileSync(png))
    })
    for (const file of [undefined,path.join(dir,"missing"),__filename]) {
        await send("ok",file)
        assert.equal(received.length,1)
        single(received[0])
    }
    for (const status of [413,400]) {
        await t.test("size rejection " + status + " retries once without screenshot",async () => {
            assert.equal((await send(status,shot)).status,204)
            assert.equal(received.length,2)
            single(received[1])
        })
    }
    await t.test("no retries on uncertain delivery",async () => {
        assert.equal((await send(500,shot)).status,500)
        assert.equal(received.length,1)
        await assert.rejects(send("drop",shot))
        assert.equal(received.length,1)
    })
})
