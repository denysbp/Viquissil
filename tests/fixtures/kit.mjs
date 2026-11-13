import { M } from '../../lib/materials.mjs';
export const kit = (values) => ({
  version: M.version,
  committed: true,
  groups: Object.fromEntries(M.groupsFor(values).map((k) => [k, M.lists[k].map((_, i) => i)])),
});
