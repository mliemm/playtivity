const VERSION_NAME = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z][0-9A-Za-z.-]*)?$/;

function parseVersion(versionLine) {
    const match = versionLine.match(/version:\s*(.+)/);
    if (!match) {
        throw new Error('Invalid version format in version.yml');
    }

    const fullVersion = match[1].trim();
    const parts = fullVersion.split('+');
    if (parts.length > 2) {
        throw new Error(`Invalid version "${fullVersion}" in version.yml, expected NAME+BUILD`);
    }

    const [versionName, buildNumber] = parts;
    if (!VERSION_NAME.test(versionName ?? '')) {
        throw new Error(
            `Invalid version name "${versionName}" in version.yml, expected MAJOR.MINOR.PATCH`,
        );
    }

    const build = buildNumber === undefined ? 1 : Number(buildNumber);
    if (!Number.isInteger(build) || build < 0) {
        throw new Error(
            `Invalid build number "${buildNumber}" in version.yml, expected a non negative integer`,
        );
    }

    return { versionName, buildNumber: build, fullVersion };
}

function bumpVersionName(versionName, incrementType) {
    const match = VERSION_NAME.exec(versionName);
    if (!match) {
        throw new Error(`Invalid version name "${versionName}", expected MAJOR.MINOR.PATCH`);
    }

    const [major, minor, patch] = match.slice(1, 4).map(Number);

    switch (incrementType) {
        case 'major':
            return `${major + 1}.0.0`;
        case 'minor':
            return `${major}.${minor + 1}.0`;
        case 'patch':
            return `${major}.${minor}.${patch + 1}`;
        default:
            throw new Error(`Invalid increment type: ${incrementType}`);
    }
}

module.exports = { parseVersion, bumpVersionName };
