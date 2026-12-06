import Badge from '../common/Badge.jsx';

export { Badge };

export function StatusBadge({ active }) {
  return <Badge tone={active ? 'green' : 'gray'}>{active ? 'Active' : 'Inactive'}</Badge>;
}

const REQUEST_TONES = {
  PENDING: 'amber',
  APPROVED: 'green',
  REJECTED: 'red',
  CANCELLED: 'gray',
};

export function RequestStatusBadge({ status }) {
  return (
    <Badge tone={REQUEST_TONES[status] ?? 'gray'}>
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </Badge>
  );
}
