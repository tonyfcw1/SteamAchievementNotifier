import { execFile } from "child_process"
import path from "path"

export type SteamPulse = {
    phase: "idle" | "initializing" | "waiting-stats" | "tracking"
    observed: number
    pollMs: number
    pid: number
    ticks: number
}

// Independent of the native module running inside the worker. Unknown is never AppID 0.
export function parseRunningAppId(output: string) {
    const value = /^\s*RunningAppID\s+REG_DWORD\s+(0x[\da-f]+|\d+)\s*$/im.exec(output)?.[1]
    return value === undefined ? undefined : Number(value)
}

export function readRunningAppId(done: (value?: number) => void) {
    execFile(path.join(process.env.SystemRoot || "C:\\Windows","System32","reg.exe"),
        ["query","HKCU\\Software\\Valve\\Steam","/v","RunningAppID"],
        { windowsHide: true, timeout: 3000 },
        (error,stdout) => done(error ? undefined : parseRunningAppId(stdout)))
}

export class SteamWatch {
    pulse?: SteamPulse
    mismatches = 0
    registry?: number
    private lastCheck: number
    constructor(public lastPulse: number) {
        this.lastCheck = lastPulse
    }

    receive(pulse: SteamPulse, now: number) {
        if (pulse.phase !== this.pulse?.phase || pulse.observed !== this.pulse.observed)
            this.mismatches = 0
        this.pulse = pulse
        this.lastPulse = now
    }

    timedOut(now: number) {
        // Allow the renderer to resume after sleep or a long main-process pause.
        if (now - this.lastCheck > 15000) {
            this.lastPulse += now - this.lastCheck
            this.mismatches = 0
        }
        this.lastCheck = now
        const limit = !this.pulse || this.pulse.phase === "initializing"
            ? 120000 : Math.max(20000, this.pulse.pollMs * 4)
        return now - this.lastPulse >= limit
    }

    sample(value: number | undefined, active: number) {
        if (value === undefined || value === active || this.registry !== value) this.mismatches = 0
        this.registry = value
        if (value !== undefined && active && value !== active) this.mismatches++
        return this.mismatches >= 3
    }
}
