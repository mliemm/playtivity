const { test, expect } = require('bun:test');
const fc = require('fast-check');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const APKBuilder = require('../build-apk.js');

const WELL_FORMED = /^\d+\.\d+\.\d+\+\d+$/;
const BUMP_TYPES = ['build', 'patch', 'minor', 'major'];

function bump(content, type) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'playtivity_version_'));
    const file = path.join(dir, 'version.yml');
    fs.writeFileSync(file, content);
    const builder = new APKBuilder();
    builder.pubspecPath = file;
    builder.log = () => {};
    try {
        const result = builder.incrementVersion(type);
        return { result, written: fs.readFileSync(file, 'utf8') };
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

function parse(fullVersion) {
    const [name, build] = fullVersion.split('+');
    const [major, minor, patch] = name.split('.').map(Number);
    return { major, minor, patch, build: Number(build) };
}

function compare(a, b) {
    for (const key of ['major', 'minor', 'patch', 'build']) {
        if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
    }
    return 0;
}

const versionArb = fc
    .record({
        major: fc.integer({ min: 0, max: 1000 }),
        minor: fc.integer({ min: 0, max: 1000 }),
        patch: fc.integer({ min: 0, max: 1000 }),
        build: fc.integer({ min: 0, max: 1000 }),
    })
    .map(({ major, minor, patch, build }) => ({
        major,
        minor,
        patch,
        build,
        fullVersion: `${major}.${minor}.${patch}+${build}`,
    }));

test('every bump of a well formed version stays well formed', () => {
    fc.assert(
        fc.property(versionArb, fc.constantFrom(...BUMP_TYPES), (version, type) => {
            const { result } = bump(`version: ${version.fullVersion}`, type);
            expect(result.fullVersion).toMatch(WELL_FORMED);
        }),
        { numRuns: 300 },
    );
});

test('the version written to disk is the version returned', () => {
    fc.assert(
        fc.property(versionArb, fc.constantFrom(...BUMP_TYPES), (version, type) => {
            const { result, written } = bump(`version: ${version.fullVersion}`, type);
            expect(written.trim()).toBe(`version: ${result.fullVersion}`);
        }),
        { numRuns: 200 },
    );
});

test('every bump strictly increases the version', () => {
    fc.assert(
        fc.property(versionArb, fc.constantFrom(...BUMP_TYPES), (version, type) => {
            const { result } = bump(`version: ${version.fullVersion}`, type);
            expect(compare(parse(result.fullVersion), version)).toBe(1);
        }),
        { numRuns: 300 },
    );
});

test('a build bump keeps the name and adds exactly one to the build number', () => {
    fc.assert(
        fc.property(versionArb, (version) => {
            const { result } = bump(`version: ${version.fullVersion}`, 'build');
            const next = parse(result.fullVersion);
            expect(next.major).toBe(version.major);
            expect(next.minor).toBe(version.minor);
            expect(next.patch).toBe(version.patch);
            expect(next.build).toBe(version.build + 1);
        }),
        { numRuns: 300 },
    );
});

test('a name bump resets the build number and zeroes the lower components', () => {
    fc.assert(
        fc.property(versionArb, fc.constantFrom('patch', 'minor', 'major'), (version, type) => {
            const { result } = bump(`version: ${version.fullVersion}`, type);
            const next = parse(result.fullVersion);
            expect(next.build).toBe(1);
            if (type === 'patch') {
                expect(next.major).toBe(version.major);
                expect(next.minor).toBe(version.minor);
                expect(next.patch).toBe(version.patch + 1);
            }
            if (type === 'minor') {
                expect(next.major).toBe(version.major);
                expect(next.minor).toBe(version.minor + 1);
                expect(next.patch).toBe(0);
            }
            if (type === 'major') {
                expect(next.major).toBe(version.major + 1);
                expect(next.minor).toBe(0);
                expect(next.patch).toBe(0);
            }
        }),
        { numRuns: 300 },
    );
});

test('bumping is deterministic', () => {
    fc.assert(
        fc.property(versionArb, fc.constantFrom(...BUMP_TYPES), (version, type) => {
            const first = bump(`version: ${version.fullVersion}`, type).result.fullVersion;
            const second = bump(`version: ${version.fullVersion}`, type).result.fullVersion;
            expect(second).toBe(first);
        }),
        { numRuns: 150 },
    );
});

test('a version name with the wrong number of parts is refused, never written as NaN', () => {
    const malformed = fc.constantFrom('1', '1.2', '1.2.3.4', 'a.b.c', '1..3', '');
    fc.assert(
        fc.property(malformed, fc.constantFrom(...BUMP_TYPES), (name, type) => {
            let outcome;
            try {
                outcome = { ok: true, value: bump(`version: ${name}+5`, type).result.fullVersion };
            } catch (error) {
                outcome = { ok: false, message: error.message };
            }
            if (outcome.ok) {
                expect(outcome.value).toMatch(WELL_FORMED);
            } else {
                expect(outcome.message).toBeTruthy();
            }
        }),
        { numRuns: 100 },
    );
});
