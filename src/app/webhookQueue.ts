type Send = (screenshotPath?: string) => void

export const wantsScreenshot = (config: Config,notify: Notify) =>
    config.webhooks && config[`webhook${notify.type}`] && config.webhookscreenshot &&
    config.screenshots === "overlay" && !config.soundonly && !notify.istestnotification &&
    !(notify.hidden && config.webhookspoilers) && config.customisation[notify.type].ssenabled

// The worker sends "notify" before "sendwebhook". Arm only real overlay jobs
// so a late capture cannot recreate a timed-out entry.
export class WebhookQueue {
    private jobs = new Map<number,{
        timer: ReturnType<typeof setTimeout>
        send?: Send
        result?: { path?: string }
    }>()

    constructor(private report: (message: string) => void) {}

    start(id: number,delay: number) {
        if (this.jobs.has(id)) return
        const timer = setTimeout(() => {
            const job = this.jobs.get(id)
            this.jobs.delete(id)
            if (job?.send) {
                this.report(`Webhook screenshot timed out for ${id}, sending icon only`)
                job.send()
            }
        },(Number(delay) + 5) * 1000)
        this.jobs.set(id,{ timer })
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
