import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { api } from '../../lib/api.js';

function Node({ node, depth = 0 }) {
  return (
    <li>
      <div className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-slate-50" style={{ marginLeft: depth * 20 }}>
        <Building2 size={16} className="text-brand-600" />
        <span className="font-medium">{node.name}</span>
        {node.code && <span className="text-xs text-slate-400">{node.code}</span>}
        <span className="ml-auto text-xs text-slate-500">{node.employees} employees · {node.teams} teams</span>
      </div>
      {node.children.length > 0 && <ul>{node.children.map((c) => <Node key={c.id} node={c} depth={depth + 1} />)}</ul>}
    </li>
  );
}

export default function Hierarchy() {
  const [tree, setTree] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/org/hierarchy').then(setTree).catch((e) => setError(e.message)); }, []);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!tree) return <p className="loading">Loading…</p>;
  if (!tree.length) return <p className="text-slate-500">No departments yet. Add one in the Departments tab.</p>;
  return <ul className="max-w-3xl rounded-xl border border-slate-200 bg-white p-3">{tree.map((n) => <Node key={n.id} node={n} />)}</ul>;
}
