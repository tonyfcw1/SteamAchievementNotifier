import { ipcRenderer } from "electron"
import type Store from "electron-store"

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
    if (toggle.checked) sync()
}
