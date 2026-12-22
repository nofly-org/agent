const lastOf = (at) => at[at.length - 1];
const position = (at) => (typeof lastOf(at) === 'number' ? lastOf(at) : 0);

export function withEdits(doc, edits) {
  const next = structuredClone(doc);
  const parentOf = (at) => at.slice(0, -1).reduce((node, part) => node[part], next);
  for (const { set, value } of edits.filter((edit) => edit.set)) parentOf(set)[lastOf(set)] = value;
  for (const at of edits.flatMap(({ drop }) => (drop ? [drop] : [])).sort((a, b) => position(b) - position(a))) {
    const parent = parentOf(at);
    if (Array.isArray(parent)) parent.splice(lastOf(at), 1);
    else delete parent[lastOf(at)];
  }
  for (const { add, value } of edits.filter((edit) => edit.add)) {
    const parent = parentOf(add);
    parent[lastOf(add)] = [...(parent[lastOf(add)] ?? []), structuredClone(value)];
  }
  return next;
}
