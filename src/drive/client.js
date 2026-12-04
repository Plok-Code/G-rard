const config = require('../config');

// The full googleapis package is very slow to load (hundreds of APIs): load only the
// Drive submodule, and only when Drive is actually used, so the bot startup is not
// blocked for many seconds.
let googleModule = null;
function getGoogle() {
  if (!googleModule) {
    const { drive, auth } = require('googleapis/build/src/apis/drive');
    googleModule = { drive, auth };
  }
  return googleModule;
}

function assertDriveConfigured() {
  if (!config.drive.enabled) {
    throw new Error('Google Drive n\'est pas configure. Verifiez les variables d\'environnement.');
  }
}

function createAuthClient() {
  assertDriveConfigured();
  const google = getGoogle();
  return new google.auth.JWT({
    email: config.drive.serviceAccountEmail,
    key: config.drive.privateKey,
    scopes: ['https://www.googleapis.com/auth/drive.metadata.readonly'],
  });
}

function createDriveClient() {
  const auth = createAuthClient();
  return getGoogle().drive({ version: 'v3', auth });
}

module.exports = {
  createAuthClient,
  createDriveClient,
};
