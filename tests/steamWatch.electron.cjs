// Run after tsc with electron tests/steamWatch.electron.cjs. No Steam client required.
const { app, BrowserWindow, ipcMain } = require("electron")
const { superviseSteam } = require("../dist/app/steamSupervisor")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const temp = fs.mkdtempSync(path.join(app.getPath("temp"),"san-watch-"))
app.setPath("userData",temp)
app.disableHardwareAcceleration()
const wait = ms => new Promise(resolve => setTimeout(resolve,ms))
const until = async predicate => {
    const deadline = Date.now()+35000
    while (!predicate()) {
        if (Date.now()>deadline) throw Error("Timed out waiting for recovery")
        await wait(100)
    }
}
app.whenReady().then(async () => {
    const win = new BrowserWindow({show:false})
    let count = 0, active = 0, registry = 42, stopped = 0
    const messages = []
    const supervisor = superviseSteam(win,() => {
        count++
        const w = new BrowserWindow({show:false,webPreferences:{nodeIntegration:true,contextIsolation:false,backgroundThrottling:false}})
        w.loadURL("data:text/html,<body>SteamWatch test</body>")
        return w
    },()=>active,path.join(temp,"icon.png"),{write(_,msg){messages.push(msg); console.log(msg)}},done=>done(registry))
    ipcMain.on("appid",(_,info)=>active=info.appid)
    ipcMain.on("gametimer",()=>stopped++)
    const start = async n => {
        await until(()=>count===n && supervisor.current && !supervisor.current.webContents.isLoading())
        active = 42
        await supervisor.current.webContents.executeJavaScript(`
            require("electron").ipcRenderer.send("steam-pulse",{phase:"tracking",observed:42,pid:process.pid,ticks:1,pollMs:250})
        `)
        await until(()=>messages.some(m=>m.includes("progress") && m.includes('"worker":'+n)))
    }
    ipcMain.emit("validateworker")
    await start(1)
    supervisor.current.webContents.forcefullyCrashRenderer()
    await until(()=>count===2)
    assert.equal(active,0)
    assert.ok(messages.some(m=>m.includes("renderer gone")))
    await start(2)
    registry = 99
    await until(()=>count===3)
    assert.ok(messages.some(m=>m.includes("persistent registry mismatch")))
    registry = 42
    await start(3)
    await until(()=>count===4)
    assert.ok(messages.some(m=>m.includes("poll timeout")))
    assert.equal(stopped,3)
    supervisor.stop()
    await wait(1100)
    assert.equal(count,4)
    console.log("PASS SteamWatch Electron recovery")
    app.exit(0)
}).catch(error=>{console.error(error);app.exit(1)})
