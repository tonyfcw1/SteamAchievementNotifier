import { app, BrowserWindow, ipcMain } from "electron"
import fs from "fs"
import { readRunningAppId, SteamWatch, type SteamPulse } from "./steamWatch"

export function superviseSteam(
    win: BrowserWindow,
    createworker: (id: number) => BrowserWindow,
    getAppId: () => number,
    iconPath: string,
    log: { write(level: "INFO" | "WARN", message: string): void },
    readRegistry = readRunningAppId
) {
    let worker: BrowserWindow | null = null
    let workerid = 0

    let watch = new SteamWatch(Date.now())
    let stopping = false
    let pending: NodeJS.Timeout | undefined
    let failures = 0
    let lastFailure = 0
    let registryWarning = false
    let lastSummary = 0
    const currentWorker = (event: Electron.IpcMainEvent) =>
        worker && !worker.isDestroyed() && event.sender === worker.webContents

    const snapshot = () => JSON.stringify({
        worker: workerid, appid: getAppId(), ...watch.pulse, registry: watch.registry ?? "unknown",
        mismatches: watch.mismatches, pulseAgeMs: Date.now() - watch.lastPulse
    })

    const disposeWorker = () => {
        const old = worker
        worker = null
        if (old && !old.isDestroyed()) old.destroy()
    }
    const stopMonitoring = () => {
        stopping = true
        clearInterval(monitor)
        clearTimeout(pending)
    }
    app.once("before-quit",stopMonitoring)
    ipcMain.once("exit",stopMonitoring)

    const restart = (reason?: string) => {
        if (stopping || pending || win.isDestroyed()) return
        let delay = 0
        if (reason) {
            const now = Date.now()
            failures = now - lastFailure < 120000 ? failures + 1 : 1
            lastFailure = now
            delay = Math.min(60000,1000 * 2 ** (failures - 1))
            log.write("WARN",`[SteamWatch] recover: ${reason} retryMs=${delay} ${snapshot()}`)
        } else {
            log.write("INFO",`[SteamWatch] reset ${snapshot()}`)
        }
        disposeWorker()
        win.webContents.send("workeractive",false)
        if (reason && getAppId()) {
            ipcMain.emit("gametimer",null,{ appid: 0, ra: false })
            ipcMain.emit("stats",null,{ appid: 0, gamename: null })
        }
        ipcMain.emit("appid",null,{ appid: 0 })
        pending = setTimeout(() => {
            pending = undefined
            if (stopping || win.isDestroyed()) return
            try {
                fs.rmSync(iconPath,{ force: true })
            } catch (err) {
                log.write("WARN",`[SteamWatch] icon cleanup failed: ${err}`)
            }
            registryWarning = false
            watch = new SteamWatch(Date.now())
            lastSummary = 0
            try {
                const target = worker = createworker(++workerid)
                target.webContents.once("render-process-gone",(_,details) => {
                    if (worker === target) restart(`renderer gone ${details.reason} exitCode=${details.exitCode}`)
                })
                target.once("closed",() => {
                    if (worker === target) restart("unexpected close")
                })
                target.on("unresponsive",() => {
                    if (worker === target) log.write("WARN",`[SteamWatch] unresponsive ${snapshot()}`)
                })
            } catch (err) {
                restart(`creation failed: ${err}`)
            }
        },delay)
    }

    ipcMain.on("validateworker",event => {
        if (!event || currentWorker(event) || event.sender === win.webContents) restart()
    })
    ipcMain.on("steam-pulse",(event,pulse: SteamPulse) => {
        if (!currentWorker(event)) return
        const changed = pulse.phase !== watch.pulse?.phase || pulse.observed !== watch.pulse?.observed
        watch.receive(pulse,Date.now())
        if (changed) log.write("INFO",`[SteamWatch] progress ${snapshot()}`)
    })

    const monitor = setInterval(() => {
        if (!worker || stopping || win.isDestroyed()) return
        const now = Date.now()
        if (watch.timedOut(now)) return restart("poll timeout")
        if (now - lastSummary >= 60000 && (getAppId() || watch.pulse?.phase !== "idle")) {
            lastSummary = now
            log.write("INFO",`[SteamWatch] status ${snapshot()}`)
        }
        const active = getAppId()
        if (!active || process.platform !== "win32" || watch.pulse?.phase !== "tracking") return
        const target = worker
        readRegistry(value => {
            if (stopping || worker !== target || getAppId() !== active) return
            const previous = watch.registry
            const mismatch = watch.sample(value,active)
            if (previous !== value || watch.mismatches || value === undefined && !registryWarning)
                log.write(value === active ? "INFO" : "WARN",`[SteamWatch] registry sample ${snapshot()}`)
            registryWarning = value === undefined
            if (mismatch) restart("persistent registry mismatch")
        })
    },5000)

    return {
        get current() { return worker },
        currentWorker,
        stop() {
            stopMonitoring()
            disposeWorker()
        }
    }
}
