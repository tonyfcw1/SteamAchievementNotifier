// Local Windows build only. Keep the vendor DLL out of regular release jobs.
const path = require("node:path")
const fs = require("node:fs")
const { build } = require("../package.json")
const dll = "CgSDK.x64_2015.dll"
fs.accessSync(path.join(__dirname, dll), fs.constants.R_OK)
fs.accessSync(path.join(__dirname, "SAN.iCUE/bin/portable/SAN.iCUE.exe"), fs.constants.R_OK)

module.exports = {
    ...build,
    directories: { ...build.directories, output: "_release/icue-installer" },
    win: {
        ...build.win,
        extraResources: [
            ...build.win.extraResources,
            { from: "tools", to: "icue", filter: [dll] }
        ]
    },
    nsis: { ...build.nsis, artifactName: "SteamAchievementNotifier_V${version}-custom-icue.exe" }
}
