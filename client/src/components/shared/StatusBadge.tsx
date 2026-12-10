import { WasteBatchStatus } from '../../types';

const STATUS_STYLES: Record<WasteBatchStatus, string> = {
  REGISTERED: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  CLASSIFIED: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
  PICKUP_REQUESTED: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  COLLECTOR_ASSIGNED: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300',
  PICKUP_SCHEDULED: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300',
  COLLECTED: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300',
  IN_TRANSIT: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  RECEIVED: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300',
  PROCESSING: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
  RECYCLED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  REWARD_CREDITED: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-lime-300',
  PARTIALLY_RECYCLED: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
  MANUAL_REVIEW: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  PICKUP_FAILED: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  REJECTED: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400',
};

export function StatusBadge({ status }: { status: WasteBatchStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
        STATUS_STYLES[status] || STATUS_STYLES.REGISTERED
      }`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}
