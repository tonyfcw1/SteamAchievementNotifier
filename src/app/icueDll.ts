import { createHash, randomUUID } from "crypto"
import fs from "fs"
import path from "path"

export const dllName = "CgSDK.x64_2015.dll"
const digest = "ffe5f7961ec0770d505283de21abac0bc3d4b6442e6bdc7192df710e25e6fe10"

async function verifiedBytes(file: string) {
    const handle = await fs.promises.open(file,"r")
    try {
        const stat = await handle.stat()
        if (!stat.isFile() || stat.size !== 220880) return
        const data = await handle.readFile()
        if (createHash("sha256").update(data).digest("hex") === digest) return data
    } finally {
        await handle.close()
    }
}

export class IcueDll {
    readonly file: string
    constructor(private directory: string) {
        this.file = path.join(directory,dllName)
    }

    async state() {
        try {
            return await verifiedBytes(this.file) ? "ready" : "invalid"
        } catch (err) {
            return (err as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "invalid"
        }
    }

    async install(source: string, stop: () => Promise<void>) {
        const data = await verifiedBytes(source)
        if (!data) return false
        await fs.promises.mkdir(this.directory,{recursive:true})
        const temp = this.file + "." + randomUUID()
        try {
            await fs.promises.writeFile(temp,data,{flag:"wx"})
            await stop()
            await fs.promises.rename(temp,this.file)
        } finally {
            await fs.promises.rm(temp,{force:true})
        }
        return true
    }

    async remove(stop: () => Promise<void>) {
        await stop()
        await fs.promises.rm(this.file,{force:true})
    }
}
