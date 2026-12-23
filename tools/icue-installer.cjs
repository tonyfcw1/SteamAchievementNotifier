// The user imports the Game SDK separately. Never bundle the vendor DLL.
const path = require("node:path")
const fs = require("node:fs")
const { build } = require("../package.json")
fs.accessSync(path.join(__dirname, "SAN.iCUE/bin/portable/SAN.iCUE.exe"), fs.constants.R_OK)

module.exports = {
    ...build,
    directories: { ...build.directories, output: "_release/icue-installer" },
    nsis: { ...build.nsis, artifactName: "SteamAchievementNotifier_V${version}-custom-icue.exe" }
}
