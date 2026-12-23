const fs = require("node:fs")
const path = require("node:path")
const { createHash } = require("node:crypto")
const { execFileSync } = require("node:child_process")
const { version } = require("../package.json")

function release(env) {
    if (env.GITHUB_EVENT_NAME !== "push" || env.GITHUB_REF_TYPE !== "tag")
        return { publish: false, beta: false, label: "preview" }

    const tag = env.GITHUB_REF_NAME
    const match = /^v(\d+\.\d+\.\d+)-custom\.[1-9]\d*(-beta\.[1-9]\d*)?$/.exec(tag)
    if (!match || match[1] !== version)
        throw Error("Expected v" + version + "-custom.N or v" + version + "-custom.N-beta.N (N >= 1)")
    return { publish: true, beta: !!match[2], label: tag }
}

function prepare(label) {
    const dir = "_release/icue-installer"
    const resources = path.join(dir,"win-unpacked","resources")
    const archive = path.join(resources,"app.asar")
    const files = fs.readdirSync(resources,{recursive:true})
    const packed = require("@electron/asar").listPackage(archive)
    if ([...files,...packed].some(file => /cgsdk.*\.dll$/i.test(file)))
        throw Error("Corsair DLL found in package")
    for (const file of ["icue/SAN.iCUE.exe","steamworks.js/dist/win64/steam_api64.dll",
        "steamworks.js/dist/win64/steamworksjs.win32-x64-msvc.node"]) {
        if (!fs.statSync(path.join(resources,file)).size) throw Error("Empty: " + file)
    }
    const installers = fs.readdirSync(dir).filter(name => name.endsWith(".exe"))
    if (installers.length !== 1) throw Error("Expected one NSIS installer")
    const name = "SteamAchievementNotifier_" + label + "_x64.exe"
    const out = "_release/assets"
    fs.mkdirSync(out)
    const target = path.join(out,name)
    fs.copyFileSync(path.join(dir,installers[0]),target)
    const hash = createHash("sha256").update(fs.readFileSync(target)).digest("hex")
    fs.writeFileSync(path.join(out,"SHA256SUMS.txt"),hash + "  " + name + "\n")
}

if (require.main === module) {
    const { publish, beta, label } = release(process.env)
    if (process.argv[2] === "check") {
        if (publish) execFileSync("git",["merge-base","--is-ancestor","HEAD","origin/custom"])
        fs.appendFileSync(process.env.GITHUB_OUTPUT,"publish=" + publish + "\nbeta=" + beta + "\n")
    } else if (process.argv[2] === "prepare") prepare(label)
    else throw Error("Expected check or prepare")
}
module.exports = { release }
