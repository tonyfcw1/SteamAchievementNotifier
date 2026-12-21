type Send = (screenshotPath?: string) => void

export const wantsScreenshot = (config: Config,notify: Notify) =>
    config.webhooks && config[`webhook${notify.type}`] && config.webhookscreenshot &&
    config.screenshots === "overlay" && !config.soundonly && !notify.istestnotification &&
    !(notify.hidden && config.webhookspoilers) && config.customisation[notify.type].ssenabled

// A queued notification may wait through several long animations. Bound abandoned
// jobs separately from the time spent building the overlay for a visible popup.
const orphanTimeout = 10 * 60_000
const captureTimeout = 30_000

export class WebhookQueue {
    private jobs = new Map<number,{
        timer: ReturnType<typeof setTimeout>
        capturing: boolean
        send?: Send
        result?: { path?: string }
    }>()

    constructor(private report: (message: string) => void) {}

    start(id: number) {
        if (this.jobs.has(id)) return
        const timer = setTimeout(() => this.expire(id),orphanTimeout)
        this.jobs.set(id,{ timer, capturing: false })
    }

    beginCapture(id: number) {
        const job = this.jobs.get(id)
        if (!job || job.capturing || job.result) return
        clearTimeout(job.timer)
        job.capturing = true
        job.timer = setTimeout(() => this.expire(id),captureTimeout)
        this.report(`Started webhook screenshot capture for ${id}`)
    }

    private expire(id: number) {
        const job = this.jobs.get(id)
        this.jobs.delete(id)
        if (!job?.send) return
        const stage = job.capturing ? "capture" : "queue"
        this.report(`Webhook screenshot ${stage} timed out for ${id}, sending icon only`)
        job.send()
    }

    request(id: number,send: Send) {
        const job = this.jobs.get(id)
        if (!job) return send()
        if (job.send) return
        job.send = send
        if (job.result) this.flush(id)
        else this.report(`Waiting for webhook screenshot for ${id}`)
    }

    finish(id: number,path?: string) {
        const job = this.jobs.get(id)
        if (!job || job.result) return
        job.result = { path }
        if (job.send) this.flush(id)
    }

    private flush(id: number) {
        const job = this.jobs.get(id)!
        this.jobs.delete(id)
        clearTimeout(job.timer)
        const path = job.result!.path
        this.report(path ? `Matched webhook screenshot for ${id}` : `Screenshot unavailable for ${id}, sending icon only`)
        job.send!(path)
    }
}
