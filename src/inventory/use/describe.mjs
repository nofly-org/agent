const REASONS = {
  'turned-off': 'turned off with NOFLY_SCAN_USE',
  failed: 'NoFly could not finish reading the history',
  'not-installed': 'it belongs to a plugin that is not installed',
  'not-supported': 'NoFly cannot read the history of every agent that loads it',
  'none-found': 'no history found',
  'no-access': 'the history could not be opened',
  'recording-off': 'the agent is set not to keep its history',
  'other-folder': 'the history is kept in another folder',
  'short-retention': 'the agent deletes its history before 30 days',
  'no-sqlite': 'reading this history needs Node 22.5 or newer',
  packed: 'older history is compressed and this Node cannot open it',
  'file-unread': 'part of the history could not be read',
  undated: 'some calls carry no date',
  'file-cap': 'the history holds more files than one scan reads',
  'byte-cap': 'the history is larger than one scan reads',
  'name-cap': 'the history names more tools than one scan keeps',
  'time-cap': 'the scan ran out of time',
  'not-recorded': 'the agent does not record every use of it',
  'no-record': 'its hooks and programs leave no record',
};

const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;

export function useReason({ why = [], unreadFrom = [] }) {
  const reason = REASONS[Object.keys(REASONS).find((code) => why.includes(code))] ?? 'the history was read only in part';
  return unreadFrom.length ? `${reason} (${unreadFrom.join(', ')})` : reason;
}

export function describeUse(use) {
  if (!use?.state) return null;
  const isAgent = 'sessions' in use;
  const count = use.sessions ?? use.calls ?? 0;
  const days = `in ${use.windowDays} days`;
  if (count > 0) {
    const floor = use.state === 'read' ? '' : 'at least ';
    return `used, ${floor}${plural(count, isAgent ? 'session' : 'call')} ${days}${use.lastAt ? `, last on ${use.lastAt.slice(0, 10)}` : ''}`;
  }
  if (use.state !== 'read') return `use not read, ${useReason(use)}`;
  return isAgent || use.configuredSince ? `not used ${days}` : `no calls ${days}, but its config changed in that time, so it may be new`;
}
