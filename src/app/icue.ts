import { spawn, ChildProcessWithoutNullStreams } from "child_process"
import { createInterface } from "readline"
import path from "path"
import fs from "fs"

type Settings = Pick<Config,"icue" | "icueprofiles">
type Message = { status: string, available?: string[] | null, message?: string, reason?: string, profile?: string }

// One process per enabled SAN session. Only the helper calls the Game SDK.
export class IcueBridge {
    private child?: ChildProcessWithoutNullStreams
    private closing = Promise.resolve()
    private sequence = 0
    private mapping = ""

    constructor(private exe: string, private report: (message: Message) => void,
        private args: string[] = []) {}

    private write(data: object) {
        const child = this.child
        if (!child?.stdin.writable) return
        child.stdin.write(JSON.stringify(data) + "\n")
    }

    available = true

    sync(settings: Settings, list = false) {
        if (!this.available) return
        if (!settings.icue) return this.close()
        if (!this.child) {
            if (!fs.existsSync(this.exe)) {
                this.report({status:"error", message:"Missing " + this.exe})
                return
            }
            try {
                const child = this.child = spawn(this.exe,this.args,{windowsHide:true,cwd:path.dirname(this.exe)})
                const fail = (error: Error) => {
                    if (this.child !== child) return
                    this.close()
                    this.report({status:"error",message:error.message})
                }
                child.on("error",fail)
                child.stdin.on("error",fail)
                child.once("close",code => fail(new Error("SAN.iCUE exited (" + code + ")")))
                createInterface({input:child.stderr}).on("line",message => this.report({status:"diagnostic",message}))
                createInterface({input:child.stdout}).on("line",line => {
                    if (this.child !== child) return
                    try { this.report(JSON.parse(line)) }
                    catch { fail(new Error("Invalid SAN.iCUE response")) }
                })
            } catch (error) {
                this.close()
                this.report({status:"error",message:String(error)})
                return
            }
        }
        const mapping = JSON.stringify(settings.icueprofiles)
        if (mapping !== this.mapping) {
            this.write({action:"configure",profiles:settings.icueprofiles})
            this.mapping = mapping
        }
        if (list) this.write({action:"list"})
    }

    playTracking(settings: Settings & Pick<Config,"nowtracking" | "icuenowtracking">) {
        if (settings.nowtracking && settings.icue && settings.icuenowtracking && settings.icueprofiles.main)
            this.play(settings,"main",10)
    }

    play(settings: Settings, type: NotifyType, seconds: number) {
        this.sync(settings)
        const child = this.child
        if (!child || !Number.isFinite(seconds) || seconds <= 0) return
        const id = ++this.sequence // replays can reuse the original notification ID
        this.write({action:"play",id,type,duration:Math.max(1,Math.round(seconds * 1000))})
        let stopped = false
        return () => {
            if (!stopped && child === this.child) this.write({action:"stop",id})
            stopped = true
        }
    }

    close(): Promise<void> {
        const child = this.child
        this.child = undefined
        this.mapping = ""
        // EOF releases the active effect and control, including when SAN exits.
        if (child) {
            const exited = new Promise<void>(resolve => {
                const timer = setTimeout(() => child.kill(),3000)
                child.once("close",() => {
                    clearTimeout(timer)
                    resolve()
                })
            })
            this.closing = Promise.all([this.closing,exited]).then(() => {})
            child.stdin.end()
        }
        return this.closing
    }
}
