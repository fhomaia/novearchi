import { statusLabel, type Status } from './status';

export default function StatusChip({ status }: { status: Status }) {
  return <span className={`stage stage-${status}`}>{statusLabel(status)}</span>;
}
