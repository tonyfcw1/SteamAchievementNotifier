import { BrowserWindow, dialog, ipcMain } from "electron"
import type Store from "electron-store"
import type { IcueBridge } from "./icue"
import { IcueDll, dllName } from "./icueDll"

export function manageIcueDll(win: BrowserWindow, sdk: IcueDll, icue: IcueBridge,
    config: Store<Config>, warn: (message: string) => void) {
    icue.available = false
    const refresh = async (error?: string) => {
        const state = await sdk.state()
        if (win.isDestroyed()) return
        icue.available = state === "ready"
        if (icue.available) icue.sync(config.store,true)
        else void icue.close()
        win.webContents.send("icue:dll-state",state,error)
    }
    let pending = config.store.icue ? refresh().catch(err => warn(String(err))) : Promise.resolve()
    ipcMain.on("icue:dll",(event,action) => {
        if (event.sender !== win.webContents) return
        pending = pending.then(async () => {
            const stop = () => {
                icue.available = false
                return icue.close()
            }
            let error: string | undefined
            try {
                if (action === "select") {
                    const result = await dialog.showOpenDialog(win,{
                        title: dllName, properties:["openFile"], filters:[{name:dllName,extensions:["dll"]}]
                    })
                    if (!result.canceled && !await sdk.install(result.filePaths[0],stop)) error = "unsupported"
                } else if (action === "remove") {
                    const zh = config.store.lang.endsWith("chinese")
                    const {response} = await dialog.showMessageBox(win,{
                        type:"question", defaultId:0, cancelId:0,
                        buttons:zh ? ["取消","移除"] : ["Cancel","Remove"],
                        message:zh ? "关闭灯效并移除 SAN 保存的 DLL 副本？原文件不受影响。" :
                            "Disable lighting and remove SAN’s DLL copy? Your original file will be kept."
                    })
                    if (response !== 1) return refresh()
                    await sdk.remove(stop)
                    config.set("icue",false)
                }
            } catch (err) {
                warn(String(err))
                error = "failed"
            }
            await refresh(error)
        }).catch(err => { warn(String(err)) })
    })
}
