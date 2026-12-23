const test = require("node:test")
const assert = require("node:assert/strict")
const { release } = require("../tools/windows-release.cjs")
const { version } = require("../package.json")
const label = "v" + version + "-custom.1"
const tag = { GITHUB_EVENT_NAME:"push", GITHUB_REF_TYPE:"tag", GITHUB_REF_NAME:label }

test("custom and manual builds cannot publish", () => {
    assert.equal(release({...tag,GITHUB_REF_TYPE:"branch"}).publish,false)
    assert.equal(release({...tag,GITHUB_EVENT_NAME:"workflow_dispatch"}).publish,false)
})
test("publish stable and beta tags separately", () => {
    assert.deepEqual(release(tag),{publish:true,beta:false,label})
    const beta = label + "-beta.2"
    assert.deepEqual(release({...tag,GITHUB_REF_NAME:beta}),{publish:true,beta:true,label:beta})
})
test("reject upstream, malformed and mismatched versions", () => {
    for (const name of ["v"+version,label+"-rc",label+"-beta.0","v99.99.99-custom.1"])
        assert.throws(()=>release({...tag,GITHUB_REF_NAME:name}))
})
