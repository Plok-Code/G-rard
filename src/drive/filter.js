// A change counts as a "creation" when it happens right after the file was created.
// We compare against the change time rather than modifiedTime: a file uploaded from
// a computer keeps the modification date it had on disk, which can be weeks old.
const CREATION_WINDOW_MS = 10 * 60 * 1000;

function toTime(value) {
  const time = new Date(value || '').getTime();
  return Number.isNaN(time) ? null : time;
}

function isDeletion(change) {
  return Boolean(change?.removed || change?.file?.trashed);
}

function isDriveCreation(change) {
  const file = change?.file;
  if (!file || isDeletion(change)) {
    return false;
  }

  const created = toTime(file.createdTime);
  const changed = toTime(change.time) ?? toTime(file.modifiedTime);
  if (created === null || changed === null) {
    return false;
  }

  return Math.abs(changed - created) < CREATION_WINDOW_MS;
}

function shouldNotifyDriveChange(change) {
  if (!change) {
    return false;
  }

  // Edits, moves, renames and sharing changes are not announced: only additions
  // and deletions are.
  return isDeletion(change) || isDriveCreation(change);
}

/**
 * Stable key used to avoid announcing the same change twice. Drive API v3 has no
 * change identifier (change.id does not exist), so we combine the file and the
 * change timestamp. An addition is announced once per file, even if the file is
 * renamed or moved in the following minutes.
 */
function driveChangeKey(change) {
  const fileId = change?.fileId || '';
  if (isDriveCreation(change)) {
    return `${fileId}:created`;
  }
  return `${fileId}:${change?.time || change?.file?.modifiedTime || ''}`;
}

module.exports = {
  driveChangeKey,
  isDriveCreation,
  shouldNotifyDriveChange,
};
