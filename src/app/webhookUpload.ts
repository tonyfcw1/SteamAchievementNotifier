import fs from "fs"
import path from "path"

const readImage = async (file: string,kind: "icon" | "screenshot") => {
    const data = await fs.promises.readFile(file)
    // SAN can write PNG bytes to a .jpg path.
    const png = data.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))
    const jpeg = data.subarray(0,3).equals(Buffer.from("ffd8ff","hex"))
    if (kind === "screenshot" && !png && !jpeg) throw new Error("Unknown screenshot format")
    const ext = png ? "png" : jpeg ? "jpg" : path.extname(file).slice(1).toLowerCase()
    const type = ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext
    return { name: kind + "." + ext, blob: new Blob([data],{ type: "image/" + type }) }
}

export const postWebhook = async (url: string,content: object,icon: string,screenshotPath: string | undefined,
    warn: (message: string) => void,userid?: string,avatarurl?: string) => {
    const thumbnail = await readImage(icon,"icon")
    const screenshot = screenshotPath ? await readImage(screenshotPath,"screenshot").catch(() => {
        warn("Cannot read webhook screenshot, sending icon only")
        return undefined
    }) : undefined

    const post = (image?: typeof screenshot) => {
        const body = new FormData()
        const embed = image ? {
            ...content,
            thumbnail: { url: "attachment://" + thumbnail.name },
            image: { url: "attachment://" + image.name }
        } : content
        body.append("payload_json",JSON.stringify({
            username: userid ? `<@${userid}>` : null,
            avatar_url: avatarurl || null,
            embeds: [embed]
        }))
        body.append(image ? "files[0]" : "file",thumbnail.blob,image ? thumbnail.name : path.basename(icon))
        if (image) body.append("files[1]",image.blob,image.name)
        return fetch(url,{ method: "POST", body, signal: AbortSignal.timeout(30000) })
    }

    const response = await post(screenshot)
    if (screenshot && (response.status === 413 ||
        (response.status === 400 && (await response.json().catch(() => null))?.code === 40005))) {
        warn("Discord rejected the upload size, retrying with icon only")
        return post()
    }
    return response
}
