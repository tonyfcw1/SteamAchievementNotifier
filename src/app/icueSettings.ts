import { ipcRenderer } from "electron"
import type Store from "electron-store"

let showDll: ((state:string,error?:string) => void) | undefined
ipcRenderer.on("icue:dll-state",(_,state,error) => showDll?.(state,error))

const tiers = ["main","rare","plat"] as const
let showStatus: ((message: {status:string, available?:string[] | null, message?:string, reason?:string, profile?:string}) => void) | undefined
ipcRenderer.on("icue:status",(_,message) => showStatus?.(message))

export function initIcueSettings(settings: Element, config: Store<Config>) {
    const panel = settings.querySelector<HTMLElement>("#icue-panel")
    if (!panel) return
    const zh = config.get("lang").endsWith("chinese")
    const toggle = panel.querySelector<HTMLInputElement>("#icue")!
    const names = panel.querySelector<HTMLDataListElement>("datalist")!
    const status = panel.querySelector("output")!
    const sync = () => ipcRenderer.send("icue:sync")
    const report = (text: string,error = false) => {
        status.textContent = text
        status.toggleAttribute("data-error",error)
    }
    panel.hidden = false
    toggle.checked = config.get("icue")
    const sdk = panel.querySelector<HTMLElement>("#icue-sdk span")!
    const select = panel.querySelector<HTMLButtonElement>("#icue-select")!
    const remove = panel.querySelector<HTMLButtonElement>("#icue-remove")!
    const request = (action:string) => {
        select.disabled = remove.disabled = toggle.disabled = true
        ipcRenderer.send("icue:dll",action)
    }
    select.onclick = () => request("select")
    remove.onclick = () => request("remove")
    remove.textContent = zh ? "移除副本" : "Remove copy"
    showDll = (state,error) => {
        const ready = state === "ready"
        const missing = state === "missing"
        select.disabled = remove.disabled = false
        remove.hidden = missing
        toggle.disabled = !ready
        toggle.checked = ready && config.get("icue")
        select.textContent = missing ? (zh ? "选择 DLL" : "Select DLL") : (zh ? "更换 DLL" : "Replace DLL")
        const hint = zh ? "请导入可信的 CgSDK.x64_2015.dll（3.0.165.0）。" :
            "Import a trusted CgSDK.x64_2015.dll (3.0.165.0)."
        const summary = ready ? (zh ? "Game SDK 3.0.165.0 已验证" : "Game SDK 3.0.165.0 verified") :
            (missing ? "" : (zh ? "本地副本校验失败。" : "Invalid local copy. ")) + hint
        const problem = error === "unsupported" ? (zh ? "文件校验失败，未导入。" : "Unsupported file. Import rejected. ") :
            error ? (zh ? "操作失败，请检查文件权限。" : "Operation failed. Check file permissions. ") : ""
        sdk.textContent = problem + summary
        sdk.toggleAttribute("data-error",!!error || state === "invalid")
        if (!ready) {
            names.replaceChildren()
            report("")
        }
    }
    request("status")
    const tracking = panel.querySelector<HTMLInputElement>("#icuenowtracking")!
    tracking.previousElementSibling!.textContent = zh ? "进入游戏时播放普通灯效（10 秒）" :
        "Play the normal effect on Now Tracking (10 s)"
    tracking.checked = config.get("icuenowtracking",true)
    tracking.onchange = () => config.set("icuenowtracking",tracking.checked)
    toggle.onchange = () => {
        config.set("icue",toggle.checked)
        report("")
        sync()
    }
    panel.querySelector("small")!.textContent = zh ? "选择或输入灯效名，留空关闭该档。成就灯效时长跟随通知。" :
        "Choose or enter a profile name. Leave blank to disable. Achievement effects follow the notification duration."
    const fields = tiers.map((tier,index) => {
        const field = panel.querySelector<HTMLInputElement>(`[data-tier="${tier}"]`)!
        field.previousElementSibling!.textContent = (zh ? ["普通","稀有","白金"] : ["Normal","Rare","Platinum"])[index]
        field.placeholder = zh ? "关闭" : "Off"
        field.value = config.get("icueprofiles")[tier]
        field.onchange = () => {
            const name = field.value.trim()
            const profiles = config.get("icueprofiles")
            if (!/^[a-z0-9_]*$/i.test(name)) {
                field.value = profiles[tier]
                report(zh ? "只能使用字母、数字和下划线，无需文件扩展名。" : "Use letters, digits and underscores only, without the file extension.",true)
                return
            }
            field.value = name
            config.set("icueprofiles",{...profiles,[tier]:name})
            sync()
        }
        return field
    })
    showStatus = message => {
        if (!panel.isConnected || !toggle.checked) return
        if (message.status === "error") return report(message.message || "iCUE error",true)
        if (message.status === "playing") return report((zh ? "上次播放 " : "Last played ") + message.profile)
        if (message.status === "skipped" && message.reason === "missing")
            return report((zh ? "未找到灯效 " : "Missing profile ") + message.profile,true)
        if (message.status !== "profiles") return
        const available = message.available
        names.replaceChildren(...(available || []).map(name => new Option(name,name)))
        if (!available) return report(zh ? "未找到 priorities.cfg，可手动填写。" : "No priorities.cfg found. Enter names manually.",true)
        const missing = fields.map(field => field.value).filter(name => name && !available.includes(name))
        if (missing.length) return report((zh ? "未找到灯效 " : "Missing profiles ") + missing.join(", "),true)
        report(zh ? `已读取 ${available.length} 个灯效名称` : `${available.length} profiles listed`)
    }
}
