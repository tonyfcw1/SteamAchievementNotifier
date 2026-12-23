// Run with electron tests/icue.electron.cjs after tsc and npm run icue:build.
const { app, BrowserWindow, ipcMain } = require("electron")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { IcueBridge } = require("../dist/app/icue")
const root = path.resolve(__dirname,"..")
const temp = fs.mkdtempSync(path.join(app.getPath("temp"),"san-icue-"))
app.setPath("userData",temp)
app.disableHardwareAcceleration()
fs.writeFileSync(path.join(temp,"priorities.cfg"),"SAN_Normal=1\nSAN_Rare=2\nSAN_100=3\nWhite=4\n")
const events = []
let win
const bridge = new IcueBridge(path.join(root,"tools/SAN.iCUE/bin/portable/SAN.iCUE.exe"), msg => {
    events.push(msg)
    if (!win.isDestroyed()) win.webContents.send("icue:status",msg)
},["--simulate","--profiles",temp])
const waitFor = async predicate => {
    for (let i=0; i<200; i++) {
        if (await predicate()) return
        await new Promise(resolve=>setTimeout(resolve,25))
    }
    throw Error(JSON.stringify(events))
}
app.whenReady().then(async () => {
    win = new BrowserWindow({show:false,width:1100,height:800,webPreferences:{nodeIntegration:true,contextIsolation:false}})
    const evalUI = js => win.webContents.executeJavaScript(js)
    const { IcueDll } = require("../dist/app/icueDll")
    const { manageIcueDll } = require("../dist/app/icueManager")
    const { dialog } = require("electron")
    const sdk = new IcueDll(path.join(temp,"plugins","icue"))
    const source = path.join(root,"tools","CgSDK.x64_2015.dll")
    const real = fs.existsSync(source)
    let selected = null
    dialog.showOpenDialog = async () => ({canceled:!selected,filePaths:[selected]})
    dialog.showMessageBox = async () => ({response:1})
    let settings = {icue:false,lang:"schinese"}
    manageIcueDll(win,sdk,bridge,{get store(){return settings},set(k,v){settings[k]=v}},console.error)
    ipcMain.on("icue:sync",async () => {
        settings = await evalUI("window.values")
        bridge.sync(settings,true)
    })
    await win.loadFile(path.join(root,"dist/app/settings.html"))
    for(const css of ["global","settings"]) await win.webContents.insertCSS(fs.readFileSync(path.join(root,"dist/app/"+css+".css"),"utf8"))
    const script = JSON.stringify(path.join(root,"dist/app/icueSettings.js"))
    await evalUI('window.values={lang:"schinese",icue:false,nowtracking:true,icueprofiles:{main:"SAN_Normal",rare:"SAN_Rare",plat:"SAN_100"}};'+
        'window.init=()=>require('+script+').initIcueSettings(document,{get:(k,d)=>structuredClone(values[k]??d),set:(k,v)=>values[k]=v});'+
        'window.q=s=>document.querySelector("#icue-panel "+s);init()')
    assert.equal(await evalUI('getComputedStyle(q("#icue-options")).display'),"none")
    const settled = () => waitFor(()=>evalUI('!q("#icue-select").disabled'))
    const choose = async file => {
        selected = file
        await evalUI('q("#icue-select").click()')
        await settled()
    }
    await settled()
    assert.equal(await evalUI('q("#icue").disabled'),true)
    await choose(null)
    assert.equal(await sdk.state(),"missing")
    const bad = path.join(temp,"bad.dll")
    fs.writeFileSync(bad,Buffer.alloc(220880))
    await choose(bad)
    assert.equal(await sdk.state(),"missing")
    assert.equal(await evalUI('q("#icue-sdk span").hasAttribute("data-error")'),true)
    if (real) {
        await choose(source)
        assert.equal(await sdk.state(),"ready")
        await choose(bad)
        assert.equal(await sdk.state(),"ready")
    } else {
        console.log("No optional SDK fixture, simulating verified state for playback")
        sdk.state = async () => "ready"
        await choose(null)
    }
    await evalUI('q("#icue").click()')
    await waitFor(()=>evalUI('q("datalist").options.length===4'))
    assert.deepEqual(await evalUI('Array.from(document.querySelectorAll("#icue-options [data-tier]"),x=>x.value)'),["SAN_Normal","SAN_Rare","SAN_100"])
    assert.equal(await evalUI('q("#icuenowtracking").checked'),true)
    assert.equal(await evalUI('q("#icuenowtracking").click();init();q("#icuenowtracking").checked'),false)
    await settled()
    await evalUI('q("#icuenowtracking").click()')
    await evalUI('q("[data-tier=main]").value="White";q("[data-tier=main]").dispatchEvent(new Event("change"));init()')
    await waitFor(()=>settings.icueprofiles.main==="White")
    await settled()
    const stopA = bridge.play(settings,"semi",3)
    const stopB = bridge.play(settings,"set",3)
    stopA()
    stopB()
    const stopReplay = bridge.play(settings,"plat",0.15)
    await waitFor(()=>events.some(e=>e.status==="stopped" && e.reason==="timeout"))
    stopReplay()
    // Control must be returned while the helper is still running, before the next play.
    await waitFor(()=>events.filter(e=>e.message==="RELEASE").length===3)
    assert.deepEqual(events.filter(e=>e.status==="playing").map(e=>[e.id,e.profile,e.duration]),
        [[1,"White",3000],[2,"SAN_100",3000],[3,"SAN_100",150]])
    assert.ok(events.some(e=>e.status==="ignored" && e.id===1))
    bridge.playTracking({...settings,nowtracking:false})
    bridge.playTracking({...settings,icuenowtracking:false})
    bridge.playTracking({...settings,icue:false})
    bridge.playTracking({...settings,icueprofiles:{...settings.icueprofiles,main:""}})
    bridge.playTracking(settings)
    bridge.play(settings,"rare",10)
    await waitFor(()=>events.some(e=>e.id===5 && e.status==="playing"))
    assert.deepEqual(events.filter(e=>e.status==="playing").slice(3).map(e=>[e.profile,e.duration]),
        [["White",10000],["SAN_Rare",10000]])
    assert.ok(events.some(e=>e.id===4 && e.reason==="replaced"))
    await evalUI('q("#icue").click()')
    await waitFor(()=>!settings.icue && events.filter(e=>e.message==="RELEASE").length===5)
    assert.ok(events.some(e=>e.message==="OFF SAN_Rare"))
    if (real) {
        await evalUI('q("#icue").click()')
        await waitFor(()=>settings.icue)
        await choose(source)
        assert.equal(await sdk.state(),"ready")
        await evalUI('q("#icue-remove").click()')
        await settled()
        assert.equal(await sdk.state(),"missing")
        assert.equal(settings.icue,false)
        assert.equal(await evalUI('q("#icue").disabled'),true)
        assert.ok(fs.existsSync(source))
        console.log("PASS DLL import, invalid replacement, live replacement, removal")
    }
    assert.equal(events.filter(e=>e.status==="error").length,0)
    console.log("PASS settings + IPC + child: profiles, configure, playback IDs, stop, timeout, disable")
}).then(()=>app.quit(),error=>{console.error(error);bridge.close();app.exit(1)})
